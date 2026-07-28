-- Sketchfy Atlas product recovery: stabilize the existing game contract without
-- changing historical migrations or broad function security modes.

create schema if not exists sketchfy_private;
revoke all on schema sketchfy_private from public, anon, authenticated;
grant usage on schema sketchfy_private to authenticated;

create or replace function sketchfy_private.is_room_member(
  p_room_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = p_room_id
      and m.user_id = p_user_id
      and m.left_at is null
  );
$$;

create or replace function sketchfy_private.is_room_host(
  p_room_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1
    from public.sketchfy_rooms r
    where r.id = p_room_id
      and r.host_id = p_user_id
  );
$$;

revoke all on function sketchfy_private.is_room_member(uuid, uuid) from public, anon;
revoke all on function sketchfy_private.is_room_host(uuid, uuid) from public, anon;
grant execute on function sketchfy_private.is_room_member(uuid, uuid) to authenticated;
grant execute on function sketchfy_private.is_room_host(uuid, uuid) to authenticated;

alter policy sketchfy_room_members_select
on public.sketchfy_room_members
using (sketchfy_private.is_room_member(room_id, (select auth.uid())));

alter policy sketchfy_rooms_select
on public.sketchfy_rooms
using (
  visibility = 'public'
  or sketchfy_private.is_room_host(id, (select auth.uid()))
  or sketchfy_private.is_room_member(id, (select auth.uid()))
);

alter policy sketchfy_game_results_select
on public.sketchfy_game_results
using (
  exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = sketchfy_game_results.room_id
      and m.user_id = (select auth.uid())
  )
);

revoke execute on function public.sketchfy_is_room_member(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.sketchfy_is_room_host(uuid, uuid) from public, anon, authenticated;

create or replace function public.sketchfy_has_active_room(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select p_user = auth.uid()
    and exists (
      select 1
      from public.sketchfy_room_members m
      join public.sketchfy_rooms r on r.id = m.room_id
      where m.user_id = p_user
        and m.left_at is null
        and r.status in ('waiting', 'playing')
        and not coalesce(r.is_test, false)
    );
$$;

revoke execute on function public.sketchfy_has_active_room(uuid) from public, anon, authenticated;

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
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if not exists (select 1 from public.sketchfy_profiles p where p.id = v_user) then
    raise exception 'PROFILE_REQUIRED';
  end if;

  if char_length(v_name) not between 2 and 60 then
    raise exception 'INVALID_ROOM_NAME';
  end if;
  if p_visibility not in ('public', 'private') then
    raise exception 'INVALID_VISIBILITY';
  end if;
  if p_game_mode not in ('classic', 'korean_learning', 'korean_challenge') then
    raise exception 'INVALID_GAME_MODE';
  end if;
  if p_max_players not between 2 and 8 then
    raise exception 'INVALID_MAX_PLAYERS';
  end if;
  if p_rounds_total not between 1 and 20 then
    raise exception 'INVALID_ROUNDS';
  end if;
  if p_round_seconds not between 30 and 600 then
    raise exception 'INVALID_ROUND_SECONDS';
  end if;
  if v_language not in ('ko', 'en', 'global') then
    raise exception 'INVALID_LANGUAGE';
  end if;
  if v_region not in ('asia', 'america', 'europe', 'global') then
    raise exception 'INVALID_REGION';
  end if;
  if p_learning_level is not null
     and p_learning_level not in ('beginner', 'elementary', 'intermediate', 'advanced') then
    raise exception 'INVALID_LEARNING_LEVEL';
  end if;
  if v_hint_mode not in ('progressive', 'immediate', 'minimal') then
    raise exception 'INVALID_HINT_MODE';
  end if;
  if p_visibility = 'private'
     and (p_password is null or char_length(p_password) < 4) then
    raise exception 'INVALID_PASSWORD';
  end if;

  if exists (
    select 1
    from public.sketchfy_room_members m
    join public.sketchfy_rooms r on r.id = m.room_id
    where m.user_id = v_user
      and m.left_at is null
      and r.status in ('waiting', 'playing')
      and not coalesce(r.is_test, false)
  ) then
    raise exception 'ACTIVE_ROOM_EXISTS';
  end if;

  if p_visibility = 'private' then
    v_password_hash := crypt(p_password, gen_salt('bf'));
  end if;

  insert into public.sketchfy_rooms (
    code,
    name,
    host_id,
    visibility,
    password_hash,
    max_players,
    rounds_total,
    round_seconds,
    category,
    language,
    region,
    quick_match,
    game_mode,
    learning_level,
    allow_translation_answer,
    hint_mode
  )
  values (
    public.sketchfy_generate_room_code(),
    v_name,
    v_user,
    p_visibility,
    v_password_hash,
    p_max_players,
    p_rounds_total,
    p_round_seconds,
    coalesce(nullif(btrim(p_category), ''), 'daily'),
    v_language,
    v_region,
    coalesce(p_quick_match, true),
    p_game_mode,
    p_learning_level,
    coalesce(p_allow_translation_answer, true),
    v_hint_mode
  )
  returning id into v_room_id;

  insert into public.sketchfy_room_members (
    room_id,
    user_id,
    seat_order,
    score,
    is_ready
  )
  values (v_room_id, v_user, 1, 0, false);

  return v_room_id;
end;
$$;

revoke execute on function public.sketchfy_create_room(
  text, text, text, integer, integer, integer, text, text, text, boolean, text, text, boolean, text
) from public, anon;
grant execute on function public.sketchfy_create_room(
  text, text, text, integer, integer, integer, text, text, text, boolean, text, text, boolean, text
) to authenticated;
revoke execute on function public.sketchfy_create_room(
  text, text, text, integer, integer, integer, text
) from public, anon, authenticated;
revoke execute on function public.sketchfy_create_room(
  text, text, text, integer, integer, integer, text, text, text, boolean
) from public, anon, authenticated;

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
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not exists (select 1 from public.sketchfy_profiles p where p.id = v_user) then
    raise exception 'PROFILE_REQUIRED';
  end if;

  select *
  into v_room
  from public.sketchfy_rooms
  where code = upper(btrim(p_code))
  for update;

  if not found or coalesce(v_room.is_test, false) then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.status <> 'waiting' then
    raise exception 'ROOM_NOT_WAITING';
  end if;

  if v_room.visibility = 'private'
     and (
       p_password is null
       or v_room.password_hash is null
       or crypt(p_password, v_room.password_hash) <> v_room.password_hash
     ) then
    raise exception 'INVALID_PASSWORD';
  end if;

  if exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = v_room.id
      and m.user_id = v_user
      and m.left_at is null
  ) then
    update public.sketchfy_room_members
    set last_seen_at = now()
    where room_id = v_room.id
      and user_id = v_user
      and left_at is null;
    return v_room.id;
  end if;

  if exists (
    select 1
    from public.sketchfy_room_members m
    join public.sketchfy_rooms r on r.id = m.room_id
    where m.user_id = v_user
      and m.left_at is null
      and r.id <> v_room.id
      and r.status in ('waiting', 'playing')
      and not coalesce(r.is_test, false)
  ) then
    raise exception 'ACTIVE_ROOM_EXISTS';
  end if;

  select count(*)
  into v_player_count
  from public.sketchfy_room_members
  where room_id = v_room.id
    and left_at is null;

  if v_player_count >= v_room.max_players then
    raise exception 'ROOM_FULL';
  end if;

  if exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = v_room.id
      and m.user_id = v_user
  ) then
    update public.sketchfy_room_members
    set left_at = null,
        score = 0,
        is_ready = false,
        joined_at = now(),
        last_seen_at = now(),
        last_guess_at = null
    where room_id = v_room.id
      and user_id = v_user;
  else
    select coalesce(max(seat_order), 0) + 1
    into v_next_seat
    from public.sketchfy_room_members
    where room_id = v_room.id;

    insert into public.sketchfy_room_members (
      room_id,
      user_id,
      seat_order,
      score,
      is_ready
    )
    values (v_room.id, v_user, v_next_seat, 0, false);
  end if;

  insert into public.sketchfy_messages (
    room_id,
    user_id,
    type,
    content,
    is_correct
  )
  values (v_room.id, v_user, 'join', 'PLAYER_JOINED', false);

  return v_room.id;
end;
$$;

revoke execute on function public.sketchfy_join_room(text, text, text) from public, anon;
grant execute on function public.sketchfy_join_room(text, text, text) to authenticated;
revoke execute on function public.sketchfy_join_room(text, text) from public, anon, authenticated;

create or replace function public.sketchfy_leave_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_next_host uuid;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select *
  into v_room
  from public.sketchfy_rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  update public.sketchfy_room_members
  set left_at = now(),
      is_ready = false,
      last_seen_at = now()
  where room_id = p_room_id
    and user_id = v_user
    and left_at is null;

  if not found then
    raise exception 'NOT_MEMBER';
  end if;

  if v_room.host_id = v_user and v_room.status in ('waiting', 'playing') then
    select m.user_id
    into v_next_host
    from public.sketchfy_room_members m
    where m.room_id = p_room_id
      and m.left_at is null
    order by m.seat_order
    limit 1;

    if v_next_host is not null then
      update public.sketchfy_rooms
      set host_id = v_next_host,
          updated_at = now()
      where id = p_room_id;
    else
      update public.sketchfy_rooms
      set status = 'closed',
          finished_at = coalesce(finished_at, now()),
          updated_at = now()
      where id = p_room_id;
    end if;
  end if;

  insert into public.sketchfy_messages (
    room_id,
    user_id,
    type,
    content,
    is_correct
  )
  values (p_room_id, v_user, 'leave', 'PLAYER_LEFT', false);
end;
$$;

revoke execute on function public.sketchfy_leave_room(uuid) from public, anon;
grant execute on function public.sketchfy_leave_room(uuid) to authenticated;

create or replace function public.sketchfy_set_ready(
  p_room_id uuid,
  p_ready boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_status text;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select status
  into v_status
  from public.sketchfy_rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_status <> 'waiting' then
    raise exception 'ROOM_NOT_WAITING';
  end if;

  update public.sketchfy_room_members
  set is_ready = coalesce(p_ready, false),
      last_seen_at = now()
  where room_id = p_room_id
    and user_id = v_user
    and left_at is null;

  if not found then
    raise exception 'NOT_MEMBER';
  end if;
end;
$$;

revoke execute on function public.sketchfy_set_ready(uuid, boolean) from public, anon;
grant execute on function public.sketchfy_set_ready(uuid, boolean) to authenticated;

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
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select *
  into v_room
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
    raise exception 'INVALID_STATUS';
  end if;

  select count(*)
  into v_player_count
  from public.sketchfy_room_members
  where room_id = p_room_id
    and left_at is null;

  if v_player_count < 2 then
    raise exception 'NEED_2_PLAYERS';
  end if;

  if exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = p_room_id
      and m.left_at is null
      and m.user_id <> v_room.host_id
      and not m.is_ready
  ) then
    raise exception 'PLAYERS_NOT_READY';
  end if;

  update public.sketchfy_room_members
  set score = 0,
      last_guess_at = null
  where room_id = p_room_id
    and left_at is null;

  update public.sketchfy_rooms
  set status = 'playing',
      started_at = now(),
      finished_at = null,
      updated_at = now()
  where id = p_room_id;

  return public.sketchfy_start_next_round(p_room_id);
end;
$$;

revoke execute on function public.sketchfy_start_game(uuid) from public, anon;
grant execute on function public.sketchfy_start_game(uuid) to authenticated;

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
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select *
  into v_room
  from public.sketchfy_rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.host_id <> v_user then
    raise exception 'HOST_ONLY';
  end if;
  if v_room.status <> 'playing' then
    raise exception 'INVALID_STATUS';
  end if;

  if v_room.current_round_id is not null then
    select status
    into v_current_status
    from public.sketchfy_rounds
    where id = v_room.current_round_id
      and room_id = p_room_id;

    if v_current_status = 'drawing' then
      raise exception 'ROUND_STILL_ACTIVE';
    end if;
  end if;

  if v_room.current_round >= v_room.rounds_total then
    perform public.sketchfy_finish_game(p_room_id);
    return v_room.current_round_id;
  end if;

  select array_agg(user_id order by seat_order)
  into v_members
  from public.sketchfy_room_members
  where room_id = p_room_id
    and left_at is null;

  v_count := cardinality(v_members);
  if v_count is null or v_count < 2 then
    raise exception 'NEED_2_PLAYERS';
  end if;

  if v_room.current_drawer_id is not null then
    for v_i in 1..v_count loop
      if v_members[v_i] = v_room.current_drawer_id then
        v_index := v_i;
        exit;
      end if;
    end loop;
  end if;

  v_next_drawer := v_members[(v_index % v_count) + 1];

  select w.id
  into v_word_id
  from public.sketchfy_words w
  where w.enabled
    and (v_room.game_mode = 'classic' or coalesce(w.learning_enabled, false))
    and (
      v_room.learning_level is null
      or w.learning_level is null
      or w.learning_level = v_room.learning_level
    )
    and not exists (
      select 1
      from public.sketchfy_rounds previous
      where previous.room_id = p_room_id
        and previous.word_id = w.id
    )
  order by random()
  limit 1;

  if v_word_id is null then
    raise exception 'NO_WORD';
  end if;

  v_round_no := v_room.current_round + 1;

  insert into public.sketchfy_rounds (
    room_id,
    round_no,
    drawer_id,
    word_id,
    status,
    started_at,
    ends_at
  )
  values (
    p_room_id,
    v_round_no,
    v_next_drawer,
    v_word_id,
    'drawing',
    now(),
    now() + make_interval(secs => v_room.round_seconds)
  )
  returning id into v_round_id;

  update public.sketchfy_room_members
  set is_ready = false
  where room_id = p_room_id
    and left_at is null;

  update public.sketchfy_rooms
  set current_round = v_round_no,
      current_drawer_id = v_next_drawer,
      current_round_id = v_round_id,
      updated_at = now()
  where id = p_room_id;

  insert into public.sketchfy_messages (
    room_id,
    round_id,
    user_id,
    type,
    content,
    is_correct
  )
  values (p_room_id, v_round_id, v_next_drawer, 'system', 'ROUND_STARTED', false);

  return v_round_id;
end;
$$;

revoke execute on function public.sketchfy_start_next_round(uuid) from public, anon;
grant execute on function public.sketchfy_start_next_round(uuid) to authenticated;

create or replace function public.sketchfy_get_current_word(
  p_room_id uuid,
  p_language text default 'global'
)
returns table (
  word text,
  word_ko text,
  word_en text,
  hidden_length integer,
  display_length integer,
  hint text,
  category text,
  remaining integer,
  total integer,
  learning_level text,
  allow_translation_answer boolean,
  game_mode text
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_language text := lower(coalesce(p_language, 'global'));
  v_display_word text;
  v_is_drawer boolean;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = p_room_id
      and m.user_id = v_user
      and m.left_at is null
  ) then
    raise exception 'NOT_MEMBER';
  end if;

  select *
  into v_room
  from public.sketchfy_rooms
  where id = p_room_id;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.status <> 'playing' or v_room.current_round_id is null then
    return;
  end if;

  select *
  into v_round
  from public.sketchfy_rounds
  where id = v_room.current_round_id
    and room_id = p_room_id;

  if not found or v_round.status <> 'drawing' then
    return;
  end if;

  select *
  into v_word
  from public.sketchfy_words
  where id = v_round.word_id
    and enabled;

  if not found then
    return;
  end if;

  v_is_drawer := v_round.drawer_id = v_user;
  v_display_word := case
    when v_language = 'en' then coalesce(v_word.word_en, v_word.word)
    when v_language = 'ko' then coalesce(v_word.word_ko, v_word.word)
    else coalesce(v_word.word_ko, v_word.word_en, v_word.word)
  end;

  word := case when v_is_drawer then v_display_word else null end;
  word_ko := case when v_is_drawer then coalesce(v_word.word_ko, v_word.word) else null end;
  word_en := case when v_is_drawer then coalesce(v_word.word_en, v_word.word) else null end;
  hidden_length := char_length(regexp_replace(coalesce(v_display_word, ''), '\s', '', 'g'));
  display_length := char_length(coalesce(v_display_word, ''));
  hint := case
    when v_room.game_mode in ('korean_learning', 'korean_challenge')
      then coalesce(v_word.hint, v_word.definition_ko, v_word.definition_en)
    else null
  end;
  category := coalesce(v_word.category, v_room.category);
  remaining := greatest(0, extract(epoch from (v_round.ends_at - now()))::integer);
  total := coalesce(v_room.round_seconds, 0);
  learning_level := v_word.learning_level;
  allow_translation_answer := coalesce(v_room.allow_translation_answer, true);
  game_mode := v_room.game_mode;
  return next;
end;
$$;

revoke execute on function public.sketchfy_get_current_word(uuid, text) from public, anon;
grant execute on function public.sketchfy_get_current_word(uuid, text) to authenticated;

create or replace function public.sketchfy_submit_guess(
  p_room_id uuid,
  p_round_id uuid,
  p_guess text,
  p_language text default 'global',
  p_hint_stage integer default null
)
returns table (
  is_correct boolean,
  score_delta integer,
  message text
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_guess text := btrim(coalesce(p_guess, ''));
  v_norm_guess text;
  v_norm_ko text;
  v_norm_en text;
  v_match boolean := false;
  v_remaining integer;
begin
  is_correct := false;
  score_delta := 0;

  if v_user is null then
    message := 'AUTH_REQUIRED';
    return next;
    return;
  end if;
  if v_guess = '' then
    message := 'EMPTY_GUESS';
    return next;
    return;
  end if;
  if char_length(v_guess) > 100 then
    message := 'GUESS_TOO_LONG';
    return next;
    return;
  end if;

  perform 1
  from public.sketchfy_room_members m
  where m.room_id = p_room_id
    and m.user_id = v_user
    and m.left_at is null
  for update;

  if not found then
    message := 'NOT_MEMBER';
    return next;
    return;
  end if;

  select *
  into v_room
  from public.sketchfy_rooms
  where id = p_room_id;

  if not found or v_room.status <> 'playing' then
    message := 'GAME_NOT_PLAYING';
    return next;
    return;
  end if;

  select *
  into v_round
  from public.sketchfy_rounds
  where id = p_round_id
    and room_id = p_room_id
    and id = v_room.current_round_id;

  if not found or v_round.status <> 'drawing' then
    message := 'ROUND_NOT_ACTIVE';
    return next;
    return;
  end if;

  if now() >= v_round.ends_at then
    update public.sketchfy_rounds
    set status = 'finished',
        ended_at = coalesce(ended_at, now()),
        updated_at = now()
    where id = v_round.id
      and status = 'drawing';
    message := 'ROUND_EXPIRED';
    return next;
    return;
  end if;

  if v_round.drawer_id = v_user then
    message := 'DRAWER_CANNOT_GUESS';
    return next;
    return;
  end if;

  if exists (
    select 1
    from public.sketchfy_messages existing
    where existing.room_id = p_room_id
      and existing.round_id = p_round_id
      and existing.user_id = v_user
      and existing.type = 'correct'
      and existing.is_correct
  ) then
    message := 'ALREADY_CORRECT';
    return next;
    return;
  end if;

  select *
  into v_word
  from public.sketchfy_words
  where id = v_round.word_id
    and enabled;

  if not found then
    message := 'WORD_MISSING';
    return next;
    return;
  end if;

  v_norm_guess := public.sketchfy_norm_guess(v_guess);
  v_norm_ko := public.sketchfy_norm_text(coalesce(v_word.word_ko, v_word.word));
  v_norm_en := public.sketchfy_norm_text(coalesce(v_word.word_en, v_word.word));

  if v_room.game_mode = 'korean_challenge' then
    v_match := v_norm_guess = v_norm_ko;
  elsif v_room.game_mode = 'korean_learning' then
    v_match := v_norm_guess = v_norm_ko
      or (
        coalesce(v_room.allow_translation_answer, true)
        and v_norm_en <> ''
        and v_norm_guess = v_norm_en
      );
  elsif lower(coalesce(p_language, 'global')) = 'en' then
    v_match := v_norm_guess = v_norm_en;
  elsif lower(coalesce(p_language, 'global')) = 'ko' then
    v_match := v_norm_guess = v_norm_ko;
  else
    v_match := v_norm_guess = v_norm_ko or v_norm_guess = v_norm_en;
  end if;

  if not v_match then
    insert into public.sketchfy_messages (
      room_id,
      round_id,
      user_id,
      type,
      content,
      is_correct
    )
    values (p_room_id, p_round_id, v_user, 'guess', v_guess, false);

    update public.sketchfy_room_members
    set last_guess_at = now(),
        last_seen_at = now()
    where room_id = p_room_id
      and user_id = v_user;

    if v_room.game_mode in ('korean_learning', 'korean_challenge') then
      perform public.sketchfy_record_learning_result(
        p_room_id,
        p_round_id,
        v_round.word_id,
        false,
        lower(coalesce(p_language, 'global')),
        0,
        coalesce(p_hint_stage, 0),
        'guessed_wrong',
        '{}'::jsonb
      );
    end if;

    message := 'WRONG';
    return next;
    return;
  end if;

  v_remaining := greatest(0, extract(epoch from (v_round.ends_at - now()))::integer);
  is_correct := true;
  score_delta := 100 + least(100, v_remaining);
  message := 'CORRECT';

  update public.sketchfy_room_members
  set score = score + score_delta,
      last_guess_at = now(),
      last_seen_at = now()
  where room_id = p_room_id
    and user_id = v_user
    and left_at is null;

  insert into public.sketchfy_messages (
    room_id,
    round_id,
    user_id,
    type,
    content,
    is_correct
  )
  values (p_room_id, p_round_id, v_user, 'correct', 'CORRECT', true);

  if v_room.game_mode in ('korean_learning', 'korean_challenge') then
    perform public.sketchfy_record_learning_result(
      p_room_id,
      p_round_id,
      v_round.word_id,
      true,
      lower(coalesce(p_language, 'global')),
      0,
      coalesce(p_hint_stage, 0),
      'guessed_correct',
      '{}'::jsonb
    );
  end if;

  if not exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = p_room_id
      and m.left_at is null
      and m.user_id <> v_round.drawer_id
      and not exists (
        select 1
        from public.sketchfy_messages correct_message
        where correct_message.room_id = p_room_id
          and correct_message.round_id = p_round_id
          and correct_message.user_id = m.user_id
          and correct_message.type = 'correct'
          and correct_message.is_correct
      )
  ) then
    update public.sketchfy_rounds
    set status = 'finished',
        ended_at = coalesce(ended_at, now()),
        updated_at = now()
    where id = p_round_id
      and status = 'drawing';
  end if;

  return next;
end;
$$;

revoke execute on function public.sketchfy_submit_guess(uuid, uuid, text, text, integer) from public, anon;
grant execute on function public.sketchfy_submit_guess(uuid, uuid, text, text, integer) to authenticated;

create or replace function public.sketchfy_finish_round(p_room_id uuid)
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

  select *
  into v_room
  from public.sketchfy_rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.host_id <> v_user then
    raise exception 'HOST_ONLY';
  end if;
  if v_room.status <> 'playing' or v_room.current_round_id is null then
    raise exception 'INVALID_STATUS';
  end if;

  update public.sketchfy_rounds
  set status = 'finished',
      ended_at = coalesce(ended_at, now()),
      updated_at = now()
  where id = v_room.current_round_id
    and room_id = p_room_id
    and status = 'drawing';
end;
$$;

revoke execute on function public.sketchfy_finish_round(uuid) from public, anon;
grant execute on function public.sketchfy_finish_round(uuid) to authenticated;

create or replace function public.sketchfy_finish_game(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_winner uuid;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select *
  into v_room
  from public.sketchfy_rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.host_id <> v_user then
    raise exception 'HOST_ONLY';
  end if;

  if v_room.status = 'finished'
     and exists (select 1 from public.sketchfy_game_results g where g.room_id = p_room_id) then
    return p_room_id;
  end if;

  if v_room.status <> 'playing' then
    raise exception 'INVALID_STATUS';
  end if;
  if v_room.current_round < v_room.rounds_total then
    raise exception 'ROUNDS_REMAINING';
  end if;
  if exists (
    select 1
    from public.sketchfy_rounds r
    where r.id = v_room.current_round_id
      and r.status = 'drawing'
  ) then
    raise exception 'ROUND_STILL_ACTIVE';
  end if;

  select m.user_id
  into v_winner
  from public.sketchfy_room_members m
  where m.room_id = p_room_id
  order by m.score desc, m.joined_at asc
  limit 1;

  update public.sketchfy_rooms
  set status = 'finished',
      finished_at = now(),
      updated_at = now()
  where id = p_room_id;

  if not exists (
    select 1
    from public.sketchfy_game_results g
    where g.room_id = p_room_id
  ) then
    insert into public.sketchfy_game_results (
      room_id,
      winner_id,
      final_scores,
      rounds_played,
      started_at,
      finished_at
    )
    select
      p_room_id,
      v_winner,
      coalesce(jsonb_object_agg(m.user_id::text, m.score), '{}'::jsonb),
      v_room.current_round,
      v_room.started_at,
      now()
    from public.sketchfy_room_members m
    where m.room_id = p_room_id;

    update public.sketchfy_profiles p
    set games_played = p.games_played + 1,
        total_score = p.total_score + m.score,
        updated_at = now()
    from public.sketchfy_room_members m
    where m.room_id = p_room_id
      and p.id = m.user_id;

    update public.sketchfy_profiles
    set wins = wins + 1,
        updated_at = now()
    where id = v_winner;
  end if;

  return p_room_id;
end;
$$;

revoke execute on function public.sketchfy_finish_game(uuid) from public, anon;
grant execute on function public.sketchfy_finish_game(uuid) to authenticated;

create or replace function public.sketchfy_send_message(
  p_room_id uuid,
  p_content text
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_content text := btrim(coalesce(p_content, ''));
  v_message_id bigint;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if char_length(v_content) not between 1 and 300 then
    raise exception 'INVALID_MESSAGE';
  end if;
  if not exists (
    select 1
    from public.sketchfy_room_members m
    join public.sketchfy_rooms r on r.id = m.room_id
    where m.room_id = p_room_id
      and m.user_id = v_user
      and m.left_at is null
      and r.status in ('waiting', 'playing')
  ) then
    raise exception 'NOT_MEMBER';
  end if;

  insert into public.sketchfy_messages (
    room_id,
    round_id,
    user_id,
    type,
    content,
    is_correct
  )
  select
    p_room_id,
    case when r.status = 'playing' then r.current_round_id else null end,
    v_user,
    'chat',
    v_content,
    false
  from public.sketchfy_rooms r
  where r.id = p_room_id
  returning id into v_message_id;

  return v_message_id;
end;
$$;

revoke execute on function public.sketchfy_send_message(uuid, text) from public, anon;
grant execute on function public.sketchfy_send_message(uuid, text) to authenticated;

create or replace function public.sketchfy_get_learning_hint(
  p_room_id uuid,
  p_round_id uuid default null
)
returns table (
  stage integer,
  category text,
  part_of_speech text,
  syllable_count integer,
  initial_consonants text,
  definition text,
  example text,
  romanization text,
  display_text text
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select *
  into v_room
  from public.sketchfy_rooms
  where id = p_room_id;

  if not found or v_room.game_mode not in ('korean_learning', 'korean_challenge') then
    return;
  end if;
  if not exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = p_room_id
      and m.user_id = v_user
      and m.left_at is null
  ) then
    raise exception 'NOT_MEMBER';
  end if;

  select *
  into v_round
  from public.sketchfy_rounds
  where id = coalesce(p_round_id, v_room.current_round_id)
    and room_id = p_room_id;

  if not found or v_round.status <> 'drawing' or v_round.drawer_id = v_user then
    return;
  end if;

  select *
  into v_word
  from public.sketchfy_words
  where id = v_round.word_id;

  if not found then
    return;
  end if;

  stage := public.sketchfy_learning_hint_stage(
    v_room.round_seconds,
    greatest(0, extract(epoch from (v_round.ends_at - now()))::integer)
  );
  category := coalesce(v_word.category, 'general');
  part_of_speech := v_word.part_of_speech;
  syllable_count := v_word.syllable_count;
  initial_consonants := case when stage >= 2 then v_word.initial_consonants else null end;
  definition := case when stage >= 1 then coalesce(v_word.definition_ko, v_word.definition_en) else null end;
  example := case when stage >= 1 then coalesce(v_word.example_ko, v_word.example_en) else null end;
  romanization := case when stage >= 3 then v_word.romanization else null end;
  display_text := 'HINT_STAGE_' || stage::text;
  return next;
end;
$$;

revoke execute on function public.sketchfy_get_learning_hint(uuid, uuid) from public, anon;
grant execute on function public.sketchfy_get_learning_hint(uuid, uuid) to authenticated;

create or replace function public.sketchfy_get_round_learning_summary(
  p_room_id uuid,
  p_round_id uuid default null
)
returns table (
  word_id bigint,
  word_ko text,
  word_en text,
  romanization text,
  part_of_speech text,
  definition_ko text,
  definition_en text,
  example_ko text,
  example_en text,
  learning_level text,
  hint_mode text
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select *
  into v_room
  from public.sketchfy_rooms
  where id = p_room_id;

  if not found or v_room.game_mode not in ('korean_learning', 'korean_challenge') then
    return;
  end if;
  if not exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = p_room_id
      and m.user_id = v_user
  ) then
    raise exception 'NOT_MEMBER';
  end if;

  select *
  into v_round
  from public.sketchfy_rounds
  where id = coalesce(p_round_id, v_room.current_round_id)
    and room_id = p_room_id;

  if not found or (v_round.status <> 'finished' and v_room.status <> 'finished') then
    return;
  end if;

  select *
  into v_word
  from public.sketchfy_words
  where id = v_round.word_id;

  if not found then
    return;
  end if;

  word_id := v_word.id;
  word_ko := v_word.word_ko;
  word_en := v_word.word_en;
  romanization := v_word.romanization;
  part_of_speech := v_word.part_of_speech;
  definition_ko := v_word.definition_ko;
  definition_en := v_word.definition_en;
  example_ko := v_word.example_ko;
  example_en := v_word.example_en;
  learning_level := v_word.learning_level;
  hint_mode := coalesce(v_room.hint_mode, 'progressive');
  return next;
end;
$$;

revoke execute on function public.sketchfy_get_round_learning_summary(uuid, uuid) from public, anon;
grant execute on function public.sketchfy_get_round_learning_summary(uuid, uuid) to authenticated;

create or replace function public.sketchfy_get_learning_progress(
  p_user_id uuid default null
)
returns table (
  learned_count bigint,
  mastered_count bigint,
  review_due_count bigint,
  recent_accuracy numeric,
  current_streak bigint,
  total_sessions bigint
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_attempts numeric;
  v_correct numeric;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_user_id is not null and p_user_id <> v_user then
    raise exception 'FORBIDDEN';
  end if;

  select count(*)
  into learned_count
  from public.sketchfy_word_mastery
  where user_id = v_user;

  select count(*)
  into mastered_count
  from public.sketchfy_word_mastery
  where user_id = v_user
    and mastery_score >= 70;

  select count(*)
  into review_due_count
  from public.sketchfy_word_mastery
  where user_id = v_user
    and coalesce(next_review_at, now()) <= now();

  select count(*), count(*) filter (where was_correct)
  into v_attempts, v_correct
  from public.sketchfy_learning_events
  where user_id = v_user
    and event_type in ('guessed_correct', 'guessed_wrong');

  recent_accuracy := case
    when v_attempts = 0 then 0
    else round(v_correct / v_attempts * 100, 2)
  end;

  select count(distinct created_at::date)
  into current_streak
  from public.sketchfy_learning_events
  where user_id = v_user
    and created_at >= date_trunc('day', now()) - interval '6 days';

  select count(distinct room_id)
  into total_sessions
  from public.sketchfy_learning_events
  where user_id = v_user;

  return next;
end;
$$;

create or replace function public.sketchfy_get_my_learning_progress()
returns table (
  learned_count bigint,
  mastered_count bigint,
  review_due_count bigint,
  recent_accuracy numeric,
  current_streak bigint,
  total_sessions bigint
)
language sql
security definer
set search_path = pg_catalog, public, auth
as $$
  select *
  from public.sketchfy_get_learning_progress(null);
$$;

revoke execute on function public.sketchfy_get_learning_progress(uuid) from public, anon;
grant execute on function public.sketchfy_get_learning_progress(uuid) to authenticated;
revoke execute on function public.sketchfy_get_my_learning_progress() from public, anon;
grant execute on function public.sketchfy_get_my_learning_progress() to authenticated;

create or replace function public.sketchfy_save_vocabulary(
  p_room_id uuid,
  p_round_id uuid,
  p_word_id bigint
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select *
  into v_room
  from public.sketchfy_rooms
  where id = p_room_id;

  if not found or v_room.game_mode not in ('korean_learning', 'korean_challenge') then
    raise exception 'LEARNING_MODE_REQUIRED';
  end if;
  if not exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = p_room_id
      and m.user_id = v_user
  ) then
    raise exception 'NOT_MEMBER';
  end if;

  select *
  into v_round
  from public.sketchfy_rounds
  where id = p_round_id
    and room_id = p_room_id
    and word_id = p_word_id;

  if not found then
    raise exception 'ROUND_WORD_MISMATCH';
  end if;
  if v_round.status <> 'finished' and v_room.status <> 'finished' then
    raise exception 'ROUND_NOT_FINISHED';
  end if;

  if exists (
    select 1
    from public.sketchfy_learning_events e
    where e.user_id = v_user
      and e.round_id = p_round_id
      and e.word_id = p_word_id
      and e.event_type = 'saved_to_vocabulary'
  ) then
    return 'already_saved';
  end if;

  perform public.sketchfy_record_learning_result(
    p_room_id,
    p_round_id,
    p_word_id,
    true,
    'global',
    0,
    0,
    'saved_to_vocabulary',
    '{}'::jsonb
  );
  return 'ok';
end;
$$;

revoke execute on function public.sketchfy_save_vocabulary(uuid, uuid, bigint) from public, anon;
grant execute on function public.sketchfy_save_vocabulary(uuid, uuid, bigint) to authenticated;

create or replace function public.sketchfy_mark_word_difficulty(
  p_room_id uuid,
  p_round_id uuid,
  p_word_id bigint,
  p_mark text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_event_type text;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_mark not in ('easy', 'hard') then
    raise exception 'INVALID_MARK';
  end if;

  select *
  into v_room
  from public.sketchfy_rooms
  where id = p_room_id;

  if not found or v_room.game_mode not in ('korean_learning', 'korean_challenge') then
    raise exception 'LEARNING_MODE_REQUIRED';
  end if;
  if not exists (
    select 1
    from public.sketchfy_room_members m
    where m.room_id = p_room_id
      and m.user_id = v_user
  ) then
    raise exception 'NOT_MEMBER';
  end if;

  select *
  into v_round
  from public.sketchfy_rounds
  where id = p_round_id
    and room_id = p_room_id
    and word_id = p_word_id;

  if not found then
    raise exception 'ROUND_WORD_MISMATCH';
  end if;
  if v_round.status <> 'finished' and v_room.status <> 'finished' then
    raise exception 'ROUND_NOT_FINISHED';
  end if;

  v_event_type := case when p_mark = 'easy' then 'marked_easy' else 'marked_hard' end;
  if exists (
    select 1
    from public.sketchfy_learning_events e
    where e.user_id = v_user
      and e.round_id = p_round_id
      and e.word_id = p_word_id
      and e.event_type in ('marked_easy', 'marked_hard')
  ) then
    return 'already_marked';
  end if;

  insert into public.sketchfy_learning_events (
    user_id,
    room_id,
    round_id,
    word_id,
    event_type,
    answer_language,
    response_ms,
    was_correct,
    hint_stage,
    metadata
  )
  values (
    v_user,
    p_room_id,
    p_round_id,
    p_word_id,
    v_event_type,
    'global',
    0,
    null,
    0,
    '{}'::jsonb
  );

  insert into public.sketchfy_word_mastery (
    user_id,
    word_id,
    exposure_count,
    correct_count,
    wrong_count,
    consecutive_correct,
    mastery_score,
    last_seen_at,
    next_review_at,
    ease_factor,
    review_interval_days,
    review_count
  )
  values (
    v_user,
    p_word_id,
    0,
    0,
    0,
    0,
    case when p_mark = 'easy' then 5 else 0 end,
    now(),
    now() + interval '1 day',
    2.5,
    1,
    0
  )
  on conflict (user_id, word_id) do update
  set mastery_score = case
        when p_mark = 'easy' then least(100, public.sketchfy_word_mastery.mastery_score + 5)
        else greatest(0, public.sketchfy_word_mastery.mastery_score - 5)
      end,
      last_seen_at = now(),
      updated_at = now();

  return 'ok';
end;
$$;

revoke execute on function public.sketchfy_mark_word_difficulty(uuid, uuid, bigint, text) from public, anon;
grant execute on function public.sketchfy_mark_word_difficulty(uuid, uuid, bigint, text) to authenticated;

create or replace function public.sketchfy_get_game_result(p_room_id uuid)
returns table (
  user_id uuid,
  nickname text,
  avatar_seed text,
  score integer,
  rank integer,
  correct_guesses bigint,
  successful_drawings bigint,
  is_winner boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not exists (
    select 1
    from public.sketchfy_room_members participant
    where participant.room_id = p_room_id
      and participant.user_id = v_user
  ) then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (
    select 1
    from public.sketchfy_game_results result
    where result.room_id = p_room_id
  ) then
    return;
  end if;

  return query
  select
    member.user_id,
    profile.nickname,
    profile.avatar_seed,
    member.score,
    row_number() over (
      order by member.score desc, member.joined_at asc
    )::integer,
    (
      select count(*)
      from public.sketchfy_messages correct_message
      where correct_message.room_id = p_room_id
        and correct_message.user_id = member.user_id
        and correct_message.type = 'correct'
        and correct_message.is_correct
    ),
    (
      select count(*)
      from public.sketchfy_rounds drawn_round
      where drawn_round.room_id = p_room_id
        and drawn_round.drawer_id = member.user_id
        and exists (
          select 1
          from public.sketchfy_messages round_correct
          where round_correct.room_id = p_room_id
            and round_correct.round_id = drawn_round.id
            and round_correct.type = 'correct'
            and round_correct.is_correct
        )
    ),
    member.user_id = (
      select result.winner_id
      from public.sketchfy_game_results result
      where result.room_id = p_room_id
      order by result.finished_at desc
      limit 1
    )
  from public.sketchfy_room_members member
  join public.sketchfy_profiles profile on profile.id = member.user_id
  where member.room_id = p_room_id
  order by member.score desc, member.joined_at asc;
end;
$$;

revoke execute on function public.sketchfy_get_game_result(uuid) from public, anon;
grant execute on function public.sketchfy_get_game_result(uuid) to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.sketchfy_room_members;
exception
  when duplicate_object then null;
end;
$$;

alter table public.sketchfy_room_members replica identity full;
