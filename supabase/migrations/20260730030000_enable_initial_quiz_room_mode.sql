-- The Supabase CLI migration generator cannot create a file inside the
-- existing OneDrive-backed migrations directory (LegacyMigrationNewWriteError).
-- This migration is therefore the generated migration's checked-in fallback.
begin;

alter table public.sketchfy_rooms
  drop constraint if exists sketchfy_rooms_game_mode_check;

alter table public.sketchfy_rooms
  add constraint sketchfy_rooms_game_mode_check
  check (game_mode in ('classic', 'korean_learning', 'korean_challenge', 'team', 'initial_quiz'));

drop function if exists public.sketchfy_update_room_settings(uuid, text, integer, integer, integer, text);

create function public.sketchfy_update_room_settings(
  p_room_id uuid,
  p_name text,
  p_max_players integer,
  p_rounds_total integer,
  p_round_seconds integer,
  p_category text,
  p_game_mode text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_member_count integer;
  v_name text := btrim(coalesce(p_name, ''));
  v_mode text;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> v_user then raise exception 'HOST_ONLY'; end if;
  if v_room.status <> 'waiting' then raise exception 'ROOM_NOT_WAITING'; end if;

  v_mode := lower(coalesce(nullif(btrim(p_game_mode), ''), v_room.game_mode));
  if v_mode not in ('classic', 'initial_quiz', 'korean_learning', 'korean_challenge', 'team') then
    raise exception 'INVALID_GAME_MODE';
  end if;
  if v_room.game_mode = 'team' and v_mode not in ('team', 'classic', 'initial_quiz') then
    raise exception 'INVALID_GAME_MODE';
  end if;

  select count(*) into v_member_count from public.sketchfy_room_members
  where room_id = p_room_id and left_at is null;
  if char_length(v_name) not between 2 and 60 then raise exception 'INVALID_ROOM_NAME'; end if;
  if p_max_players not between greatest(2, v_member_count) and 8 then raise exception 'INVALID_MAX_PLAYERS'; end if;
  if p_rounds_total not between 1 and 20 then raise exception 'INVALID_ROUNDS'; end if;
  if p_round_seconds not between 30 and 600 then raise exception 'INVALID_ROUND_SECONDS'; end if;
  if btrim(coalesce(p_category, '')) = '' then raise exception 'INVALID_CATEGORY'; end if;

  update public.sketchfy_rooms
  set name = v_name,
      max_players = p_max_players,
      rounds_total = p_rounds_total,
      round_seconds = p_round_seconds,
      category = btrim(p_category),
      game_mode = v_mode,
      updated_at = now()
  where id = p_room_id;

  -- A former 2v2 room must not carry team assignments into a non-team game.
  if v_mode <> 'team' then
    update public.sketchfy_room_members set team_key = null
    where room_id = p_room_id and left_at is null;
  end if;

  insert into public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
  values (p_room_id, null, null, 'system', 'ROOM_SETTINGS_UPDATED', false);
end;
$$;

create or replace function public.sketchfy_start_initial_quiz(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_initials text;
  v_quiz_id uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> v_user then raise exception 'HOST_ONLY'; end if;
  if v_room.status <> 'playing' then raise exception 'INITIAL_QUIZ_INVALID_STATUS'; end if;
  if v_room.game_mode <> 'initial_quiz' and v_room.current_round_id is null then
    raise exception 'INITIAL_QUIZ_INVALID_STATUS';
  end if;
  if exists (select 1 from public.sketchfy_initial_quiz_rounds where room_id = p_room_id and status = 'active') then
    raise exception 'INITIAL_QUIZ_ACTIVE';
  end if;

  select pool.initials into v_initials
  from (
    select initials from public.sketchfy_initial_quiz_lexicon
    where enabled group by initials having count(*) >= 4
  ) pool
  order by random() limit 1;
  if v_initials is null then raise exception 'INITIAL_QUIZ_CONTENT_UNAVAILABLE'; end if;

  insert into public.sketchfy_initial_quiz_rounds(room_id, initials, started_by, ends_at)
  values (p_room_id, v_initials, v_user, now() + interval '30 seconds')
  returning id into v_quiz_id;
  insert into public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
  values (p_room_id, case when v_room.game_mode = 'initial_quiz' then null else v_room.current_round_id end, null, 'system', 'INITIAL_QUIZ_STARTED', false);
  return v_quiz_id;
end;
$$;

create or replace function public.sketchfy_start_game(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_room public.sketchfy_rooms;
  v_user uuid := auth.uid();
  v_player_count integer;
  v_red_count integer;
  v_blue_count integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> v_user then raise exception 'HOST_ONLY'; end if;
  if v_room.status <> 'waiting' then raise exception 'INVALID_STATUS'; end if;
  select count(*) into v_player_count from public.sketchfy_room_members where room_id = p_room_id and left_at is null;
  if v_room.game_mode = 'team' then
    select count(*) filter (where team_key = 'red'), count(*) filter (where team_key = 'blue') into v_red_count, v_blue_count
      from public.sketchfy_room_members where room_id = p_room_id and left_at is null and not is_bot;
    if v_player_count <> 4 or v_red_count <> 2 or v_blue_count <> 2 then raise exception 'TEAM_REQUIRES_2V2'; end if;
  elsif v_player_count < 2 then
    raise exception 'NEED_2_PLAYERS';
  end if;
  if exists (select 1 from public.sketchfy_room_members m where m.room_id = p_room_id and m.left_at is null and m.user_id <> v_room.host_id and not m.is_ready) then
    raise exception 'PLAYERS_NOT_READY';
  end if;

  update public.sketchfy_room_members set score = 0, last_guess_at = null where room_id = p_room_id and left_at is null;
  update public.sketchfy_rooms
  set status = 'playing', started_at = now(), finished_at = null,
      current_round = 0, current_drawer_id = null, current_round_id = null, updated_at = now()
  where id = p_room_id;

  if v_room.game_mode = 'initial_quiz' then
    return public.sketchfy_start_initial_quiz(p_room_id);
  end if;
  return public.sketchfy_start_next_round(p_room_id);
end;
$$;

create or replace function public.sketchfy_submit_initial_quiz_answer(
  p_room_id uuid,
  p_quiz_id uuid,
  p_answer text
)
returns table(accepted boolean, rank integer, score_delta integer, message text)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_quiz public.sketchfy_initial_quiz_rounds;
  v_room public.sketchfy_rooms;
  v_normalized text := public.sketchfy_norm_text(p_answer);
  v_rank integer;
  v_score integer;
  v_participants integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_quiz from public.sketchfy_initial_quiz_rounds where id = p_quiz_id and room_id = p_room_id for update;
  if not found then raise exception 'INITIAL_QUIZ_NOT_FOUND'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not exists (select 1 from public.sketchfy_room_members where room_id = p_room_id and user_id = v_user and left_at is null and not is_bot) then raise exception 'NOT_MEMBER'; end if;
  if v_quiz.status <> 'active' or v_quiz.ends_at <= now() then
    update public.sketchfy_initial_quiz_rounds set status = 'finished', finished_at = coalesce(finished_at, now()) where id = v_quiz.id;
    if v_room.game_mode = 'initial_quiz' then
      update public.sketchfy_rooms set status = 'waiting', current_round = 0, current_drawer_id = null, current_round_id = null, updated_at = now() where id = p_room_id;
      update public.sketchfy_room_members set is_ready = case when is_bot then true else false end where room_id = p_room_id and left_at is null;
    end if;
    return query select false, null::integer, 0, 'INITIAL_QUIZ_ENDED'; return;
  end if;
  if exists (select 1 from public.sketchfy_initial_quiz_answers where quiz_id = v_quiz.id and user_id = v_user) then return query select false, null::integer, 0, 'INITIAL_QUIZ_ALREADY_ANSWERED'; return; end if;
  if char_length(v_normalized) = 0 then return query select false, null::integer, 0, 'EMPTY'; return; end if;
  if not exists (select 1 from public.sketchfy_initial_quiz_lexicon l where l.initials = v_quiz.initials and l.enabled and l.normalized_answer = v_normalized) then return query select false, null::integer, 0, 'INITIAL_QUIZ_INVALID_ANSWER'; return; end if;
  if exists (select 1 from public.sketchfy_initial_quiz_answers where quiz_id = v_quiz.id and normalized_answer = v_normalized) then return query select false, null::integer, 0, 'INITIAL_QUIZ_WORD_USED'; return; end if;

  select count(*) + 1 into v_rank from public.sketchfy_initial_quiz_answers where quiz_id = v_quiz.id;
  v_score := case v_rank when 1 then 30 when 2 then 20 when 3 then 10 else 0 end;
  insert into public.sketchfy_initial_quiz_answers(quiz_id, user_id, answer, normalized_answer, rank, score_delta)
  values (v_quiz.id, v_user, btrim(p_answer), v_normalized, v_rank, v_score);
  update public.sketchfy_room_members set score = score + v_score, last_seen_at = now() where room_id = p_room_id and user_id = v_user;
  select count(*) into v_participants from public.sketchfy_room_members where room_id = p_room_id and left_at is null and not is_bot;
  if v_rank >= v_participants then
    update public.sketchfy_initial_quiz_rounds set status = 'finished', finished_at = now() where id = v_quiz.id;
    if v_room.game_mode = 'initial_quiz' then
      update public.sketchfy_rooms set status = 'waiting', current_round = 0, current_drawer_id = null, current_round_id = null, updated_at = now() where id = p_room_id;
      update public.sketchfy_room_members set is_ready = case when is_bot then true else false end where room_id = p_room_id and left_at is null;
    end if;
    insert into public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct) values (p_room_id, null, null, 'system', 'INITIAL_QUIZ_FINISHED', false);
  end if;
  return query select true, v_rank, v_score, 'INITIAL_QUIZ_ACCEPTED';
end;
$$;

create or replace function public.sketchfy_get_initial_quiz(p_room_id uuid)
returns table(id uuid, initials text, status text, ends_at timestamptz, participant_count integer, answers jsonb)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_expired_room uuid;
  v_mode text;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not exists (select 1 from public.sketchfy_room_members where room_id = p_room_id and user_id = v_user and left_at is null) then raise exception 'NOT_MEMBER'; end if;
  update public.sketchfy_initial_quiz_rounds set status = 'finished', finished_at = now()
  where room_id = p_room_id and status = 'active' and ends_at <= now()
  returning room_id into v_expired_room;
  if v_expired_room is not null then
    select game_mode into v_mode from public.sketchfy_rooms where id = p_room_id for update;
    if v_mode = 'initial_quiz' then
      update public.sketchfy_rooms set status = 'waiting', current_round = 0, current_drawer_id = null, current_round_id = null, updated_at = now() where id = p_room_id;
      update public.sketchfy_room_members set is_ready = case when is_bot then true else false end where room_id = p_room_id and left_at is null;
    end if;
    insert into public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct) values (p_room_id, null, null, 'system', 'INITIAL_QUIZ_FINISHED', false);
  end if;
  return query
  with latest as (select q.* from public.sketchfy_initial_quiz_rounds q where q.room_id = p_room_id order by q.started_at desc limit 1)
  select q.id, q.initials, q.status, q.ends_at,
    (select count(*)::integer from public.sketchfy_room_members m where m.room_id = p_room_id and m.left_at is null and not m.is_bot),
    coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'nickname', p.nickname, 'answer', a.answer, 'rank', a.rank, 'score_delta', a.score_delta, 'created_at', a.created_at) order by a.rank)
      from public.sketchfy_initial_quiz_answers a join public.sketchfy_profiles p on p.id = a.user_id where a.quiz_id = q.id), '[]'::jsonb)
  from latest q;
end;
$$;

revoke all on function public.sketchfy_update_room_settings(uuid, text, integer, integer, integer, text, text) from public, anon;
revoke all on function public.sketchfy_start_initial_quiz(uuid) from public, anon;
revoke all on function public.sketchfy_start_game(uuid) from public, anon;
revoke all on function public.sketchfy_submit_initial_quiz_answer(uuid, uuid, text) from public, anon;
revoke all on function public.sketchfy_get_initial_quiz(uuid) from public, anon;
grant execute on function public.sketchfy_update_room_settings(uuid, text, integer, integer, integer, text, text) to authenticated;
grant execute on function public.sketchfy_start_initial_quiz(uuid) to authenticated;
grant execute on function public.sketchfy_start_game(uuid) to authenticated;
grant execute on function public.sketchfy_submit_initial_quiz_answer(uuid, uuid, text) to authenticated;
grant execute on function public.sketchfy_get_initial_quiz(uuid) to authenticated;

commit;
