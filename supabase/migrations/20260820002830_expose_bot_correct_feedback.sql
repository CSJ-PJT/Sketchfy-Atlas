begin;

-- Return and persist enough accepted-answer context for the host to render the
-- same winner/answer/score overlay used by human guesses before advancing.
drop function public.sketchfy_request_bot_guess(uuid, uuid);

create function public.sketchfy_request_bot_guess(
  p_room_id uuid,
  p_round_id uuid
)
returns table (did_guess boolean, bot_user_id uuid, score_delta integer, answer text)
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
  answer := null;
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
  answer := v_word.word_ko;
  v_remaining := greatest(0, extract(epoch from (v_round.ends_at - now()))::integer);
  score_delta := 25 + least(25, v_remaining / 4);

  update public.sketchfy_room_members
  set score = score + score_delta, last_guess_at = now(), last_seen_at = now()
  where room_id = p_room_id and user_id = v_bot.user_id and left_at is null;
  insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct, score_delta)
  values (p_room_id, p_round_id, v_bot.user_id, 'correct', answer, true, score_delta);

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

revoke all on function public.sketchfy_request_bot_guess(uuid, uuid) from public, anon;
grant execute on function public.sketchfy_request_bot_guess(uuid, uuid) to authenticated;
notify pgrst, 'reload schema';

commit;
