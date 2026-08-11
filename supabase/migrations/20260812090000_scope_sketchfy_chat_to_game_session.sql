begin;

create table if not exists public.sketchfy_game_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.sketchfy_rooms(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create index if not exists idx_sketchfy_game_sessions_room_started
  on public.sketchfy_game_sessions (room_id, started_at desc);

alter table public.sketchfy_rooms
  add column if not exists current_game_session_id uuid references public.sketchfy_game_sessions(id) on delete set null;

alter table public.sketchfy_messages
  add column if not exists game_session_id uuid references public.sketchfy_game_sessions(id) on delete cascade,
  add column if not exists score_delta integer;

create index if not exists idx_sketchfy_messages_room_session_created
  on public.sketchfy_messages (room_id, game_session_id, created_at);

create or replace function public.sketchfy_scope_message_to_current_game_session()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  select current_game_session_id
  into new.game_session_id
  from public.sketchfy_rooms
  where id = new.room_id;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return new;
end;
$$;

drop trigger if exists sketchfy_scope_message_to_current_game_session on public.sketchfy_messages;
create trigger sketchfy_scope_message_to_current_game_session
before insert on public.sketchfy_messages
for each row execute function public.sketchfy_scope_message_to_current_game_session();

alter table public.sketchfy_game_sessions enable row level security;
drop policy if exists sketchfy_game_sessions_select on public.sketchfy_game_sessions;
create policy sketchfy_game_sessions_select on public.sketchfy_game_sessions for select to authenticated using (
  exists (select 1 from public.sketchfy_room_members m where m.room_id = sketchfy_game_sessions.room_id and m.user_id = (select auth.uid()) and m.left_at is null)
);
revoke all on table public.sketchfy_game_sessions from public, anon;
grant select on table public.sketchfy_game_sessions to authenticated;

drop policy if exists sketchfy_messages_select on public.sketchfy_messages;
create policy sketchfy_messages_select on public.sketchfy_messages for select to authenticated using (
  exists (select 1 from public.sketchfy_room_members m where m.room_id = sketchfy_messages.room_id and m.user_id = (select auth.uid()) and m.left_at is null)
  and game_session_id is not distinct from (select r.current_game_session_id from public.sketchfy_rooms r where r.id = sketchfy_messages.room_id)
);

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
  v_session_id uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> v_user then raise exception 'HOST_ONLY'; end if;
  if v_room.status <> 'waiting' then raise exception 'INVALID_STATUS'; end if;
  select count(*) into v_player_count from public.sketchfy_room_members where room_id = p_room_id and left_at is null;
  if v_player_count < 2 then raise exception 'NEED_2_PLAYERS'; end if;
  if exists (select 1 from public.sketchfy_room_members m where m.room_id = p_room_id and m.left_at is null and m.user_id <> v_room.host_id and not m.is_ready) then raise exception 'PLAYERS_NOT_READY'; end if;

  -- Game chat is deliberately ephemeral.  A new match never inherits a prior transcript.
  delete from public.sketchfy_messages where room_id = p_room_id;
  insert into public.sketchfy_game_sessions (room_id) values (p_room_id) returning id into v_session_id;
  update public.sketchfy_room_members set score = 0, last_guess_at = null where room_id = p_room_id and left_at is null;
  update public.sketchfy_rooms set status = 'playing', started_at = now(), finished_at = null, current_game_session_id = v_session_id, updated_at = now() where id = p_room_id;
  return public.sketchfy_start_next_round(p_room_id);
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
  v_is_match boolean := false;
begin
  if v_user is null then is_correct := false; score_delta := 0; message := 'AUTH_REQUIRED'; return next; return; end if;
  if p_guess is null or length(trim(p_guess)) = 0 or length(p_guess) > 100 then is_correct := false; score_delta := 0; message := 'INVALID_GUESS'; return next; return; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id;
  if not found or v_room.status <> 'playing' or v_room.current_game_session_id is null then is_correct := false; score_delta := 0; message := 'GAME_NOT_PLAYING'; return next; return; end if;
  select * into v_round from public.sketchfy_rounds where id = p_round_id and room_id = p_room_id for update;
  if not found or v_round.status <> 'drawing' or v_room.current_round_id <> p_round_id then is_correct := false; score_delta := 0; message := 'ROUND_NOT_ACTIVE'; return next; return; end if;
  if v_round.drawer_id = v_user then is_correct := false; score_delta := 0; message := 'DRAWER_CANNOT_GUESS'; return next; return; end if;
  if exists (select 1 from public.sketchfy_messages where room_id = p_room_id and round_id = p_round_id and type = 'correct' and is_correct) then is_correct := false; score_delta := 0; message := 'ROUND_RESOLVED'; return next; return; end if;
  select * into v_word from public.sketchfy_words where id = v_round.word_id;
  if not found then is_correct := false; score_delta := 0; message := 'WORD_MISSING'; return next; return; end if;
  v_norm_guess := public.sketchfy_norm_multilingual_guess(p_guess);
  v_is_match := v_norm_guess <> '' and (
    v_norm_guess = public.sketchfy_norm_multilingual_guess(v_word.word_ko)
    or v_norm_guess = public.sketchfy_norm_multilingual_guess(v_word.word_en)
    or exists (select 1 from public.sketchfy_word_translations tr where tr.word_id = v_word.id and tr.review_status = 'approved' and (v_norm_guess = public.sketchfy_norm_multilingual_guess(tr.translation_text) or (nullif(btrim(tr.reading), '') is not null and v_norm_guess = public.sketchfy_norm_multilingual_guess(tr.reading))))
  );
  if not v_is_match then
    insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct) values (p_room_id, p_round_id, v_user, 'guess', left(trim(p_guess), 100), false);
    is_correct := false; score_delta := 0; message := 'WRONG'; return next; return;
  end if;
  select count(*) into v_total_players from public.sketchfy_room_members where room_id = p_room_id and left_at is null;
  v_elapsed := greatest(0, extract(epoch from (v_round.ends_at - now()))::int);
  score_delta := 100 + least(100, (v_elapsed::numeric / nullif(v_room.round_seconds, 0)) * 100)::int + greatest(0, v_total_players - 2) * 10;
  update public.sketchfy_room_members set score = score + score_delta, last_seen_at = now() where room_id = p_room_id and user_id = v_user;
  update public.sketchfy_room_members set score = score + 20 where room_id = p_room_id and user_id = v_round.drawer_id;
  insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct, score_delta) values (p_room_id, p_round_id, v_user, 'correct', left(trim(p_guess), 100), true, score_delta);
  update public.sketchfy_rounds set status = 'finished', ended_at = now(), updated_at = now() where id = p_round_id and status = 'drawing';
  is_correct := true; message := 'CORRECT'; return next;
end;
$$;

revoke all on function public.sketchfy_start_game(uuid) from public, anon;
grant execute on function public.sketchfy_start_game(uuid) to authenticated;
revoke all on function public.sketchfy_submit_guess(uuid, uuid, text, text, integer) from public, anon;
grant execute on function public.sketchfy_submit_guess(uuid, uuid, text, text, integer) to authenticated;

commit;
