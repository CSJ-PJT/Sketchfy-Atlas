-- Transactional production verification for the timeout-answer trigger.
-- The final ROLLBACK guarantees that it creates no room, member, round, or message.
begin;

do $$
declare
  v_user_id uuid;
  v_word_id bigint;
  v_room_id uuid;
  v_round_id uuid;
  v_reveal text;
begin
  select id
    into v_user_id
    from auth.users
   order by created_at asc
   limit 1;

  if v_user_id is null then
    raise exception 'No existing user is available for the transactional trigger verification';
  end if;

  select id
    into v_word_id
    from public.sketchfy_words
   where enabled = true
   order by id asc
   limit 1;

  if v_word_id is null then
    raise exception 'No enabled word is available for the transactional trigger verification';
  end if;

  insert into public.sketchfy_rooms (
    name, host_id, status, visibility, max_players, rounds_total,
    round_seconds, category, current_round, current_drawer_id, started_at,
    is_test
  ) values (
    'timeout reveal verification', v_user_id, 'playing', 'private', 2, 1,
    30, 'verification', 1, v_user_id, clock_timestamp(), true
  ) returning id into v_room_id;

  insert into public.sketchfy_room_members (
    room_id, user_id, seat_order, score, is_ready, is_bot
  ) values (
    v_room_id, v_user_id, 1, 0, true, false
  );

  insert into public.sketchfy_rounds (
    room_id, round_no, drawer_id, word_id, status, started_at, ends_at
  ) values (
    v_room_id, 1, v_user_id, v_word_id, 'drawing',
    clock_timestamp() - interval '31 seconds',
    clock_timestamp() - interval '1 second'
  ) returning id into v_round_id;

  update public.sketchfy_rooms
     set current_round_id = v_round_id
   where id = v_room_id;

  update public.sketchfy_rounds
     set status = 'finished', ended_at = clock_timestamp()
   where id = v_round_id;

  select content
    into v_reveal
    from public.sketchfy_messages
   where room_id = v_room_id
     and round_id = v_round_id
     and type = 'system'
   order by created_at desc
   limit 1;

  if v_reveal is null or v_reveal not like 'ANSWER_REVEAL:%' then
    raise exception 'Timed-out round did not publish its answer reveal event';
  end if;
end;
$$;

select true as timeout_answer_reveal_verified;
rollback;
