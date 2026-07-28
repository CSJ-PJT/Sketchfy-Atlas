-- Reinstall the 2v2 guess RPC with qualified message columns.  The output
-- column named is_correct otherwise shadows messages.is_correct in PL/pgSQL.
create or replace function public.sketchfy_submit_guess(
  p_room_id uuid, p_round_id uuid, p_guess text,
  p_language text default 'global'::text, p_hint_stage integer default null::integer
) returns table(is_correct boolean, score_delta integer, message text)
language plpgsql security definer set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid(); v_room public.sketchfy_rooms; v_round public.sketchfy_rounds;
  v_word public.sketchfy_words; v_norm_guess text; v_elapsed integer; v_total_players integer;
  v_correct_count integer; v_is_match boolean := false; v_drawer_team text; v_guesser_team text;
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
      if v_drawer_team is not null and v_drawer_team = v_guesser_team then update public.sketchfy_room_members set score = score + 20 where room_id = p_room_id and user_id = v_round.drawer_id; end if;
    else update public.sketchfy_room_members set score = score + 20 where room_id = p_room_id and user_id = v_room.current_drawer_id; end if;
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

revoke all on function public.sketchfy_submit_guess(uuid,uuid,text,text,integer) from public, anon;
grant execute on function public.sketchfy_submit_guess(uuid,uuid,text,text,integer) to authenticated;
