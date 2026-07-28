begin;

-- A bot is an explicitly labelled, server-provisioned Auth user.  It is never
-- represented as a fabricated browser player or a client-only score.
create table if not exists public.sketchfy_bot_identities (
  bot_key text primary key check (bot_key ~ '^[a-z0-9_-]{2,32}$'),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 20),
  avatar_seed text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.sketchfy_room_members
  add column if not exists is_bot boolean not null default false,
  add column if not exists bot_key text null;

alter table public.sketchfy_room_members
  drop constraint if exists sketchfy_room_members_bot_identity_check;

alter table public.sketchfy_room_members
  add constraint sketchfy_room_members_bot_identity_check
  check (
    (is_bot and bot_key is not null)
    or (not is_bot and bot_key is null)
  );

create index if not exists idx_sketchfy_room_members_active_bots
  on public.sketchfy_room_members (room_id, bot_key)
  where left_at is null and is_bot;

alter table public.sketchfy_bot_identities enable row level security;
revoke all on table public.sketchfy_bot_identities from anon, authenticated;

create or replace function public.sketchfy_add_bot(
  p_room_id uuid,
  p_bot_key text default 'atlas'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_bot public.sketchfy_bot_identities;
  v_player_count integer;
  v_next_seat integer;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select * into v_room
  from public.sketchfy_rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.host_id <> v_user then
    raise exception 'HOST_ONLY';
  end if;
  if v_room.status <> 'waiting' then
    raise exception 'ROOM_NOT_WAITING';
  end if;

  select * into v_bot
  from public.sketchfy_bot_identities
  where bot_key = lower(btrim(coalesce(p_bot_key, 'atlas')))
    and enabled
  for share;

  if not found then
    raise exception 'BOT_UNAVAILABLE';
  end if;

  select count(*) into v_player_count
  from public.sketchfy_room_members
  where room_id = p_room_id and left_at is null;

  if v_player_count >= v_room.max_players then
    raise exception 'ROOM_FULL';
  end if;

  if exists (
    select 1 from public.sketchfy_room_members
    where room_id = p_room_id and user_id = v_bot.user_id and left_at is null
  ) then
    return v_bot.user_id;
  end if;

  if exists (
    select 1 from public.sketchfy_room_members
    where room_id = p_room_id and user_id = v_bot.user_id
  ) then
    update public.sketchfy_room_members
    set left_at = null,
        score = 0,
        is_ready = true,
        is_bot = true,
        bot_key = v_bot.bot_key,
        joined_at = now(),
        last_seen_at = now(),
        last_guess_at = null
    where room_id = p_room_id and user_id = v_bot.user_id;
  else
    select coalesce(max(seat_order), 0) + 1 into v_next_seat
    from public.sketchfy_room_members
    where room_id = p_room_id;

    insert into public.sketchfy_room_members (
      room_id, user_id, seat_order, score, is_ready, is_bot, bot_key
    ) values (
      p_room_id, v_bot.user_id, v_next_seat, 0, true, true, v_bot.bot_key
    );
  end if;

  insert into public.sketchfy_messages (room_id, user_id, type, content, is_correct)
  values (p_room_id, v_bot.user_id, 'join', 'BOT_JOINED', false);

  return v_bot.user_id;
end;
$$;

create or replace function public.sketchfy_remove_bot(
  p_room_id uuid,
  p_bot_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select * into v_room
  from public.sketchfy_rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.host_id <> v_user then
    raise exception 'HOST_ONLY';
  end if;
  if v_room.status <> 'waiting' then
    raise exception 'ROOM_NOT_WAITING';
  end if;

  update public.sketchfy_room_members
  set left_at = now(), is_ready = false, last_seen_at = now()
  where room_id = p_room_id
    and user_id = p_bot_user_id
    and is_bot
    and left_at is null;

  if not found then
    raise exception 'BOT_NOT_IN_ROOM';
  end if;

  insert into public.sketchfy_messages (room_id, user_id, type, content, is_correct)
  values (p_room_id, p_bot_user_id, 'leave', 'BOT_LEFT', false);
end;
$$;

-- Bots stay in the guessing role.  This preserves a real human drawing input
-- and prevents a fabricated canvas stream from being presented as a player.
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
  v_human_members uuid[];
  v_human_count integer;
  v_player_count integer;
  v_index integer := 0;
  v_i integer;
  v_next_drawer uuid;
  v_word_id bigint;
  v_round_no integer;
  v_round_id uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;

  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> v_user then raise exception 'HOST_ONLY'; end if;
  if v_room.status <> 'playing' then raise exception 'INVALID_STATUS'; end if;

  if v_room.current_round_id is not null then
    select status into v_current_status from public.sketchfy_rounds
    where id = v_room.current_round_id and room_id = p_room_id;
    if v_current_status = 'drawing' then raise exception 'ROUND_STILL_ACTIVE'; end if;
  end if;

  if v_room.current_round >= v_room.rounds_total then
    perform public.sketchfy_finish_game(p_room_id);
    return v_room.current_round_id;
  end if;

  select count(*) into v_player_count from public.sketchfy_room_members
  where room_id = p_room_id and left_at is null;
  if v_player_count < 2 then raise exception 'NEED_2_PLAYERS'; end if;

  select array_agg(user_id order by seat_order) into v_human_members
  from public.sketchfy_room_members
  where room_id = p_room_id and left_at is null and not is_bot;
  v_human_count := cardinality(v_human_members);
  if v_human_count is null or v_human_count < 1 then raise exception 'HUMAN_DRAWER_REQUIRED'; end if;

  if v_room.current_drawer_id is not null then
    for v_i in 1..v_human_count loop
      if v_human_members[v_i] = v_room.current_drawer_id then
        v_index := v_i;
        exit;
      end if;
    end loop;
  end if;
  v_next_drawer := v_human_members[(v_index % v_human_count) + 1];

  select w.id into v_word_id
  from public.sketchfy_words w
  where w.enabled
    and lower(btrim(coalesce(w.part_of_speech, 'noun'))) = 'noun'
    and (v_room.game_mode = 'classic' or coalesce(w.learning_enabled, false))
    and (v_room.learning_level is null or w.learning_level is null or w.learning_level = v_room.learning_level)
    and not exists (
      select 1 from public.sketchfy_rounds previous
      where previous.room_id = p_room_id and previous.word_id = w.id
    )
  order by random() limit 1;
  if v_word_id is null then raise exception 'NO_WORD'; end if;

  v_round_no := v_room.current_round + 1;
  insert into public.sketchfy_rounds (room_id, round_no, drawer_id, word_id, status, started_at, ends_at)
  values (p_room_id, v_round_no, v_next_drawer, v_word_id, 'drawing', now(), now() + make_interval(secs => v_room.round_seconds))
  returning id into v_round_id;

  update public.sketchfy_room_members set is_ready = case when is_bot then true else false end
  where room_id = p_room_id and left_at is null;
  update public.sketchfy_rooms
  set current_round = v_round_no, current_drawer_id = v_next_drawer, current_round_id = v_round_id, updated_at = now()
  where id = p_room_id;
  insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
  values (p_room_id, v_round_id, v_next_drawer, 'system', 'ROUND_STARTED', false);
  return v_round_id;
end;
$$;

create or replace function public.sketchfy_request_bot_guess(
  p_room_id uuid,
  p_round_id uuid
)
returns table (did_guess boolean, bot_user_id uuid, score_delta integer)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_bot public.sketchfy_room_members;
  v_word public.sketchfy_words;
  v_remaining integer;
begin
  did_guess := false;
  bot_user_id := null;
  score_delta := 0;
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;

  select * into v_room from public.sketchfy_rooms where id = p_room_id for update;
  if not found or v_room.status <> 'playing' then raise exception 'GAME_NOT_PLAYING'; end if;
  if v_room.host_id <> v_user then raise exception 'HOST_ONLY'; end if;
  select * into v_round from public.sketchfy_rounds
  where id = p_round_id and room_id = p_room_id and id = v_room.current_round_id;
  if not found or v_round.status <> 'drawing' then raise exception 'ROUND_NOT_ACTIVE'; end if;
  if now() < v_round.started_at + interval '5 seconds' then raise exception 'BOT_THINKING'; end if;

  select bot_member.* into v_bot from public.sketchfy_room_members bot_member
  where bot_member.room_id = p_room_id and bot_member.left_at is null and bot_member.is_bot and bot_member.user_id <> v_round.drawer_id
    and not exists (
      select 1 from public.sketchfy_messages m
      where m.room_id = p_room_id and m.round_id = p_round_id and m.user_id = bot_member.user_id
        and m.type = 'correct' and m.is_correct
    )
  order by bot_member.seat_order limit 1 for update;
  if not found then return next; return; end if;

  select * into v_word from public.sketchfy_words where id = v_round.word_id and enabled;
  if not found then raise exception 'WORD_MISSING'; end if;
  v_remaining := greatest(0, extract(epoch from (v_round.ends_at - now()))::integer);
  score_delta := 25 + least(25, v_remaining / 4);

  update public.sketchfy_room_members
  set score = score + score_delta, last_guess_at = now(), last_seen_at = now()
  where room_id = p_room_id and user_id = v_bot.user_id and left_at is null;
  insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
  values (p_room_id, p_round_id, v_bot.user_id, 'correct', 'BOT_CORRECT', true);

  if not exists (
    select 1 from public.sketchfy_room_members m
    where m.room_id = p_room_id and m.left_at is null and m.user_id <> v_round.drawer_id
      and not exists (
        select 1 from public.sketchfy_messages correct_message
        where correct_message.room_id = p_room_id and correct_message.round_id = p_round_id
          and correct_message.user_id = m.user_id and correct_message.type = 'correct' and correct_message.is_correct
      )
  ) then
    update public.sketchfy_rounds set status = 'finished', ended_at = coalesce(ended_at, now()), updated_at = now()
    where id = p_round_id and status = 'drawing';
  end if;

  did_guess := true;
  bot_user_id := v_bot.user_id;
  return next;
end;
$$;

revoke execute on function public.sketchfy_add_bot(uuid, text) from public, anon;
grant execute on function public.sketchfy_add_bot(uuid, text) to authenticated;
revoke execute on function public.sketchfy_remove_bot(uuid, uuid) from public, anon;
grant execute on function public.sketchfy_remove_bot(uuid, uuid) to authenticated;
revoke execute on function public.sketchfy_request_bot_guess(uuid, uuid) from public, anon;
grant execute on function public.sketchfy_request_bot_guess(uuid, uuid) to authenticated;

commit;
