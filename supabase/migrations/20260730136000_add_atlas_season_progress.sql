begin;

create table if not exists public.sketchfy_user_mission_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  mission_id text not null check (mission_id in (
    'seoul_palace', 'seoul_market', 'seoul_subway', 'seoul_han_river', 'seoul_namsan', 'seoul_cafe'
  )),
  status text not null default 'started' check (status in ('started', 'completed')),
  completed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 8192),
  updated_at timestamptz not null default now(),
  primary key (user_id, mission_id)
);

create table if not exists public.sketchfy_user_passport_stamps (
  user_id uuid not null references auth.users(id) on delete cascade,
  stamp_id text not null check (stamp_id in (
    'seoul_palace', 'seoul_market', 'seoul_subway', 'seoul_han_river', 'seoul_namsan', 'seoul_cafe'
  )),
  unlocked_at timestamptz not null default now(),
  primary key (user_id, stamp_id)
);

create table if not exists public.sketchfy_product_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_name text not null check (event_name in (
    'home_view', 'play_view', 'learn_view', 'atlas_view', 'mode_selected',
    'atlas_mission_started', 'atlas_mission_completed', 'passport_stamp_unlocked', 'daily_goal_completed'
  )),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 2048),
  occurred_at timestamptz not null default now()
);

alter table public.sketchfy_user_mission_progress enable row level security;
alter table public.sketchfy_user_passport_stamps enable row level security;
alter table public.sketchfy_product_events enable row level security;

revoke all on table public.sketchfy_user_mission_progress, public.sketchfy_user_passport_stamps, public.sketchfy_product_events from public, anon, authenticated;

create or replace function public.sketchfy_get_atlas_progress()
returns table(mission_id text, status text, completed_at timestamptz, stamp_id text, unlocked_at timestamptz)
language sql
security definer
set search_path = pg_catalog, public, auth
as $$
  select progress.mission_id, progress.status, progress.completed_at, stamp.stamp_id, stamp.unlocked_at
  from public.sketchfy_user_mission_progress as progress
  full outer join public.sketchfy_user_passport_stamps as stamp
    on stamp.user_id = progress.user_id and stamp.stamp_id = progress.mission_id
  where coalesce(progress.user_id, stamp.user_id) = auth.uid()
  order by coalesce(progress.mission_id, stamp.stamp_id)
$$;

create or replace function public.sketchfy_start_atlas_mission(p_mission_id text)
returns table(mission_id text, status text, completed_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_mission_id not in ('seoul_palace', 'seoul_market', 'seoul_subway', 'seoul_han_river', 'seoul_namsan', 'seoul_cafe') then
    raise exception 'MISSION_NOT_ALLOWED';
  end if;
  insert into public.sketchfy_user_mission_progress as progress(user_id, mission_id, status)
  values (v_user, p_mission_id, 'started')
  on conflict (user_id, mission_id) do update
    set updated_at = now()
  returning progress.mission_id, progress.status, progress.completed_at
  into mission_id, status, completed_at;
  return next;
end;
$$;

create or replace function public.sketchfy_complete_atlas_mission(p_mission_id text, p_metadata jsonb default '{}'::jsonb)
returns table(mission_id text, status text, completed_at timestamptz, stamp_id text, unlocked_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_mission_id not in ('seoul_palace', 'seoul_market', 'seoul_subway', 'seoul_han_river', 'seoul_namsan', 'seoul_cafe') then
    raise exception 'MISSION_NOT_ALLOWED';
  end if;
  if jsonb_typeof(coalesce(p_metadata, '{}'::jsonb)) <> 'object' or pg_column_size(coalesce(p_metadata, '{}'::jsonb)) > 8192 then
    raise exception 'INVALID_METADATA';
  end if;
  insert into public.sketchfy_user_mission_progress as progress(user_id, mission_id, status, completed_at, metadata)
  values (v_user, p_mission_id, 'completed', now(), coalesce(p_metadata, '{}'::jsonb))
  on conflict (user_id, mission_id) do update
    set status = 'completed', completed_at = coalesce(progress.completed_at, excluded.completed_at), metadata = excluded.metadata, updated_at = now();
  insert into public.sketchfy_user_passport_stamps as stamp(user_id, stamp_id)
  values (v_user, p_mission_id)
  on conflict (user_id, stamp_id) do nothing;
  return query
  select progress.mission_id, progress.status, progress.completed_at, stamp.stamp_id, stamp.unlocked_at
  from public.sketchfy_user_mission_progress as progress
  join public.sketchfy_user_passport_stamps as stamp
    on stamp.user_id = progress.user_id and stamp.stamp_id = progress.mission_id
  where progress.user_id = v_user and progress.mission_id = p_mission_id;
end;
$$;

create or replace function public.sketchfy_record_product_event(p_event_name text, p_metadata jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_event_name not in ('home_view', 'play_view', 'learn_view', 'atlas_view', 'mode_selected', 'atlas_mission_started', 'atlas_mission_completed', 'passport_stamp_unlocked', 'daily_goal_completed') then
    raise exception 'EVENT_NOT_ALLOWED';
  end if;
  if jsonb_typeof(coalesce(p_metadata, '{}'::jsonb)) <> 'object' or pg_column_size(coalesce(p_metadata, '{}'::jsonb)) > 2048 then
    raise exception 'INVALID_METADATA';
  end if;
  insert into public.sketchfy_product_events(user_id, event_name, metadata)
  values (v_user, p_event_name, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

revoke all on function public.sketchfy_get_atlas_progress() from public, anon;
revoke all on function public.sketchfy_start_atlas_mission(text) from public, anon;
revoke all on function public.sketchfy_complete_atlas_mission(text, jsonb) from public, anon;
revoke all on function public.sketchfy_record_product_event(text, jsonb) from public, anon;
grant execute on function public.sketchfy_get_atlas_progress() to authenticated;
grant execute on function public.sketchfy_start_atlas_mission(text) to authenticated;
grant execute on function public.sketchfy_complete_atlas_mission(text, jsonb) to authenticated;
grant execute on function public.sketchfy_record_product_event(text, jsonb) to authenticated;

commit;
