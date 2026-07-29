-- Room continuity and an opt-in initial-consonant race.  Classic canvas
-- events and the existing chat/message contract are intentionally untouched.

begin;

create table if not exists public.sketchfy_initial_quiz_rounds (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.sketchfy_rooms(id) on delete cascade,
  initials text not null check (char_length(initials) between 2 and 5),
  status text not null default 'active' check (status in ('active', 'finished')),
  started_by uuid not null references auth.users(id),
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  finished_at timestamptz
);

create unique index if not exists uq_sketchfy_initial_quiz_active_room
  on public.sketchfy_initial_quiz_rounds(room_id) where status = 'active';
create index if not exists idx_sketchfy_initial_quiz_room_started
  on public.sketchfy_initial_quiz_rounds(room_id, started_at desc);

create table if not exists public.sketchfy_initial_quiz_answers (
  id bigint generated always as identity primary key,
  quiz_id uuid not null references public.sketchfy_initial_quiz_rounds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  answer text not null check (char_length(answer) between 1 and 48),
  normalized_answer text not null,
  rank integer not null check (rank > 0),
  score_delta integer not null default 0 check (score_delta >= 0),
  created_at timestamptz not null default now(),
  unique (quiz_id, user_id),
  unique (quiz_id, normalized_answer),
  unique (quiz_id, rank)
);

create index if not exists idx_sketchfy_initial_quiz_answers_quiz_rank
  on public.sketchfy_initial_quiz_answers(quiz_id, rank);

-- The dedicated, reviewed lexicon guarantees that a prompt has enough valid
-- answers for a room race. It is deliberately separate from drawing words.
create table if not exists public.sketchfy_initial_quiz_lexicon (
  initials text not null,
  answer text not null,
  normalized_answer text generated always as (public.sketchfy_norm_text(answer)) stored,
  enabled boolean not null default true,
  primary key (initials, answer)
);

insert into public.sketchfy_initial_quiz_lexicon(initials, answer) values
  ('ㅊㅇ', '치약'), ('ㅊㅇ', '추위'), ('ㅊㅇ', '초연'), ('ㅊㅇ', '천안'), ('ㅊㅇ', '창업'), ('ㅊㅇ', '청어'),
  ('ㄱㅂ', '가방'), ('ㄱㅂ', '김밥'), ('ㄱㅂ', '고백'), ('ㄱㅂ', '기부'), ('ㄱㅂ', '공부'), ('ㄱㅂ', '갈비'),
  ('ㅅㄱ', '사과'), ('ㅅㄱ', '수건'), ('ㅅㄱ', '소금'), ('ㅅㄱ', '시계'), ('ㅅㄱ', '사슴'), ('ㅅㄱ', '세계'),
  ('ㅇㅈ', '의자'), ('ㅇㅈ', '우주'), ('ㅇㅈ', '약속'), ('ㅇㅈ', '운전'), ('ㅇㅈ', '왕자'), ('ㅇㅈ', '이제'),
  ('ㄷㄱ', '도자기'), ('ㄷㄱ', '달걀'), ('ㄷㄱ', '대기'), ('ㄷㄱ', '동굴'), ('ㄷㄱ', '대구'), ('ㄷㄱ', '단골')
on conflict (initials, answer) do update set enabled = true;

alter table public.sketchfy_initial_quiz_rounds enable row level security;
alter table public.sketchfy_initial_quiz_answers enable row level security;
alter table public.sketchfy_initial_quiz_lexicon enable row level security;

-- Realtime needs a SELECT policy to deliver only the quiz state for rooms a
-- player is still in. Writes remain RPC-only and have no direct policy.
drop policy if exists "room members read initial quiz rounds" on public.sketchfy_initial_quiz_rounds;
create policy "room members read initial quiz rounds"
on public.sketchfy_initial_quiz_rounds for select to authenticated
using (exists (
  select 1 from public.sketchfy_room_members m
  where m.room_id = sketchfy_initial_quiz_rounds.room_id
    and m.user_id = (select auth.uid()) and m.left_at is null
));
drop policy if exists "room members read initial quiz answers" on public.sketchfy_initial_quiz_answers;
create policy "room members read initial quiz answers"
on public.sketchfy_initial_quiz_answers for select to authenticated
using (exists (
  select 1 from public.sketchfy_initial_quiz_rounds q
  join public.sketchfy_room_members m on m.room_id = q.room_id
  where q.id = sketchfy_initial_quiz_answers.quiz_id
    and m.user_id = (select auth.uid()) and m.left_at is null
));
grant select on public.sketchfy_initial_quiz_rounds, public.sketchfy_initial_quiz_answers to authenticated;

create or replace function public.sketchfy_initials(p_word text)
returns text
language plpgsql
immutable
set search_path = pg_catalog, public
as $$
declare
  v_index integer;
  v_char text;
  v_code integer;
  v_initials constant text[] := array['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  v_result text := '';
begin
  if p_word is null or char_length(btrim(p_word)) = 0 then return null; end if;
  for v_index in 1..char_length(btrim(p_word)) loop
    v_char := substr(btrim(p_word), v_index, 1);
    v_code := unicode(v_char) - 44032;
    if v_code < 0 or v_code >= 11172 then return null; end if;
    v_result := v_result || v_initials[(v_code / 588)::integer + 1];
  end loop;
  return v_result;
end;
$$;

create or replace function public.sketchfy_update_room_settings(
  p_room_id uuid,
  p_name text,
  p_max_players integer,
  p_rounds_total integer,
  p_round_seconds integer,
  p_category text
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
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> v_user then raise exception 'HOST_ONLY'; end if;
  if v_room.status <> 'waiting' then raise exception 'ROOM_NOT_WAITING'; end if;
  select count(*) into v_member_count from public.sketchfy_room_members where room_id = p_room_id and left_at is null;
  if char_length(v_name) not between 2 and 60 then raise exception 'INVALID_ROOM_NAME'; end if;
  if p_max_players not between greatest(2, v_member_count) and 8 then raise exception 'INVALID_MAX_PLAYERS'; end if;
  if p_rounds_total not between 1 and 20 then raise exception 'INVALID_ROUNDS'; end if;
  if p_round_seconds not between 30 and 600 then raise exception 'INVALID_ROUND_SECONDS'; end if;
  if btrim(coalesce(p_category, '')) = '' then raise exception 'INVALID_CATEGORY'; end if;

  update public.sketchfy_rooms
  set name = v_name, max_players = p_max_players, rounds_total = p_rounds_total,
      round_seconds = p_round_seconds, category = btrim(p_category), updated_at = now()
  where id = p_room_id;
  insert into public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
  values (p_room_id, null, null, 'system', 'ROOM_SETTINGS_UPDATED', false);
end;
$$;

create or replace function public.sketchfy_reopen_room(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.status <> 'finished' then raise exception 'ROOM_NOT_FINISHED'; end if;
  if not exists (select 1 from public.sketchfy_room_members where room_id = p_room_id and user_id = v_user and left_at is null) then raise exception 'NOT_MEMBER'; end if;

  update public.sketchfy_rooms
  set status = 'waiting', current_round = 0, current_drawer_id = null, current_round_id = null,
      started_at = null, finished_at = null, updated_at = now()
  where id = p_room_id;
  update public.sketchfy_room_members
  set score = 0, is_ready = case when is_bot then true else false end, last_guess_at = null, last_seen_at = now()
  where room_id = p_room_id and left_at is null;
  insert into public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
  values (p_room_id, null, null, 'system', 'ROOM_REOPENED', false);
  return p_room_id;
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
  if v_room.status <> 'playing' or v_room.current_round_id is null then raise exception 'INITIAL_QUIZ_INVALID_STATUS'; end if;
  if exists (select 1 from public.sketchfy_initial_quiz_rounds where room_id = p_room_id and status = 'active') then raise exception 'INITIAL_QUIZ_ACTIVE'; end if;

  select pool.initials into v_initials
  from (
    select initials
    from public.sketchfy_initial_quiz_lexicon
    where enabled
    group by initials
    having count(*) >= 4
  ) pool
  order by random()
  limit 1;
  if v_initials is null then raise exception 'INITIAL_QUIZ_CONTENT_UNAVAILABLE'; end if;

  insert into public.sketchfy_initial_quiz_rounds(room_id, initials, started_by, ends_at)
  values (p_room_id, v_initials, v_user, now() + interval '30 seconds')
  returning id into v_quiz_id;
  insert into public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
  values (p_room_id, v_room.current_round_id, null, 'system', 'INITIAL_QUIZ_STARTED', false);
  return v_quiz_id;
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
  v_normalized text := public.sketchfy_norm_text(p_answer);
  v_rank integer;
  v_score integer;
  v_participants integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_quiz from public.sketchfy_initial_quiz_rounds where id = p_quiz_id and room_id = p_room_id for update;
  if not found then raise exception 'INITIAL_QUIZ_NOT_FOUND'; end if;
  if not exists (select 1 from public.sketchfy_room_members where room_id = p_room_id and user_id = v_user and left_at is null and not is_bot) then raise exception 'NOT_MEMBER'; end if;
  if v_quiz.status <> 'active' or v_quiz.ends_at <= now() then
    update public.sketchfy_initial_quiz_rounds set status = 'finished', finished_at = coalesce(finished_at, now()) where id = v_quiz.id;
    return query select false, null::integer, 0, 'INITIAL_QUIZ_ENDED';
    return;
  end if;
  if exists (select 1 from public.sketchfy_initial_quiz_answers where quiz_id = v_quiz.id and user_id = v_user) then
    return query select false, null::integer, 0, 'INITIAL_QUIZ_ALREADY_ANSWERED';
    return;
  end if;
  if char_length(v_normalized) = 0 then
    return query select false, null::integer, 0, 'EMPTY';
    return;
  end if;
  if not exists (
    select 1 from public.sketchfy_initial_quiz_lexicon l
    where l.initials = v_quiz.initials and l.enabled and l.normalized_answer = v_normalized
  ) then
    return query select false, null::integer, 0, 'INITIAL_QUIZ_INVALID_ANSWER';
    return;
  end if;
  if exists (select 1 from public.sketchfy_initial_quiz_answers where quiz_id = v_quiz.id and normalized_answer = v_normalized) then
    return query select false, null::integer, 0, 'INITIAL_QUIZ_WORD_USED';
    return;
  end if;

  select count(*) + 1 into v_rank from public.sketchfy_initial_quiz_answers where quiz_id = v_quiz.id;
  v_score := case v_rank when 1 then 30 when 2 then 20 when 3 then 10 else 0 end;
  insert into public.sketchfy_initial_quiz_answers(quiz_id, user_id, answer, normalized_answer, rank, score_delta)
  values (v_quiz.id, v_user, btrim(p_answer), v_normalized, v_rank, v_score);
  update public.sketchfy_room_members set score = score + v_score, last_seen_at = now() where room_id = p_room_id and user_id = v_user;
  select count(*) into v_participants from public.sketchfy_room_members where room_id = p_room_id and left_at is null and not is_bot;
  if v_rank >= v_participants then
    update public.sketchfy_initial_quiz_rounds set status = 'finished', finished_at = now() where id = v_quiz.id;
    insert into public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
    values (p_room_id, null, null, 'system', 'INITIAL_QUIZ_FINISHED', false);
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
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not exists (select 1 from public.sketchfy_room_members where room_id = p_room_id and user_id = v_user and left_at is null) then raise exception 'NOT_MEMBER'; end if;
  update public.sketchfy_initial_quiz_rounds set status = 'finished', finished_at = now()
  where room_id = p_room_id and status = 'active' and ends_at <= now();
  return query
  with latest as (
    select q.* from public.sketchfy_initial_quiz_rounds q where q.room_id = p_room_id order by q.started_at desc limit 1
  )
  select q.id, q.initials, q.status, q.ends_at,
    (select count(*)::integer from public.sketchfy_room_members m where m.room_id = p_room_id and m.left_at is null and not m.is_bot),
    coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'nickname', p.nickname, 'answer', a.answer, 'rank', a.rank, 'score_delta', a.score_delta, 'created_at', a.created_at) order by a.rank)
      from public.sketchfy_initial_quiz_answers a join public.sketchfy_profiles p on p.id = a.user_id where a.quiz_id = q.id), '[]'::jsonb)
  from latest q;
end;
$$;

-- Allow a fresh result on every replay, and make the result view use the
-- latest finished session rather than the room's cumulative history.
create or replace function public.sketchfy_finish_game(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare v_user uuid := auth.uid(); v_room public.sketchfy_rooms; v_winner uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> v_user then raise exception 'HOST_ONLY'; end if;
  if v_room.status = 'finished' then return p_room_id; end if;
  if v_room.status <> 'playing' then raise exception 'INVALID_STATUS'; end if;
  if v_room.current_round < v_room.rounds_total then raise exception 'ROUNDS_REMAINING'; end if;
  if exists (select 1 from public.sketchfy_rounds r where r.id = v_room.current_round_id and r.status = 'drawing') then raise exception 'ROUND_STILL_ACTIVE'; end if;
  select m.user_id into v_winner from public.sketchfy_room_members m where m.room_id = p_room_id and m.left_at is null order by m.score desc, m.joined_at asc limit 1;
  update public.sketchfy_rooms set status = 'finished', finished_at = now(), updated_at = now() where id = p_room_id;
  insert into public.sketchfy_game_results(room_id, winner_id, final_scores, rounds_played, started_at, finished_at)
  select p_room_id, v_winner, coalesce(jsonb_object_agg(m.user_id::text, m.score), '{}'::jsonb), v_room.current_round, v_room.started_at, now()
  from public.sketchfy_room_members m where m.room_id = p_room_id and m.left_at is null;
  update public.sketchfy_profiles p set games_played = p.games_played + 1, total_score = p.total_score + m.score, updated_at = now()
  from public.sketchfy_room_members m where m.room_id = p_room_id and m.left_at is null and p.id = m.user_id;
  update public.sketchfy_profiles set wins = wins + 1, updated_at = now() where id = v_winner;
  return p_room_id;
end;
$$;

-- A reopened room starts its visible round counter from one again. Round rows
-- remain a full transcript, so their database-only round_no must stay unique
-- across successive games in the same room.
create or replace function public.sketchfy_start_next_round(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid(); v_room public.sketchfy_rooms; v_current_status text;
  v_members uuid[]; v_count integer; v_index integer := 0; v_i integer; v_next_drawer uuid;
  v_word_id bigint; v_round_no integer; v_round_id uuid; v_target_team text; v_team_round_count integer;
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
    select case when v_room.current_drawer_id is null then 'red' when m.team_key = 'red' then 'blue' else 'red' end
      into v_target_team from public.sketchfy_room_members m where m.room_id = p_room_id and m.user_id = v_room.current_drawer_id;
    v_target_team := coalesce(v_target_team, 'red');
    select count(*) into v_team_round_count from public.sketchfy_rounds r join public.sketchfy_room_members m on m.room_id = r.room_id and m.user_id = r.drawer_id
      where r.room_id = p_room_id and m.team_key = v_target_team and r.started_at >= v_room.started_at;
    select array_agg(user_id order by seat_order) into v_members from public.sketchfy_room_members where room_id = p_room_id and left_at is null and not is_bot and team_key = v_target_team;
    v_count := cardinality(v_members); if v_count <> 2 then raise exception 'TEAM_BALANCE_INVALID'; end if;
    v_next_drawer := v_members[(v_team_round_count % v_count) + 1];
  else
    select array_agg(user_id order by seat_order) into v_members from public.sketchfy_room_members where room_id = p_room_id and left_at is null;
    v_count := cardinality(v_members); if v_count is null or v_count < 2 then raise exception 'NEED_2_PLAYERS'; end if;
    if v_room.current_drawer_id is not null then for v_i in 1..v_count loop if v_members[v_i] = v_room.current_drawer_id then v_index := v_i; exit; end if; end loop; end if;
    v_next_drawer := v_members[(v_index % v_count) + 1];
  end if;

  select w.id into v_word_id from public.sketchfy_words w
  where w.enabled and lower(btrim(coalesce(w.part_of_speech, 'noun'))) = 'noun'
    and (v_room.game_mode in ('classic', 'team') or coalesce(w.learning_enabled, false))
    and (v_room.learning_level is null or w.learning_level is null or w.learning_level = v_room.learning_level)
    and not exists (select 1 from public.sketchfy_rounds previous where previous.room_id = p_room_id and previous.word_id = w.id and previous.started_at >= v_room.started_at)
  order by random() limit 1;
  if v_word_id is null then raise exception 'NO_WORD'; end if;
  select coalesce(max(round_no), 0) + 1 into v_round_no from public.sketchfy_rounds where room_id = p_room_id;
  insert into public.sketchfy_rounds(room_id, round_no, drawer_id, word_id, status, started_at, ends_at)
  values (p_room_id, v_round_no, v_next_drawer, v_word_id, 'drawing', now(), now() + make_interval(secs => v_room.round_seconds)) returning id into v_round_id;
  update public.sketchfy_room_members set is_ready = false where room_id = p_room_id and left_at is null;
  update public.sketchfy_rooms set current_round = current_round + 1, current_drawer_id = v_next_drawer, current_round_id = v_round_id, updated_at = now() where id = p_room_id;
  insert into public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct) values (p_room_id, v_round_id, v_next_drawer, 'system', 'ROUND_STARTED', false);
  return v_round_id;
end;
$$;

create or replace function public.sketchfy_get_game_result(p_room_id uuid)
returns table(user_id uuid, nickname text, avatar_seed text, score integer, rank integer, correct_guesses bigint, successful_drawings bigint, is_winner boolean)
language plpgsql security definer set search_path = pg_catalog, public, auth
as $$
declare v_user uuid := auth.uid(); v_result public.sketchfy_game_results;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not exists (select 1 from public.sketchfy_room_members where room_id = p_room_id and user_id = v_user) then raise exception 'FORBIDDEN'; end if;
  select * into v_result from public.sketchfy_game_results where room_id = p_room_id order by finished_at desc limit 1;
  if not found then return; end if;
  return query
  select m.user_id, p.nickname, p.avatar_seed, coalesce((v_result.final_scores ->> m.user_id::text)::integer, 0),
    row_number() over (order by coalesce((v_result.final_scores ->> m.user_id::text)::integer, 0) desc, m.joined_at asc)::integer,
    (select count(*) from public.sketchfy_messages msg where msg.room_id = p_room_id and msg.user_id = m.user_id and msg.type = 'correct' and msg.is_correct and msg.created_at between v_result.started_at and v_result.finished_at),
    (select count(*) from public.sketchfy_rounds r where r.room_id = p_room_id and r.drawer_id = m.user_id and r.started_at between v_result.started_at and v_result.finished_at and exists (select 1 from public.sketchfy_messages msg where msg.room_id = p_room_id and msg.round_id = r.id and msg.type = 'correct' and msg.is_correct)),
    m.user_id = v_result.winner_id
  from public.sketchfy_room_members m join public.sketchfy_profiles p on p.id = m.user_id
  where m.room_id = p_room_id and m.left_at is null
  order by coalesce((v_result.final_scores ->> m.user_id::text)::integer, 0) desc, m.joined_at asc;
end;
$$;

revoke all on function public.sketchfy_update_room_settings(uuid, text, integer, integer, integer, text) from public, anon;
revoke all on function public.sketchfy_reopen_room(uuid) from public, anon;
revoke all on function public.sketchfy_start_initial_quiz(uuid) from public, anon;
revoke all on function public.sketchfy_submit_initial_quiz_answer(uuid, uuid, text) from public, anon;
revoke all on function public.sketchfy_get_initial_quiz(uuid) from public, anon;
grant execute on function public.sketchfy_update_room_settings(uuid, text, integer, integer, integer, text) to authenticated;
grant execute on function public.sketchfy_reopen_room(uuid) to authenticated;
grant execute on function public.sketchfy_start_initial_quiz(uuid) to authenticated;
grant execute on function public.sketchfy_submit_initial_quiz_answer(uuid, uuid, text) to authenticated;
grant execute on function public.sketchfy_get_initial_quiz(uuid) to authenticated;
revoke execute on function public.sketchfy_finish_game(uuid) from public, anon;
grant execute on function public.sketchfy_finish_game(uuid) to authenticated;
revoke execute on function public.sketchfy_start_next_round(uuid) from public, anon;
grant execute on function public.sketchfy_start_next_round(uuid) to authenticated;
revoke execute on function public.sketchfy_get_game_result(uuid) from public, anon;
grant execute on function public.sketchfy_get_game_result(uuid) to authenticated;

do $$ begin alter publication supabase_realtime add table public.sketchfy_initial_quiz_rounds; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.sketchfy_initial_quiz_answers; exception when duplicate_object then null; end $$;

commit;
