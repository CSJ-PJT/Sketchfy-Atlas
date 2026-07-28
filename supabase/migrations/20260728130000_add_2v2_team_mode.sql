-- Launch-ready 2v2 team mode.  This migration deliberately leaves the canvas
-- and realtime payload contracts untouched: teams only affect room membership,
-- drawer rotation and score resolution.

begin;

alter table public.sketchfy_room_members
  add column if not exists team_key text;

alter table public.sketchfy_room_members
  drop constraint if exists sketchfy_room_members_team_key_check;
alter table public.sketchfy_room_members
  add constraint sketchfy_room_members_team_key_check
  check (team_key is null or team_key in ('red', 'blue'));

create index if not exists idx_sketchfy_room_members_active_team
  on public.sketchfy_room_members (room_id, team_key, seat_order)
  where left_at is null;

-- The original schema predated the client GameMode union and rejected `team`.
alter table public.sketchfy_rooms
  drop constraint if exists sketchfy_rooms_game_mode_check;
alter table public.sketchfy_rooms
  add constraint sketchfy_rooms_game_mode_check
  check (game_mode in ('classic', 'korean_learning', 'korean_challenge', 'team'));

create or replace function public.sketchfy_create_room(
  p_name text,
  p_visibility text,
  p_password text,
  p_max_players integer,
  p_rounds_total integer,
  p_round_seconds integer,
  p_category text,
  p_language text default 'global',
  p_region text default 'global',
  p_quick_match boolean default true,
  p_game_mode text default 'classic',
  p_learning_level text default null,
  p_allow_translation_answer boolean default true,
  p_hint_mode text default 'progressive'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room_id uuid;
  v_password_hash text;
  v_name text := btrim(coalesce(p_name, ''));
  v_language text := lower(coalesce(nullif(btrim(p_language), ''), 'global'));
  v_region text := lower(coalesce(nullif(btrim(p_region), ''), 'global'));
  v_hint_mode text := lower(coalesce(nullif(btrim(p_hint_mode), ''), 'progressive'));
  v_game_mode text := lower(coalesce(nullif(btrim(p_game_mode), ''), 'classic'));
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not exists (select 1 from public.sketchfy_profiles p where p.id = v_user) then raise exception 'PROFILE_REQUIRED'; end if;
  if char_length(v_name) not between 2 and 60 then raise exception 'INVALID_ROOM_NAME'; end if;
  if p_visibility not in ('public', 'private') then raise exception 'INVALID_VISIBILITY'; end if;
  if v_game_mode not in ('classic', 'korean_learning', 'korean_challenge', 'team') then raise exception 'INVALID_GAME_MODE'; end if;
  if (v_game_mode = 'team' and p_max_players <> 4) or (v_game_mode <> 'team' and p_max_players not between 2 and 8) then raise exception 'TEAM_REQUIRES_4_PLAYERS'; end if;
  if p_rounds_total not between 1 and 20 then raise exception 'INVALID_ROUNDS'; end if;
  if p_round_seconds not between 30 and 600 then raise exception 'INVALID_ROUND_SECONDS'; end if;
  if v_language not in ('ko', 'en', 'global') then raise exception 'INVALID_LANGUAGE'; end if;
  if v_region not in ('asia', 'america', 'europe', 'global') then raise exception 'INVALID_REGION'; end if;
  if p_learning_level is not null and p_learning_level not in ('beginner', 'elementary', 'intermediate', 'advanced') then raise exception 'INVALID_LEARNING_LEVEL'; end if;
  if v_hint_mode not in ('progressive', 'immediate', 'minimal') then raise exception 'INVALID_HINT_MODE'; end if;
  if p_visibility = 'private' and (p_password is null or char_length(p_password) < 4) then raise exception 'INVALID_PASSWORD'; end if;
  if exists (
    select 1 from public.sketchfy_room_members m join public.sketchfy_rooms r on r.id = m.room_id
    where m.user_id = v_user and m.left_at is null and r.status in ('waiting', 'playing') and not coalesce(r.is_test, false)
  ) then raise exception 'ACTIVE_ROOM_EXISTS'; end if;

  if p_visibility = 'private' then v_password_hash := crypt(p_password, gen_salt('bf')); end if;
  insert into public.sketchfy_rooms (
    code, name, host_id, visibility, password_hash, max_players, rounds_total, round_seconds,
    category, language, region, quick_match, game_mode, learning_level, allow_translation_answer, hint_mode
  ) values (
    public.sketchfy_generate_room_code(), v_name, v_user, p_visibility, v_password_hash,
    case when v_game_mode = 'team' then 4 else p_max_players end,
    p_rounds_total, p_round_seconds, coalesce(nullif(btrim(p_category), ''), 'daily'),
    v_language, v_region, coalesce(p_quick_match, true), v_game_mode,
    p_learning_level, coalesce(p_allow_translation_answer, true), v_hint_mode
  ) returning id into v_room_id;

  insert into public.sketchfy_room_members (room_id, user_id, seat_order, score, is_ready, team_key)
  values (v_room_id, v_user, 1, 0, false, case when v_game_mode = 'team' then 'red' else null end);
  return v_room_id;
end;
$$;

create or replace function public.sketchfy_join_room(
  p_code text,
  p_password text,
  p_language text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_room public.sketchfy_rooms;
  v_user uuid := auth.uid();
  v_next_seat integer;
  v_player_count integer;
  v_team text;
  v_red_count integer;
  v_blue_count integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not exists (select 1 from public.sketchfy_profiles p where p.id = v_user) then raise exception 'PROFILE_REQUIRED'; end if;
  select * into v_room from public.sketchfy_rooms where code = upper(btrim(p_code)) for update;
  if not found or coalesce(v_room.is_test, false) then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.status <> 'waiting' then raise exception 'ROOM_NOT_WAITING'; end if;
  if v_room.visibility = 'private' and (p_password is null or v_room.password_hash is null or crypt(p_password, v_room.password_hash) <> v_room.password_hash) then raise exception 'INVALID_PASSWORD'; end if;
  if exists (select 1 from public.sketchfy_room_members m where m.room_id = v_room.id and m.user_id = v_user and m.left_at is null) then
    update public.sketchfy_room_members set last_seen_at = now() where room_id = v_room.id and user_id = v_user and left_at is null;
    return v_room.id;
  end if;
  if exists (
    select 1 from public.sketchfy_room_members m join public.sketchfy_rooms r on r.id = m.room_id
    where m.user_id = v_user and m.left_at is null and r.id <> v_room.id and r.status in ('waiting', 'playing') and not coalesce(r.is_test, false)
  ) then raise exception 'ACTIVE_ROOM_EXISTS'; end if;
  select count(*) into v_player_count from public.sketchfy_room_members where room_id = v_room.id and left_at is null;
  if v_player_count >= v_room.max_players then raise exception 'ROOM_FULL'; end if;

  if v_room.game_mode = 'team' then
    select count(*) filter (where team_key = 'red'), count(*) filter (where team_key = 'blue')
      into v_red_count, v_blue_count from public.sketchfy_room_members where room_id = v_room.id and left_at is null;
    if v_red_count >= 2 and v_blue_count >= 2 then raise exception 'ROOM_FULL'; end if;
    v_team := case when v_red_count <= v_blue_count then 'red' else 'blue' end;
  end if;

  if exists (select 1 from public.sketchfy_room_members m where m.room_id = v_room.id and m.user_id = v_user) then
    update public.sketchfy_room_members set left_at = null, score = 0, is_ready = false, joined_at = now(), last_seen_at = now(), last_guess_at = null,
      team_key = case when v_room.game_mode = 'team' then coalesce(team_key, v_team) else null end
    where room_id = v_room.id and user_id = v_user;
  else
    select coalesce(max(seat_order), 0) + 1 into v_next_seat from public.sketchfy_room_members where room_id = v_room.id;
    insert into public.sketchfy_room_members (room_id, user_id, seat_order, score, is_ready, team_key)
    values (v_room.id, v_user, v_next_seat, 0, false, v_team);
  end if;
  insert into public.sketchfy_messages (room_id, user_id, type, content, is_correct) values (v_room.id, v_user, 'join', 'PLAYER_JOINED', false);
  return v_room.id;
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
  elsif v_player_count < 2 then raise exception 'NEED_2_PLAYERS'; end if;
  if exists (select 1 from public.sketchfy_room_members m where m.room_id = p_room_id and m.left_at is null and m.user_id <> v_room.host_id and not m.is_ready) then raise exception 'PLAYERS_NOT_READY'; end if;
  update public.sketchfy_room_members set score = 0, last_guess_at = null where room_id = p_room_id and left_at is null;
  update public.sketchfy_rooms set status = 'playing', started_at = now(), finished_at = null, updated_at = now() where id = p_room_id;
  return public.sketchfy_start_next_round(p_room_id);
end;
$$;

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
  if v_room.current_round >= v_room.rounds_total then perform public.sketchfy_finish_game(p_room_id); return v_room.current_round_id; end if;

  if v_room.game_mode = 'team' then
    if (select count(*) from public.sketchfy_room_members where room_id = p_room_id and left_at is null and not is_bot) <> 4 then raise exception 'TEAM_REQUIRES_2V2'; end if;
    select case
      when v_room.current_drawer_id is null then 'red'
      when m.team_key = 'red' then 'blue'
      else 'red'
    end into v_target_team from public.sketchfy_room_members m where m.room_id = p_room_id and m.user_id = v_room.current_drawer_id;
    v_target_team := coalesce(v_target_team, 'red');
    select count(*) into v_team_round_count
      from public.sketchfy_rounds r join public.sketchfy_room_members m on m.room_id = r.room_id and m.user_id = r.drawer_id
      where r.room_id = p_room_id and m.team_key = v_target_team;
    select array_agg(user_id order by seat_order) into v_members from public.sketchfy_room_members
      where room_id = p_room_id and left_at is null and not is_bot and team_key = v_target_team;
    v_count := cardinality(v_members);
    if v_count <> 2 then raise exception 'TEAM_BALANCE_INVALID'; end if;
    v_next_drawer := v_members[(v_team_round_count % v_count) + 1];
  else
    select array_agg(user_id order by seat_order) into v_members from public.sketchfy_room_members where room_id = p_room_id and left_at is null;
    v_count := cardinality(v_members);
    if v_count is null or v_count < 2 then raise exception 'NEED_2_PLAYERS'; end if;
    if v_room.current_drawer_id is not null then
      for v_i in 1..v_count loop if v_members[v_i] = v_room.current_drawer_id then v_index := v_i; exit; end if; end loop;
    end if;
    v_next_drawer := v_members[(v_index % v_count) + 1];
  end if;

  select w.id into v_word_id from public.sketchfy_words w
    where w.enabled and lower(btrim(coalesce(w.part_of_speech, 'noun'))) = 'noun'
      and (v_room.game_mode in ('classic', 'team') or coalesce(w.learning_enabled, false))
      and (v_room.learning_level is null or w.learning_level is null or w.learning_level = v_room.learning_level)
      and not exists (select 1 from public.sketchfy_rounds previous where previous.room_id = p_room_id and previous.word_id = w.id)
    order by random() limit 1;
  if v_word_id is null then raise exception 'NO_WORD'; end if;
  v_round_no := v_room.current_round + 1;
  insert into public.sketchfy_rounds (room_id, round_no, drawer_id, word_id, status, started_at, ends_at)
  values (p_room_id, v_round_no, v_next_drawer, v_word_id, 'drawing', now(), now() + make_interval(secs => v_room.round_seconds)) returning id into v_round_id;
  update public.sketchfy_room_members set is_ready = false where room_id = p_room_id and left_at is null;
  update public.sketchfy_rooms set current_round = v_round_no, current_drawer_id = v_next_drawer, current_round_id = v_round_id, updated_at = now() where id = p_room_id;
  insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct) values (p_room_id, v_round_id, v_next_drawer, 'system', 'ROUND_STARTED', false);
  return v_round_id;
end;
$$;

create or replace function public.sketchfy_submit_guess(
  p_room_id uuid,
  p_round_id uuid,
  p_guess text,
  p_language text default 'global'::text,
  p_hint_stage integer default null::integer
)
returns table(is_correct boolean, score_delta integer, message text)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_norm_guess text;
  v_elapsed integer;
  v_total_players integer;
  v_correct_count integer;
  v_is_match boolean := false;
  v_drawer_team text;
  v_guesser_team text;
begin
  if v_user is null then is_correct := false; score_delta := 0; message := 'AUTH_REQUIRED'; return next; return; end if;
  if p_guess is null or length(trim(p_guess)) = 0 or length(p_guess) > 100 then is_correct := false; score_delta := 0; message := 'INVALID_GUESS'; return next; return; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id;
  if not found or v_room.status <> 'playing' then is_correct := false; score_delta := 0; message := 'GAME_NOT_PLAYING'; return next; return; end if;
  select * into v_round from public.sketchfy_rounds where id = p_round_id and room_id = p_room_id for update;
  if not found or v_round.status <> 'drawing' then is_correct := false; score_delta := 0; message := 'ROUND_NOT_ACTIVE'; return next; return; end if;
  if v_round.drawer_id = v_user then is_correct := false; score_delta := 0; message := 'DRAWER_CANNOT_GUESS'; return next; return; end if;
  if exists (select 1 from public.sketchfy_messages m where m.room_id = p_room_id and m.round_id = p_round_id and m.user_id = v_user and m.type = 'correct' and m.is_correct) then is_correct := false; score_delta := 0; message := 'ALREADY_SOLVED'; return next; return; end if;
  select * into v_word from public.sketchfy_words where id = v_round.word_id;
  if not found then is_correct := false; score_delta := 0; message := 'WORD_MISSING'; return next; return; end if;
  v_norm_guess := public.sketchfy_norm_multilingual_guess(p_guess);
  v_is_match := v_norm_guess <> '' and (
    v_norm_guess = public.sketchfy_norm_multilingual_guess(v_word.word_ko)
    or v_norm_guess = public.sketchfy_norm_multilingual_guess(v_word.word_en)
    or exists (select 1 from public.sketchfy_word_translations tr where tr.word_id = v_word.id and tr.review_status = 'approved' and (v_norm_guess = public.sketchfy_norm_multilingual_guess(tr.translation_text) or (nullif(btrim(tr.reading), '') is not null and v_norm_guess = public.sketchfy_norm_multilingual_guess(tr.reading))))
  );
  if v_is_match then
    select coalesce(sum(case when m.left_at is null and m.user_id <> v_round.drawer_id then 1 else 0 end), 0) into v_total_players from public.sketchfy_room_members m where m.room_id = p_room_id;
    select coalesce(count(*), 0) into v_correct_count from public.sketchfy_messages m where m.room_id = p_room_id and m.round_id = p_round_id and m.type = 'correct' and m.is_correct;
    v_elapsed := greatest(0, extract(epoch from (v_round.ends_at - now()))::int);
    score_delta := 100 + least(100, (v_elapsed::numeric / nullif(v_room.round_seconds, 0)) * 100)::int;
    score_delta := score_delta + greatest(0, (v_total_players - v_correct_count - 1)) * 10;
    update public.sketchfy_room_members set score = score + score_delta, last_seen_at = now() where room_id = p_room_id and user_id = v_user;
    if v_room.game_mode = 'team' then
      select team_key into v_drawer_team from public.sketchfy_room_members where room_id = p_room_id and user_id = v_round.drawer_id;
      select team_key into v_guesser_team from public.sketchfy_room_members where room_id = p_room_id and user_id = v_user;
      if v_drawer_team is not null and v_drawer_team = v_guesser_team then
        update public.sketchfy_room_members set score = score + 20 where room_id = p_room_id and user_id = v_round.drawer_id;
      end if;
    else
      update public.sketchfy_room_members set score = score + 20 where room_id = p_room_id and user_id = v_room.current_drawer_id;
    end if;
    insert into public.sketchfy_messages (room_id, round_id, type, content, is_correct, user_id) values (p_room_id, p_round_id, 'correct', 'correct', true, v_user);
    insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct) values (p_room_id, p_round_id, v_user, 'system', coalesce((select nickname from public.sketchfy_profiles where id = v_user), 'Player') || ' got the correct answer.', true);
    perform public.sketchfy_record_learning_result(p_room_id, p_round_id, v_round.word_id, true, coalesce(lower(p_language), 'global'), v_elapsed, coalesce(p_hint_stage, public.sketchfy_learning_hint_stage(v_room.round_seconds, v_elapsed)), 'guessed_correct', '{}'::jsonb);
    if v_room.game_mode = 'team' then
      update public.sketchfy_rounds set status = 'finished', ended_at = now() where id = p_round_id and status = 'drawing';
      insert into public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type, answer_language, was_correct, hint_stage, metadata) values (v_user, p_room_id, p_round_id, v_round.word_id, 'round_completed', coalesce(lower(p_language), 'global'), true, coalesce(p_hint_stage, 0), jsonb_build_object('team', v_guesser_team, 'drawer_team', v_drawer_team));
    elsif v_correct_count + 1 >= (v_total_players - 1) then
      update public.sketchfy_rounds set status = 'finished', ended_at = now() where id = p_round_id;
      insert into public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type, answer_language, was_correct, hint_stage, metadata) values (v_user, p_room_id, p_round_id, v_round.word_id, 'round_completed', coalesce(lower(p_language), 'global'), true, coalesce(p_hint_stage, 0), '{}'::jsonb);
    end if;
    is_correct := true; message := 'CORRECT'; return next; return;
  end if;
  insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct) values (p_room_id, p_round_id, v_user, 'guess', left(trim(p_guess), 100), false);
  perform public.sketchfy_record_learning_result(p_room_id, p_round_id, v_round.word_id, false, coalesce(lower(p_language), 'global'), greatest(0, extract(epoch from (v_round.ends_at - now()))::int), coalesce(p_hint_stage, 0), 'guessed_wrong', '{}'::jsonb);
  is_correct := false; score_delta := 0; message := 'WRONG'; return next;
end;
$$;

create or replace function public.sketchfy_get_team_result(p_room_id uuid)
returns table(team_key text, total_score integer, member_count integer)
language sql
security definer
set search_path = pg_catalog, public, auth
as $$
  select m.team_key, coalesce(sum(m.score), 0)::integer, count(*)::integer
  from public.sketchfy_room_members m
  where m.room_id = p_room_id and m.left_at is null and m.team_key in ('red', 'blue')
    and public.sketchfy_is_room_member(p_room_id, auth.uid())
  group by m.team_key
  order by 2 desc, m.team_key;
$$;

revoke all on function public.sketchfy_create_room(text,text,text,integer,integer,integer,text,text,text,boolean,text,text,boolean,text) from public, anon;
grant execute on function public.sketchfy_create_room(text,text,text,integer,integer,integer,text,text,text,boolean,text,text,boolean,text) to authenticated;
revoke all on function public.sketchfy_join_room(text,text,text) from public, anon;
grant execute on function public.sketchfy_join_room(text,text,text) to authenticated;
revoke all on function public.sketchfy_start_game(uuid), public.sketchfy_start_next_round(uuid), public.sketchfy_submit_guess(uuid,uuid,text,text,integer), public.sketchfy_get_team_result(uuid) from public, anon;
grant execute on function public.sketchfy_start_game(uuid), public.sketchfy_start_next_round(uuid), public.sketchfy_submit_guess(uuid,uuid,text,text,integer), public.sketchfy_get_team_result(uuid) to authenticated;

commit;
