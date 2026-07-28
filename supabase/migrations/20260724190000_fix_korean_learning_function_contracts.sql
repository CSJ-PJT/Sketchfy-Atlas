BEGIN;

CREATE OR REPLACE FUNCTION public.sketchfy_norm_text(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(
    regexp_replace(
      regexp_replace(lower(coalesce(p_value, '')), E'[[:space:]]+', ' ', 'g'),
      E'[^a-z0-9\\p{Hangul} ]',
      '',
      'g'
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_norm_guess(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(
    regexp_replace(
      regexp_replace(lower(coalesce(p_value, '')), E'[[:space:]]+', ' ', 'g'),
      E'[^a-z0-9\\p{Hangul} ]',
      '',
      'g'
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_learning_hint_stage(total_seconds integer, remaining_seconds integer)
RETURNS integer
LANGUAGE plpgsql
AS $$
BEGIN
  IF total_seconds IS NULL OR total_seconds <= 0 THEN
    RETURN 1;
  END IF;

  IF remaining_seconds <= total_seconds * 0.2 THEN
    RETURN 3;
  ELSIF remaining_seconds <= total_seconds * 0.45 THEN
    RETURN 2;
  ELSIF remaining_seconds <= total_seconds * 0.7 THEN
    RETURN 1;
  END IF;

  RETURN 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_learning_hint(p_room_id uuid, p_round_id uuid DEFAULT NULL)
RETURNS TABLE (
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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_stage integer := 0;
  v_remaining integer;
  v_base text;
BEGIN
  IF v_user IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND OR v_room.game_mode <> 'korean_learning' THEN
    RETURN;
  END IF;

  SELECT * INTO v_round
  FROM public.sketchfy_rounds
  WHERE id = COALESCE(p_round_id, v_room.current_round_id)
    AND room_id = p_room_id;
  IF NOT FOUND OR v_round.status <> 'drawing' THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id
      AND m.user_id = v_user
      AND m.left_at IS NULL
  ) THEN
    RETURN;
  END IF;

  IF v_round.drawer_id = v_user THEN
    RETURN;
  END IF;

  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_remaining := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int);
  v_stage := public.sketchfy_learning_hint_stage(v_room.round_seconds, v_remaining);
  v_base := COALESCE(v_word.word_ko, v_word.word_en, v_word.word, '');

  stage := v_stage;
  category := COALESCE(v_word.category, 'General');
  part_of_speech := NULLIF(btrim(COALESCE(v_word.part_of_speech, '')), '');
  syllable_count := COALESCE(
    v_word.syllable_count,
    NULLIF(char_length(regexp_replace(v_base, E'[^\\p{Hangul}]', '', 'g')), 0)
  );
  initial_consonants := CASE WHEN v_stage >= 2 THEN NULLIF(btrim(COALESCE(v_word.initial_consonants, '')), '') ELSE NULL END;
  romanization := CASE WHEN v_stage >= 3 THEN NULLIF(btrim(COALESCE(v_word.romanization, '')), '') ELSE NULL END;
  definition := CASE WHEN v_stage >= 1 THEN NULLIF(btrim(COALESCE(v_word.definition_ko, v_word.definition_en, '')), '') END;
  example := CASE WHEN v_stage >= 1 THEN NULLIF(btrim(COALESCE(v_word.example_en, v_word.example_ko, '')), '') END;
  display_text := CASE WHEN v_stage >= 1 THEN v_base END;

  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_record_learning_result(
  p_room_id uuid,
  p_round_id uuid,
  p_word_id bigint,
  p_is_correct boolean,
  p_answer_language text,
  p_response_ms integer,
  p_hint_stage integer,
  p_event_type text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  INSERT INTO public.sketchfy_learning_events (
    user_id, room_id, round_id, word_id, event_type, answer_language, response_ms, was_correct, hint_stage, metadata
  )
  VALUES (
    v_user, p_room_id, p_round_id, p_word_id, p_event_type, p_answer_language, p_response_ms, p_is_correct, p_hint_stage, p_metadata
  );

  IF p_is_correct THEN
    INSERT INTO public.sketchfy_word_mastery (
      user_id, word_id, exposure_count, correct_count, wrong_count, consecutive_correct,
      mastery_score, last_seen_at, next_review_at, ease_factor, review_interval_days, review_count
    )
    VALUES (
      v_user, p_word_id, 1, 1, 0, 1, 10, now(), now() + INTERVAL '12 hours', 2.5, 1, 1
    )
    ON CONFLICT (user_id, word_id)
    DO UPDATE SET
      exposure_count = sketchfy_word_mastery.exposure_count + 1,
      correct_count = sketchfy_word_mastery.correct_count + 1,
      consecutive_correct = sketchfy_word_mastery.consecutive_correct + 1,
      mastery_score = LEAST(100, sketchfy_word_mastery.mastery_score + 8),
      last_seen_at = now(),
      next_review_at = now() + make_interval(days => GREATEST(1, COALESCE(sketchfy_word_mastery.review_interval_days, 0) * 2)),
      ease_factor = LEAST(3.0, sketchfy_word_mastery.ease_factor + 0.05),
      review_interval_days = GREATEST(1, COALESCE(sketchfy_word_mastery.review_interval_days, 0) + 1),
      review_count = sketchfy_word_mastery.review_count + 1;
  ELSE
    INSERT INTO public.sketchfy_word_mastery (
      user_id, word_id, exposure_count, correct_count, wrong_count, consecutive_correct,
      mastery_score, last_seen_at, next_review_at, ease_factor, review_interval_days, review_count
    )
    VALUES (
      v_user, p_word_id, 1, 0, 1, 0, 0, now(), now() + INTERVAL '2 hours', 2.2, 0, 1
    )
    ON CONFLICT (user_id, word_id)
    DO UPDATE SET
      exposure_count = sketchfy_word_mastery.exposure_count + 1,
      wrong_count = sketchfy_word_mastery.wrong_count + 1,
      consecutive_correct = 0,
      mastery_score = GREATEST(0, sketchfy_word_mastery.mastery_score - 5),
      last_seen_at = now(),
      next_review_at = now() + INTERVAL '2 hours',
      ease_factor = GREATEST(1.3, sketchfy_word_mastery.ease_factor - 0.08),
      review_interval_days = 0,
      review_count = sketchfy_word_mastery.review_count + 1;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_current_word(p_room_id uuid, p_language text DEFAULT 'global')
RETURNS TABLE (
  word text, word_ko text, word_en text, hidden_length integer, display_length integer, hint text, category text,
  remaining integer, total integer, learning_level text, allow_translation_answer boolean, game_mode text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_lang text := lower(coalesce(p_language, 'global'));
  v_base text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id
      AND m.user_id = v_user
      AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  SELECT * INTO v_round
    FROM public.sketchfy_rounds
    WHERE id = v_room.current_round_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_word
    FROM public.sketchfy_words
    WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_base := COALESCE(v_word.word_ko, v_word.word_en, v_word.word, '');

  word := CASE
    WHEN v_round.drawer_id = v_user THEN
      CASE
        WHEN v_lang = 'en' THEN COALESCE(v_word.word_en, v_word.word_ko, v_word.word)
        WHEN v_lang = 'ko' THEN COALESCE(v_word.word_ko, v_word.word_en, v_word.word)
        ELSE COALESCE(v_word.word_ko, v_word.word_en, v_word.word)
      END
    ELSE NULL
  END;

  word_ko := COALESCE(v_word.word_ko, v_word.word);
  word_en := COALESCE(v_word.word_en, v_word.word);
  hint := CASE
    WHEN v_room.game_mode = 'korean_learning' AND v_round.drawer_id <> v_user THEN
      COALESCE(NULLIF(btrim(v_word.hint), ''), NULLIF(btrim(v_word.definition_ko), ''))
    ELSE v_word.hint
  END;
  category := COALESCE(v_word.category, v_room.category);
  hidden_length := GREATEST(0, COALESCE(NULLIF(char_length(regexp_replace(v_base, E'[^\\p{Hangul}A-Za-z0-9]', '', 'g')), 0), 0));
  display_length := GREATEST(0, COALESCE(NULLIF(char_length(btrim(v_base)), 0), 0));
  total := COALESCE(v_room.round_seconds, 0);
  remaining := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int);
  learning_level := v_word.learning_level;
  allow_translation_answer := COALESCE(v_room.allow_translation_answer, true);
  game_mode := v_room.game_mode;

  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_submit_guess(
  p_room_id uuid, p_round_id uuid, p_guess text, p_language text DEFAULT 'global', p_hint_stage integer DEFAULT NULL
)
RETURNS TABLE (is_correct boolean, score_delta integer, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_norm_guess text;
  v_norm_word_ko text;
  v_norm_word_en text;
  v_elapsed integer;
  v_total_players integer;
  v_correct_count integer;
BEGIN
  IF v_user IS NULL THEN
    is_correct := false;
    score_delta := 0;
    message := 'AUTH_REQUIRED';
    RETURN NEXT;
    RETURN;
  END IF;

  IF p_guess IS NULL OR length(trim(p_guess)) = 0 OR length(p_guess) > 100 THEN
    is_correct := false;
    score_delta := 0;
    message := 'INVALID_GUESS';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND OR v_room.status <> 'playing' THEN
    is_correct := false;
    score_delta := 0;
    message := 'GAME_NOT_PLAYING';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_round FROM public.sketchfy_rounds WHERE id = p_round_id AND room_id = p_room_id;
  IF NOT FOUND OR v_round.status <> 'drawing' THEN
    is_correct := false;
    score_delta := 0;
    message := 'ROUND_NOT_ACTIVE';
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_round.drawer_id = v_user THEN
    is_correct := false;
    score_delta := 0;
    message := 'DRAWER_CANNOT_GUESS';
    RETURN NEXT;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sketchfy_messages
    WHERE room_id = p_room_id
      AND round_id = p_round_id
      AND user_id = v_user
      AND type = 'correct'
      AND is_correct = true
  ) THEN
    is_correct := false;
    score_delta := 0;
    message := 'ALREADY_SOLVED';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    is_correct := false;
    score_delta := 0;
    message := 'WORD_MISSING';
    RETURN NEXT;
    RETURN;
  END IF;

  v_norm_guess := public.sketchfy_norm_guess(p_guess);
  v_norm_word_ko := public.sketchfy_norm_text(v_word.word_ko);
  v_norm_word_en := public.sketchfy_norm_text(v_word.word_en);

  IF (
    (v_room.game_mode = 'korean_challenge' AND v_norm_guess = v_norm_word_ko)
    OR (
      v_room.game_mode = 'korean_learning' AND (
        v_norm_guess = v_norm_word_ko
        OR (COALESCE(v_room.allow_translation_answer, true) AND v_norm_word_en <> '' AND v_norm_guess = v_norm_word_en)
      )
    )
    OR (
      v_room.game_mode = 'classic' AND (
        (lower(coalesce(p_language, 'global')) = 'en' AND (v_norm_guess = v_norm_word_en OR v_norm_guess = v_norm_word_ko))
        OR (lower(coalesce(p_language, 'global')) = 'ko' AND v_norm_guess = v_norm_word_ko)
        OR (lower(coalesce(p_language, 'global')) = 'global' AND (v_norm_guess = v_norm_word_en OR v_norm_guess = v_norm_word_ko))
      )
    )
  ) THEN
    SELECT coalesce(sum(CASE WHEN m.left_at IS NULL AND m.user_id <> v_round.drawer_id THEN 1 ELSE 0 END), 0)
      INTO v_total_players
      FROM public.sketchfy_room_members m
     WHERE m.room_id = p_room_id;

    SELECT coalesce(count(*), 0)
      INTO v_correct_count
      FROM public.sketchfy_messages
     WHERE room_id = p_room_id
       AND round_id = p_round_id
       AND type = 'correct'
       AND is_correct = true;

    v_elapsed := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int);
    score_delta := 100 + LEAST(100, (v_elapsed::numeric / NULLIF(v_room.round_seconds, 0)) * 100)::int;
    score_delta := score_delta + GREATEST(0, (v_total_players - v_correct_count - 1)) * 10;

    UPDATE public.sketchfy_room_members
       SET score = score + score_delta, last_seen_at = now()
     WHERE room_id = p_room_id
       AND user_id = v_user;

    UPDATE public.sketchfy_room_members
       SET score = score + 20
     WHERE room_id = p_room_id
       AND user_id = v_room.current_drawer_id;

    INSERT INTO public.sketchfy_messages (room_id, round_id, type, content, is_correct, user_id)
      VALUES (p_room_id, p_round_id, 'correct', 'correct', true, v_user);

    INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
      VALUES (
        p_room_id,
        p_round_id,
        v_user,
        'system',
        COALESCE((SELECT nickname FROM public.sketchfy_profiles WHERE id = v_user), 'Player') || ' got the correct answer.',
        true
      );

    PERFORM public.sketchfy_record_learning_result(
      p_room_id,
      p_round_id,
      v_round.word_id,
      true,
      coalesce(lower(p_language), 'global'),
      GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int),
      coalesce(p_hint_stage, public.sketchfy_learning_hint_stage(v_room.round_seconds, GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int)),
      'guessed_correct',
      '{}'::jsonb
    );

    IF v_correct_count + 1 >= (v_total_players - 1) THEN
      UPDATE public.sketchfy_rounds
         SET status = 'finished', ended_at = now()
       WHERE id = p_round_id;
      INSERT INTO public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type, answer_language, was_correct, hint_stage, metadata)
        SELECT v_user, p_room_id, p_round_id, v_round.word_id, 'round_completed', coalesce(lower(p_language), 'global'), true, coalesce(p_hint_stage, 0), '{}'::jsonb;
    END IF;

    is_correct := true;
    message := 'CORRECT';
    RETURN NEXT;
    RETURN;
  END IF;

  INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
    VALUES (p_room_id, p_round_id, v_user, 'guess', left(trim(p_guess), 100), false);

  PERFORM public.sketchfy_record_learning_result(
    p_room_id,
    p_round_id,
    v_round.word_id,
    false,
    coalesce(lower(p_language), 'global'),
    GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int),
    coalesce(p_hint_stage, 0),
    'guessed_wrong',
    '{}'::jsonb
  );

  is_correct := false;
  score_delta := 0;
  message := 'WRONG';
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_round_learning_summary(p_room_id uuid, p_round_id uuid DEFAULT NULL)
RETURNS TABLE (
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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
BEGIN
  IF v_user IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id
      AND m.user_id = v_user
      AND m.left_at IS NULL
  ) THEN
    RETURN;
  END IF;

  SELECT * INTO v_round
    FROM public.sketchfy_rounds
   WHERE id = COALESCE(p_round_id, v_room.current_round_id)
     AND room_id = p_room_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.sketchfy_learning_events
    WHERE room_id = p_room_id
      AND round_id = v_round.id
      AND user_id = v_user
      AND event_type = 'viewed_learning_card'
  ) THEN
    PERFORM public.sketchfy_record_learning_result(
      p_room_id,
      v_round.id,
      v_word.id,
      false,
      'global',
      NULL,
      NULL,
      'viewed_learning_card',
      '{}'::jsonb
    );
  END IF;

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
  hint_mode := COALESCE(v_room.hint_mode, 'progressive');
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_learning_dashboard(p_user_id uuid DEFAULT NULL)
RETURNS TABLE (
  learned_count bigint,
  daily_goal integer,
  today_learned bigint,
  consecutive_days integer,
  challenge_accuracy numeric
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_user uuid := COALESCE(p_user_id, auth.uid());
  v_total_answered bigint;
BEGIN
  SELECT COUNT(*)::bigint
    INTO learned_count
    FROM public.sketchfy_word_mastery
   WHERE user_id = v_user;

  daily_goal := COALESCE((SELECT daily_learning_goal FROM public.sketchfy_profiles WHERE id = v_user), 10);

  SELECT COUNT(*)
    INTO today_learned
    FROM public.sketchfy_learning_events
   WHERE user_id = v_user
     AND event_type IN ('guessed_correct', 'guessed_wrong')
     AND created_at >= date_trunc('day', now());

  consecutive_days := 0;

  SELECT COUNT(*)
    INTO v_total_answered
    FROM public.sketchfy_learning_events
   WHERE user_id = v_user
     AND event_type IN ('guessed_correct', 'guessed_wrong');

  SELECT CASE
    WHEN v_total_answered = 0 THEN 0
    ELSE ROUND(
      (COUNT(*) FILTER (WHERE event_type = 'guessed_correct')::numeric / NULLIF(v_total_answered, 0)) * 100,
      2
    )
  INTO challenge_accuracy
  FROM public.sketchfy_learning_events
  WHERE user_id = v_user
    AND event_type IN ('guessed_correct', 'guessed_wrong');

  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_learning_progress_summary(p_user_id uuid DEFAULT NULL)
RETURNS TABLE (label text, value text)
LANGUAGE sql
STABLE
AS $$
  SELECT 'mastered'::text, COALESCE(COUNT(*) FILTER (WHERE mastery_score >= 70)::text, '0')::text
  FROM public.sketchfy_word_mastery
  WHERE user_id = COALESCE(p_user_id, auth.uid())
  UNION ALL
  SELECT 'today', COALESCE(COUNT(*)::text, '0')
  FROM public.sketchfy_learning_events
  WHERE user_id = COALESCE(p_user_id, auth.uid())
    AND event_type = 'viewed_learning_card'
    AND created_at >= date_trunc('day', now());
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_save_vocabulary(p_room_id uuid, p_round_id uuid, p_word_id bigint)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id
      AND m.user_id = v_user
      AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND OR v_room.game_mode = 'classic' THEN
    RAISE EXCEPTION 'INVALID_MODE';
  END IF;

  INSERT INTO public.sketchfy_word_mastery (
    user_id, word_id, exposure_count, correct_count, wrong_count, consecutive_correct, mastery_score,
    last_seen_at, next_review_at, ease_factor, review_interval_days, review_count
  ) VALUES (
    v_user, p_word_id, 1, 1, 0, 1, 20, now(), now() + INTERVAL '1 day', 2.5, 1, 1
  )
  ON CONFLICT (user_id, word_id)
  DO UPDATE SET
    correct_count = sketchfy_word_mastery.correct_count + 1,
    consecutive_correct = sketchfy_word_mastery.consecutive_correct + 1,
    exposure_count = sketchfy_word_mastery.exposure_count + 1,
    mastery_score = LEAST(100, sketchfy_word_mastery.mastery_score + 5),
    last_seen_at = now(),
    next_review_at = now() + INTERVAL '1 day',
    review_count = sketchfy_word_mastery.review_count + 1;

  INSERT INTO public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type)
    VALUES (v_user, p_room_id, p_round_id, p_word_id, 'saved_to_vocabulary');

  RETURN 'ok';
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_mark_word_difficulty(
  p_room_id uuid,
  p_round_id uuid,
  p_word_id bigint,
  p_mark text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_event text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM (VALUES ('easy'), ('hard')) AS v(mark) WHERE v.mark = p_mark) THEN
    RAISE EXCEPTION 'INVALID_MARK';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.sketchfy_room_members m
     WHERE m.room_id = p_room_id
       AND m.user_id = v_user
       AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  INSERT INTO public.sketchfy_word_mastery (
    user_id, word_id, exposure_count, correct_count, wrong_count, consecutive_correct, mastery_score,
    last_seen_at, next_review_at, ease_factor, review_interval_days, review_count
  ) VALUES (
    v_user, p_word_id, 1, 0, 0, 0, 0, now(), now(), 2.5, 0, 1
  )
  ON CONFLICT (user_id, word_id)
  DO UPDATE SET
    review_count = sketchfy_word_mastery.review_count + 1,
    consecutive_correct = CASE
      WHEN p_mark = 'easy' THEN GREATEST(0, sketchfy_word_mastery.consecutive_correct + 1)
      ELSE GREATEST(0, sketchfy_word_mastery.consecutive_correct - 1)
    END,
    mastery_score = CASE
      WHEN p_mark = 'easy' THEN LEAST(100, sketchfy_word_mastery.mastery_score + 4)
      WHEN p_mark = 'hard' THEN GREATEST(0, sketchfy_word_mastery.mastery_score - 4)
      ELSE sketchfy_word_mastery.mastery_score
    END,
    ease_factor = CASE
      WHEN p_mark = 'easy' THEN LEAST(3.0, sketchfy_word_mastery.ease_factor + 0.05)
      WHEN p_mark = 'hard' THEN GREATEST(1.3, sketchfy_word_mastery.ease_factor - 0.08)
      ELSE sketchfy_word_mastery.ease_factor
    END,
    review_interval_days = CASE
      WHEN p_mark = 'easy' THEN sketchfy_word_mastery.review_interval_days + 1
      WHEN p_mark = 'hard' THEN GREATEST(0, sketchfy_word_mastery.review_interval_days - 1)
      ELSE sketchfy_word_mastery.review_interval_days
    END,
    last_seen_at = now(),
    next_review_at = now() + make_interval(days => GREATEST(0, sketchfy_word_mastery.review_interval_days + CASE WHEN p_mark = 'easy' THEN 1 ELSE 0 END));

  v_event := CASE WHEN p_mark = 'easy' THEN 'marked_easy' ELSE 'marked_hard' END;
  INSERT INTO public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type)
    VALUES (v_user, p_room_id, p_round_id, p_word_id, v_event);

  RETURN 'ok';
END;
$$;

GRANT EXECUTE ON FUNCTION public.sketchfy_norm_text(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_norm_guess(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_learning_hint_stage(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_hint(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_record_learning_result(uuid, uuid, bigint, boolean, text, integer, integer, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_current_word(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_submit_guess(uuid, uuid, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_round_learning_summary(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_learning_dashboard(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_learning_progress_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_save_vocabulary(uuid, uuid, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_mark_word_difficulty(uuid, uuid, bigint, text) TO authenticated;

COMMIT;
