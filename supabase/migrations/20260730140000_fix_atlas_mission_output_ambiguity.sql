begin;

create or replace function public.sketchfy_start_atlas_mission(p_mission_id text)
returns table(mission_id text, status text, completed_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_mission_id text;
  v_status text;
  v_completed_at timestamptz;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_mission_id not in ('seoul_palace', 'seoul_market', 'seoul_subway', 'seoul_han_river', 'seoul_namsan', 'seoul_cafe') then
    raise exception 'MISSION_NOT_ALLOWED';
  end if;

  insert into public.sketchfy_user_mission_progress as progress(user_id, mission_id, status)
  values (v_user, p_mission_id, 'started')
  on conflict on constraint sketchfy_user_mission_progress_pkey do update
    set updated_at = now()
  returning progress.mission_id, progress.status, progress.completed_at
  into v_mission_id, v_status, v_completed_at;

  return query select v_mission_id, v_status, v_completed_at;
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
  on conflict on constraint sketchfy_user_mission_progress_pkey do update
    set status = 'completed',
        completed_at = coalesce(progress.completed_at, excluded.completed_at),
        metadata = excluded.metadata,
        updated_at = now();

  insert into public.sketchfy_user_passport_stamps as stamp(user_id, stamp_id)
  values (v_user, p_mission_id)
  on conflict on constraint sketchfy_user_passport_stamps_pkey do nothing;

  return query
  select progress.mission_id, progress.status, progress.completed_at, stamp.stamp_id, stamp.unlocked_at
  from public.sketchfy_user_mission_progress as progress
  join public.sketchfy_user_passport_stamps as stamp
    on stamp.user_id = progress.user_id and stamp.stamp_id = progress.mission_id
  where progress.user_id = v_user
    and progress.mission_id = p_mission_id;
end;
$$;

revoke all on function public.sketchfy_start_atlas_mission(text) from public, anon;
revoke all on function public.sketchfy_complete_atlas_mission(text, jsonb) from public, anon;
grant execute on function public.sketchfy_start_atlas_mission(text) to authenticated;
grant execute on function public.sketchfy_complete_atlas_mission(text, jsonb) to authenticated;

commit;
