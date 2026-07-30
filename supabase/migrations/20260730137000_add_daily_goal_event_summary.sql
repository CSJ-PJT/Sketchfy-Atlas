begin;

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
  if p_event_name not in (
    'landing_view', 'signup_started', 'signup_completed', 'profile_completed',
    'home_view', 'play_view', 'learn_view', 'atlas_view', 'mode_selected',
    'room_created', 'room_joined', 'game_started', 'game_completed',
    'initial_quiz_started', 'initial_quiz_completed',
    'learning_started', 'learning_completed', 'review_completed',
    'atlas_mission_started', 'atlas_mission_completed', 'passport_stamp_unlocked', 'daily_goal_completed'
  ) then raise exception 'EVENT_NOT_ALLOWED'; end if;
  if jsonb_typeof(coalesce(p_metadata, '{}'::jsonb)) <> 'object' or pg_column_size(coalesce(p_metadata, '{}'::jsonb)) > 2048 then
    raise exception 'INVALID_METADATA';
  end if;
  insert into public.sketchfy_product_events(user_id, event_name, metadata)
  values (v_user, p_event_name, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

create or replace function public.sketchfy_get_daily_goal_progress(p_timezone text default 'Asia/Seoul')
returns table(goal_key text, completed integer, target integer)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_day date;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_timezone not in ('Asia/Seoul', 'UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Paris', 'Asia/Tokyo', 'Asia/Shanghai', 'Asia/Singapore') then
    p_timezone := 'Asia/Seoul';
  end if;
  v_day := (now() at time zone p_timezone)::date;
  return query
  select 'learning'::text, least(1, count(*)::integer), 1
  from public.sketchfy_product_events as event
  where event.user_id = v_user and event.event_name = 'learning_completed' and (event.occurred_at at time zone p_timezone)::date = v_day
  union all
  select 'play'::text, least(1, count(*)::integer), 1
  from public.sketchfy_product_events as event
  where event.user_id = v_user and event.event_name in ('game_completed', 'initial_quiz_completed') and (event.occurred_at at time zone p_timezone)::date = v_day
  union all
  select 'atlas'::text, least(1, count(*)::integer), 1
  from public.sketchfy_product_events as event
  where event.user_id = v_user and event.event_name = 'atlas_mission_completed' and (event.occurred_at at time zone p_timezone)::date = v_day;
end;
$$;

revoke all on function public.sketchfy_record_product_event(text, jsonb) from public, anon;
revoke all on function public.sketchfy_get_daily_goal_progress(text) from public, anon;
grant execute on function public.sketchfy_record_product_event(text, jsonb) to authenticated;
grant execute on function public.sketchfy_get_daily_goal_progress(text) to authenticated;

commit;
