begin;

-- A later room-return migration replaced the bot-aware drawer rotation.
-- Keep bots as real guessers while selecting drawers only from active humans.
create or replace function public.sketchfy_start_next_round(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_current_status text;
  v_members uuid[];
  v_count integer;
  v_player_count integer;
  v_index integer := 0;
  v_i integer;
  v_next_drawer uuid;
  v_word_id bigint;
  v_round_no integer;
  v_round_id uuid;
  v_target_team text;
  v_team_round_count integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> v_user then raise exception 'HOST_ONLY'; end if;
  if v_room.status <> 'playing' then raise exception 'INVALID_STATUS'; end if;
  if v_room.current_round_id is not null then
    select status into v_current_status from public.sketchfy_rounds where id = v_room.current_round_id and room_id = p_room_id;
    if v_current_status = 'drawing' then raise exception 'ROUND_STILL_ACTIVE'; end if;
  end if;
  if v_room.current_round >= v_room.rounds_total then
    perform public.sketchfy_finish_game(p_room_id);
    return v_room.current_round_id;
  end if;

  if v_room.game_mode = 'team' then
    if (select count(*) from public.sketchfy_room_members where room_id = p_room_id and left_at is null and not is_bot) <> 4 then raise exception 'TEAM_REQUIRES_2V2'; end if;
    select case when v_room.current_drawer_id is null then 'red' when m.team_key = 'red' then 'blue' else 'red' end
      into v_target_team from public.sketchfy_room_members m where m.room_id = p_room_id and m.user_id = v_room.current_drawer_id;
    v_target_team := coalesce(v_target_team, 'red');
    select count(*) into v_team_round_count from public.sketchfy_rounds r join public.sketchfy_room_members m on m.room_id = r.room_id and m.user_id = r.drawer_id
      where r.room_id = p_room_id and m.team_key = v_target_team and r.started_at >= v_room.started_at;
    select array_agg(user_id order by seat_order) into v_members from public.sketchfy_room_members
      where room_id = p_room_id and left_at is null and not is_bot and team_key = v_target_team;
    v_count := cardinality(v_members);
    if v_count <> 2 then raise exception 'TEAM_BALANCE_INVALID'; end if;
    v_next_drawer := v_members[(v_team_round_count % v_count) + 1];
  else
    select count(*) into v_player_count from public.sketchfy_room_members where room_id = p_room_id and left_at is null;
    if v_player_count < 2 then raise exception 'NEED_2_PLAYERS'; end if;
    select array_agg(user_id order by seat_order) into v_members from public.sketchfy_room_members
      where room_id = p_room_id and left_at is null and not is_bot;
    v_count := cardinality(v_members);
    if v_count is null or v_count < 1 then raise exception 'HUMAN_DRAWER_REQUIRED'; end if;
    if v_room.current_drawer_id is not null then
      for v_i in 1..v_count loop
        if v_members[v_i] = v_room.current_drawer_id then v_index := v_i; exit; end if;
      end loop;
    end if;
    v_next_drawer := v_members[(v_index % v_count) + 1];
  end if;

  select w.id into v_word_id from public.sketchfy_words w
  where w.enabled and lower(btrim(coalesce(w.part_of_speech, 'noun'))) = 'noun'
    and (v_room.game_mode in ('classic', 'team') or coalesce(w.learning_enabled, false))
    and (v_room.learning_level is null or w.learning_level is null or w.learning_level = v_room.learning_level)
    and not exists (
      select 1 from public.sketchfy_rounds previous
      where previous.room_id = p_room_id and previous.word_id = w.id and previous.started_at >= v_room.started_at
    )
  order by random() limit 1;
  if v_word_id is null then raise exception 'NO_WORD'; end if;
  select coalesce(max(round_no), 0) + 1 into v_round_no from public.sketchfy_rounds where room_id = p_room_id;
  insert into public.sketchfy_rounds(room_id, round_no, drawer_id, word_id, status, started_at, ends_at)
  values (p_room_id, v_round_no, v_next_drawer, v_word_id, 'drawing', now(), now() + make_interval(secs => v_room.round_seconds)) returning id into v_round_id;
  update public.sketchfy_room_members set is_ready = case when is_bot then true else false end where room_id = p_room_id and left_at is null;
  update public.sketchfy_rooms
  set current_round = current_round + 1, current_drawer_id = v_next_drawer, current_round_id = v_round_id, updated_at = now()
  where id = p_room_id;
  insert into public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
  values (p_room_id, v_round_id, v_next_drawer, 'system', 'ROUND_STARTED', false);
  return v_round_id;
end;
$$;

revoke all on function public.sketchfy_start_next_round(uuid) from public, anon;
grant execute on function public.sketchfy_start_next_round(uuid) to authenticated;

commit;
