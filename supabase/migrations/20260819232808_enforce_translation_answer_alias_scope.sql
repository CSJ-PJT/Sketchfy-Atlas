-- Keep multilingual answers scoped to the current round target and honor the
-- room's translation-answer setting. The active Korean word "눈" is the snow
-- sense, so aliases from the unrelated eye sense must not belong to it.
begin;

do $$
begin
  if (
    select count(*)
    from public.sketchfy_words as word
    join public.sketchfy_word_translations as translation
      on translation.word_id = word.id
     and translation.locale = 'ja'
     and translation.review_status = 'approved'
    where word.enabled
      and word.word_ko = '눈'
      and word.word_en = 'snow'
      and translation.translation_text = '雪'
      and translation.reading = 'ゆき'
  ) <> 1 then
    raise exception 'NUN_SNOW_SENSE_PRECONDITION_FAILED';
  end if;
end;
$$;

delete from public.sketchfy_word_answer_aliases as alias
using public.sketchfy_words as word
where alias.word_id = word.id
  and word.enabled
  and word.word_ko = '눈'
  and (
    (alias.locale = 'en' and alias.answer in ('eye', 'eyes'))
    or (alias.locale = 'es' and alias.answer in ('ojo', 'ojos'))
    or (alias.locale = 'ja' and alias.answer in ('まなこ', 'め', '目', '眼'))
    or (alias.locale = 'zh-CN' and alias.answer in ('眼', '眼睛'))
  );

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
  if exists (select 1 from public.sketchfy_messages as existing_correct where existing_correct.room_id = p_room_id and existing_correct.round_id = p_round_id and existing_correct.type = 'correct' and existing_correct.is_correct) then is_correct := false; score_delta := 0; message := 'ROUND_RESOLVED'; return next; return; end if;
  select * into v_word from public.sketchfy_words where id = v_round.word_id;
  if not found then is_correct := false; score_delta := 0; message := 'WORD_MISSING'; return next; return; end if;

  v_norm_guess := public.sketchfy_norm_multilingual_guess(p_guess);
  v_is_match := v_norm_guess <> '' and (
    v_norm_guess = public.sketchfy_norm_multilingual_guess(v_word.word_ko)
    or exists (
      select 1
      from public.sketchfy_word_translations as translation
      where translation.word_id = v_word.id
        and translation.locale = 'ko'
        and translation.review_status = 'approved'
        and (
          v_norm_guess = public.sketchfy_norm_multilingual_guess(translation.translation_text)
          or (
            nullif(btrim(translation.reading), '') is not null
            and v_norm_guess = public.sketchfy_norm_multilingual_guess(translation.reading)
          )
        )
    )
    or exists (
      select 1
      from public.sketchfy_word_answer_aliases as alias
      where alias.word_id = v_word.id
        and alias.locale = 'ko'
        and v_norm_guess = public.sketchfy_norm_multilingual_guess(alias.answer)
    )
    or (
      coalesce(v_room.allow_translation_answer, false)
      and (
        v_norm_guess = public.sketchfy_norm_multilingual_guess(v_word.word_en)
        or exists (
          select 1
          from public.sketchfy_word_translations as translation
          where translation.word_id = v_word.id
            and translation.locale <> 'ko'
            and translation.review_status = 'approved'
            and (
              v_norm_guess = public.sketchfy_norm_multilingual_guess(translation.translation_text)
              or (
                nullif(btrim(translation.reading), '') is not null
                and v_norm_guess = public.sketchfy_norm_multilingual_guess(translation.reading)
              )
            )
        )
        or exists (
          select 1
          from public.sketchfy_word_answer_aliases as alias
          where alias.word_id = v_word.id
            and alias.locale <> 'ko'
            and v_norm_guess = public.sketchfy_norm_multilingual_guess(alias.answer)
        )
      )
    )
  );

  if not v_is_match then
    insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct) values (p_room_id, p_round_id, v_user, 'guess', left(trim(p_guess), 100), false);
    if v_room.game_mode in ('korean_learning', 'korean_challenge') then
      perform public.sketchfy_record_learning_result(p_room_id, p_round_id, v_round.word_id, false, coalesce(lower(p_language), 'global'), greatest(0, extract(epoch from (v_round.ends_at - now()))::int), coalesce(p_hint_stage, 0), 'guessed_wrong', '{}'::jsonb);
    end if;
    is_correct := false; score_delta := 0; message := 'WRONG'; return next; return;
  end if;

  select count(*) into v_total_players from public.sketchfy_room_members where room_id = p_room_id and left_at is null;
  v_elapsed := greatest(0, extract(epoch from (v_round.ends_at - now()))::int);
  score_delta := 100 + least(100, (v_elapsed::numeric / nullif(v_room.round_seconds, 0)) * 100)::int + greatest(0, v_total_players - 2) * 10;
  update public.sketchfy_room_members set score = score + score_delta, last_seen_at = now() where room_id = p_room_id and user_id = v_user;
  update public.sketchfy_room_members set score = score + 20 where room_id = p_room_id and user_id = v_round.drawer_id;
  insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct, score_delta) values (p_room_id, p_round_id, v_user, 'correct', left(trim(p_guess), 100), true, score_delta);
  if v_room.game_mode in ('korean_learning', 'korean_challenge') then
    perform public.sketchfy_record_learning_result(p_room_id, p_round_id, v_round.word_id, true, coalesce(lower(p_language), 'global'), v_elapsed, coalesce(p_hint_stage, public.sketchfy_learning_hint_stage(v_room.round_seconds, v_elapsed)), 'guessed_correct', '{}'::jsonb);
    insert into public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type, answer_language, was_correct, hint_stage, metadata)
    values (v_user, p_room_id, p_round_id, v_round.word_id, 'round_completed', coalesce(lower(p_language), 'global'), true, coalesce(p_hint_stage, 0), '{}'::jsonb);
  end if;
  update public.sketchfy_rounds set status = 'finished', ended_at = now(), updated_at = now() where id = p_round_id and status = 'drawing';
  is_correct := true; message := 'CORRECT'; return next;
end;
$$;

revoke all on function public.sketchfy_submit_guess(uuid, uuid, text, text, integer) from public, anon;
grant execute on function public.sketchfy_submit_guess(uuid, uuid, text, text, integer) to authenticated;

commit;
