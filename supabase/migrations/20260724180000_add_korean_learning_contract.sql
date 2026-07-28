BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

ALTER TABLE public.sketchfy_rooms
  ADD COLUMN IF NOT EXISTS game_mode text NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS learning_level text NULL,
  ADD COLUMN IF NOT EXISTS allow_translation_answer boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS hint_mode text NOT NULL DEFAULT 'progressive';

ALTER TABLE public.sketchfy_rooms
  DROP CONSTRAINT IF EXISTS sketchfy_rooms_game_mode_check,
  DROP CONSTRAINT IF EXISTS sketchfy_rooms_learning_level_check,
  DROP CONSTRAINT IF EXISTS sketchfy_rooms_hint_mode_check;

ALTER TABLE public.sketchfy_rooms
  ADD CONSTRAINT sketchfy_rooms_game_mode_check
    CHECK (game_mode IN ('classic', 'korean_learning', 'korean_challenge')),
  ADD CONSTRAINT sketchfy_rooms_learning_level_check
    CHECK (learning_level IS NULL OR learning_level IN ('beginner', 'elementary', 'intermediate', 'advanced')),
  ADD CONSTRAINT sketchfy_rooms_hint_mode_check
    CHECK (hint_mode IN ('progressive'));

CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_game_mode ON public.sketchfy_rooms (game_mode);

ALTER TABLE public.sketchfy_profiles
  ADD COLUMN IF NOT EXISTS native_language text NOT NULL DEFAULT 'ko',
  ADD COLUMN IF NOT EXISTS learning_language text NULL,
  ADD COLUMN IF NOT EXISTS korean_level text NULL,
  ADD COLUMN IF NOT EXISTS daily_learning_goal integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS show_romanization boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_english_translation boolean NOT NULL DEFAULT true;

ALTER TABLE public.sketchfy_profiles
  DROP CONSTRAINT IF EXISTS sketchfy_profiles_native_language_check,
  DROP CONSTRAINT IF EXISTS sketchfy_profiles_learning_language_check,
  DROP CONSTRAINT IF EXISTS sketchfy_profiles_korean_level_check,
  DROP CONSTRAINT IF EXISTS sketchfy_profiles_daily_learning_goal_check;

ALTER TABLE public.sketchfy_profiles
  ADD CONSTRAINT sketchfy_profiles_native_language_check
    CHECK (char_length(native_language) BETWEEN 2 AND 10),
  ADD CONSTRAINT sketchfy_profiles_learning_language_check
    CHECK (learning_language IS NULL OR learning_language IN ('ko', 'en')),
  ADD CONSTRAINT sketchfy_profiles_korean_level_check
    CHECK (korean_level IS NULL OR korean_level IN ('beginner', 'elementary', 'intermediate', 'advanced')),
  ADD CONSTRAINT sketchfy_profiles_daily_learning_goal_check
    CHECK (daily_learning_goal BETWEEN 1 AND 200);

ALTER TABLE public.sketchfy_words
  ADD COLUMN IF NOT EXISTS romanization text,
  ADD COLUMN IF NOT EXISTS part_of_speech text,
  ADD COLUMN IF NOT EXISTS definition_ko text,
  ADD COLUMN IF NOT EXISTS definition_en text,
  ADD COLUMN IF NOT EXISTS example_ko text,
  ADD COLUMN IF NOT EXISTS example_en text,
  ADD COLUMN IF NOT EXISTS learning_level text NOT NULL DEFAULT 'beginner',
  ADD COLUMN IF NOT EXISTS topik_level text NULL,
  ADD COLUMN IF NOT EXISTS syllable_count integer,
  ADD COLUMN IF NOT EXISTS initial_consonants text,
  ADD COLUMN IF NOT EXISTS pronunciation_audio_url text NULL,
  ADD COLUMN IF NOT EXISTS learning_enabled boolean NOT NULL DEFAULT true;

ALTER TABLE public.sketchfy_words
  DROP CONSTRAINT IF EXISTS sketchfy_words_learning_level_check,
  DROP CONSTRAINT IF EXISTS sketchfy_words_syllable_count_check,
  DROP CONSTRAINT IF EXISTS sketchfy_words_learning_enabled_check;

ALTER TABLE public.sketchfy_words
  ADD CONSTRAINT sketchfy_words_learning_level_check
    CHECK (learning_level IN ('beginner', 'elementary', 'intermediate', 'advanced')),
  ADD CONSTRAINT sketchfy_words_syllable_count_check
    CHECK (syllable_count IS NULL OR syllable_count BETWEEN 1 AND 30),
  ADD CONSTRAINT sketchfy_words_learning_enabled_check
    CHECK (learning_enabled IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_sketchfy_words_learning_enabled ON public.sketchfy_words (learning_enabled, learning_level);

UPDATE public.sketchfy_words
SET
  learning_level = COALESCE(learning_level, 'beginner'),
  learning_enabled = COALESCE(learning_enabled, true),
  part_of_speech = COALESCE(NULLIF(btrim(part_of_speech), ''), 'noun'),
  definition_ko = COALESCE(NULLIF(btrim(definition_ko), ''), word_ko),
  definition_en = COALESCE(NULLIF(btrim(definition_en), ''), word_en),
  example_ko = COALESCE(NULLIF(btrim(example_ko), ''), word_ko || '를 사용해 문장을 만들 수 있어요.'),
  example_en = COALESCE(NULLIF(btrim(example_en), ''), 'Use "' || word_en || '" in a sentence.'),
  romanization = COALESCE(NULLIF(btrim(romanization), ''), ''),
  syllable_count = COALESCE(syllable_count, NULLIF(char_length(regexp_replace(word_ko, '[^가-힣]', '', 'g')), '')::integer),
  initial_consonants = COALESCE(NULLIF(btrim(initial_consonants), ''), word_ko)
WHERE word_ko IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.sketchfy_learning_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  room_id uuid NULL REFERENCES public.sketchfy_rooms(id) ON DELETE CASCADE,
  round_id uuid NULL REFERENCES public.sketchfy_rounds(id) ON DELETE CASCADE,
  word_id bigint NULL REFERENCES public.sketchfy_words(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  answer_language text NULL,
  response_ms integer NULL,
  was_correct boolean NULL,
  hint_stage integer NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sketchfy_learning_events
  DROP CONSTRAINT IF EXISTS sketchfy_learning_events_type_check;
ALTER TABLE public.sketchfy_learning_events
  ADD CONSTRAINT sketchfy_learning_events_type_check
    CHECK (event_type IN ('exposed', 'guessed_wrong', 'guessed_correct', 'round_completed', 'viewed_learning_card', 'saved_to_vocabulary', 'review_completed', 'marked_easy', 'marked_hard'));

CREATE INDEX IF NOT EXISTS idx_sketchfy_learning_events_user_created ON public.sketchfy_learning_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sketchfy_learning_events_room ON public.sketchfy_learning_events (room_id, created_at DESC);

ALTER TABLE public.sketchfy_learning_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sketchfy_learning_events_select ON public.sketchfy_learning_events;
DROP POLICY IF EXISTS sketchfy_learning_events_write ON public.sketchfy_learning_events;

CREATE POLICY sketchfy_learning_events_select
  ON public.sketchfy_learning_events
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY sketchfy_learning_events_write
  ON public.sketchfy_learning_events
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.sketchfy_word_mastery (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  word_id bigint NOT NULL REFERENCES public.sketchfy_words(id) ON DELETE CASCADE,
  exposure_count integer NOT NULL DEFAULT 0,
  correct_count integer NOT NULL DEFAULT 0,
  wrong_count integer NOT NULL DEFAULT 0,
  consecutive_correct integer NOT NULL DEFAULT 0,
  mastery_score numeric NOT NULL DEFAULT 0,
  last_seen_at timestamptz,
  next_review_at timestamptz,
  ease_factor numeric NOT NULL DEFAULT 2.5,
  review_interval_days integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, word_id)
);

ALTER TABLE public.sketchfy_word_mastery
  ADD COLUMN IF NOT EXISTS review_count integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_sketchfy_word_mastery_user ON public.sketchfy_word_mastery (user_id, next_review_at);
CREATE INDEX IF NOT EXISTS idx_sketchfy_word_mastery_mastery ON public.sketchfy_word_mastery (user_id, mastery_score DESC);

CREATE OR REPLACE FUNCTION public.sketchfy_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sketchfy_word_mastery_updated_at ON public.sketchfy_word_mastery;
CREATE TRIGGER trg_sketchfy_word_mastery_updated_at
  BEFORE UPDATE ON public.sketchfy_word_mastery
  FOR EACH ROW
  EXECUTE FUNCTION public.sketchfy_touch_updated_at();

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
  hint_stage integer,
  syllable_count integer,
  hint_text text,
  initial_consonants text,
  romanization text,
  definition_ko text,
  definition_en text,
  definition_hint text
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
    FROM public.sketchfy_room_members
    WHERE room_id = p_room_id AND user_id = v_user AND left_at IS NULL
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

  hint_stage := v_stage;
  syllable_count := v_word.syllable_count;
  initial_consonants := CASE WHEN v_stage >= 2 THEN v_word.initial_consonants ELSE NULL END;
  romanization := CASE WHEN v_stage >= 3 THEN COALESCE(v_word.romanization, '') ELSE NULL END;
  definition_ko := CASE WHEN v_stage >= 1 THEN v_word.definition_ko ELSE NULL END;
  definition_en := CASE WHEN v_stage >= 1 THEN v_word.definition_en ELSE NULL END;
  IF v_stage >= 1 THEN
    definition_hint := CASE
      WHEN v_room.show_english_translation THEN v_word.definition_en
      ELSE v_word.definition_ko
    END;
  ELSE
    definition_hint := NULL;
  END IF;
  hint_text := CASE
    WHEN v_stage >= 1 THEN COALESCE(v_word.syllable_count::text, '3') || ' letters' 
    ELSE NULL
  END;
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
  ) VALUES (
    v_user, p_room_id, p_round_id, p_word_id, p_event_type, p_answer_language, p_response_ms, p_is_correct, p_hint_stage, p_metadata
  );

  IF p_is_correct THEN
    INSERT INTO public.sketchfy_word_mastery (
      user_id, word_id, exposure_count, correct_count, wrong_count, consecutive_correct,
      mastery_score, last_seen_at, next_review_at, ease_factor, review_interval_days, review_count
    ) VALUES (
      v_user,
      p_word_id,
      1,
      1,
      0,
      1,
      10,
      now(),
      CASE
        WHEN p_hint_stage >= 2 THEN now() + INTERVAL '1 day'
        WHEN p_hint_stage >= 1 THEN now() + INTERVAL '12 hour'
        ELSE now() + INTERVAL '6 hour'
      END,
      2.6,
      1,
      1
    )
    ON CONFLICT (user_id, word_id)
    DO UPDATE SET
      exposure_count = sketchfy_word_mastery.exposure_count + 1,
      correct_count = sketchfy_word_mastery.correct_count + 1,
      consecutive_correct = sketchfy_word_mastery.consecutive_correct + 1,
      mastery_score = LEAST(100, sketchfy_word_mastery.mastery_score + (10 + p_response_ms / 100)),
      last_seen_at = now(),
      next_review_at = now() + (CASE
        WHEN sketchfy_word_mastery.consecutive_correct >= 3 THEN (sketchfy_word_mastery.review_interval_days + 1) * INTERVAL '1 day'
        WHEN p_hint_stage <= 1 THEN 1
        ELSE 2
      END),
      review_count = sketchfy_word_mastery.review_count + 1;
  ELSE
    INSERT INTO public.sketchfy_word_mastery (
      user_id, word_id, exposure_count, correct_count, wrong_count, consecutive_correct,
      mastery_score, last_seen_at, next_review_at, ease_factor, review_interval_days, review_count
    ) VALUES (
      v_user,
      p_word_id,
      1,
      0,
      1,
      0,
      0,
      now(),
      now() + INTERVAL '2 hour',
      2.3,
      0,
      1
    )
    ON CONFLICT (user_id, word_id)
    DO UPDATE SET
      exposure_count = sketchfy_word_mastery.exposure_count + 1,
      wrong_count = sketchfy_word_mastery.wrong_count + 1,
      consecutive_correct = 0,
      mastery_score = GREATEST(0, sketchfy_word_mastery.mastery_score - 5),
      last_seen_at = now(),
      next_review_at = now() + INTERVAL '2 hour',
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
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id AND m.user_id = v_user AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  SELECT * INTO v_round FROM public.sketchfy_rounds WHERE id = v_room.current_round_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  game_mode := v_room.game_mode;
  learning_level := v_word.learning_level;
  allow_translation_answer := COALESCE(v_room.allow_translation_answer, true);
  total := v_room.round_seconds;
  remaining := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int);

  word := CASE
    WHEN v_round.drawer_id = v_user THEN
      CASE WHEN v_lang = 'en' THEN COALESCE(v_word.word_en, v_word.word_ko)
           WHEN v_lang = 'ko' THEN COALESCE(v_word.word_ko, v_word.word_en)
           ELSE COALESCE(v_word.word_ko, v_word.word_en) END
    ELSE NULL
  END;

  word_ko := CASE WHEN v_round.drawer_id = v_user THEN v_word.word_ko ELSE NULL END;
  word_en := CASE WHEN v_round.drawer_id = v_user THEN v_word.word_en ELSE NULL END;
  hint := CASE
    WHEN v_room.game_mode = 'korean_learning' AND v_round.drawer_id <> v_user THEN COALESCE(v_word.hint, '학습 힌트를 확인하세요')
    ELSE v_word.hint
  END;
  category := v_room.category;

  hidden_length := NULLIF(char_length(regexp_replace(COALESCE(v_word.word_ko, v_word.word_en), '[^A-Za-z0-9가-힣]', '', 'g'), ''), '')::int;
  display_length := char_length(regexp_replace(COALESCE(v_word.word_ko, v_word.word_en), '[^A-Za-z0-9가-힣]', '', 'g');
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
  v_norm_answer_ko text;
  v_norm_answer_en text;
  v_score_delta integer := 0;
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

  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    is_correct := false;
    score_delta := 0;
    message := 'WORD_MISSING';
    RETURN NEXT;
    RETURN;
  END IF;

  v_norm_guess := public.sketchfy_norm_guess(p_guess);
  v_norm_answer_ko := public.sketchfy_norm_text(v_word.word_ko);
  v_norm_answer_en := public.sketchfy_norm_text(v_word.word_en);

  IF (
    EXISTS (
      SELECT 1 FROM public.sketchfy_messages
      WHERE room_id = p_room_id AND round_id = p_round_id AND user_id = v_user AND type = 'correct' AND is_correct
    )
  ) THEN
    is_correct := false;
    score_delta := 0;
    message := 'ALREADY_SOLVED';
    RETURN NEXT;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.sketchfy_messages
    WHERE room_id = p_room_id
      AND round_id = p_round_id
      AND user_id = v_user
      AND type = 'guess'
      AND now() - created_at < INTERVAL '500 milliseconds'
  ) THEN
    is_correct := false;
    score_delta := 0;
    message := 'TOO_FAST';
    RETURN NEXT;
    RETURN;
  END IF;

  IF (
      v_room.game_mode = 'korean_challenge'
      AND v_norm_guess = v_norm_answer_ko
    )
    OR (
      v_room.game_mode = 'korean_learning'
      AND (
        v_norm_guess = v_norm_answer_ko
        OR (COALESCE(v_room.allow_translation_answer, true) AND v_norm_guess = v_norm_answer_en)
      )
    )
    OR (
      v_room.game_mode = 'classic'
      AND (
        (coalesce(lower(p_language), 'global') = 'en' AND v_norm_guess = v_norm_answer_en)
        OR (coalesce(lower(p_language), 'global') = 'ko' AND v_norm_guess = v_norm_answer_ko)
        OR (coalesce(lower(p_language), 'global') = 'global' AND (v_norm_guess = v_norm_answer_ko OR v_norm_guess = v_norm_answer_en))
      )
    )
  THEN
    SELECT coalesce(sum(CASE WHEN m.left_at IS NULL AND m.user_id <> v_round.drawer_id THEN 1 ELSE 0 END), 0)
      INTO v_total_players
      FROM public.sketchfy_room_members m
      WHERE m.room_id = p_room_id;
    SELECT count(*) INTO v_correct_count
      FROM public.sketchfy_messages
      WHERE room_id = p_room_id AND round_id = p_round_id AND type = 'correct' AND is_correct;

    v_elapsed := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::integer);
    v_score_delta := 100 + LEAST(100, (v_elapsed::numeric / NULLIF(v_room.round_seconds, 0)) * 100)::int;
    v_score_delta := v_score_delta + GREATEST(0, (v_total_players - v_correct_count - 1)) * 10;

    UPDATE public.sketchfy_room_members
      SET score = score + v_score_delta
      WHERE room_id = p_room_id AND user_id = v_user;

    UPDATE public.sketchfy_room_members
      SET score = score + 20
      WHERE room_id = p_room_id AND user_id = v_room.current_drawer_id;

    INSERT INTO public.sketchfy_messages (room_id, round_id, type, content, is_correct)
      VALUES (p_room_id, p_round_id, 'correct', 'correct', true);

    INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
      VALUES (
        p_room_id, p_round_id, v_user, 'system',
        COALESCE((SELECT nickname FROM public.sketchfy_profiles WHERE id = v_user), 'Player') || '님이 정답을 맞혔습니다.',
        true
      );

    PERFORM public.sketchfy_record_learning_result(
      p_room_id, p_round_id, v_round.word_id, true, coalesce(lower(p_language), 'global'),
      GREATEST(0, v_round.ends_at - now()::timestamp)::int, coalesce(p_hint_stage, public.sketchfy_learning_hint_stage(v_room.round_seconds, GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int)),
      'guessed_correct', '{}'::jsonb
    );

    IF v_correct_count + 1 >= (v_total_players - 1) THEN
      UPDATE public.sketchfy_rounds SET status='finished', ended_at = now() WHERE id = p_round_id;
      INSERT INTO public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type, answer_language, was_correct, hint_stage, metadata)
        SELECT v_user, p_room_id, p_round_id, v_round.word_id, 'round_completed', coalesce(lower(p_language), 'global'), true, coalesce(p_hint_stage, 0), '{}'::jsonb;
    END IF;

    is_correct := true;
    score_delta := v_score_delta;
    message := 'CORRECT';
    RETURN NEXT;
    RETURN;
  END IF;

  INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
    VALUES (p_room_id, p_round_id, v_user, 'guess', left(trim(p_guess), 100), false);

  PERFORM public.sketchfy_record_learning_result(
    p_room_id, p_round_id, v_round.word_id, false, coalesce(lower(p_language), 'global'),
    GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int), coalesce(p_hint_stage, 0),
    'guessed_wrong', '{}'::jsonb
  );

  is_correct := false;
  score_delta := 0;
  message := 'WRONG';
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_learning_progress(p_user_id uuid DEFAULT NULL)
RETURNS TABLE (
  learned_count bigint,
  mastered_count bigint,
  review_due_count bigint,
  recent_accuracy numeric,
  current_streak integer,
  total_sessions integer
)
LANGUAGE sql STABLE
AS $$
  SELECT
    COUNT(*)::bigint AS learned_count,
    COUNT(*) FILTER (WHERE mastery_score >= 70)::bigint AS mastered_count,
    COUNT(*) FILTER (WHERE next_review_at <= now())::bigint AS review_due_count,
    COALESCE((SUM(CASE WHEN was_correct THEN 1 ELSE 0 END)::numeric / NULLIF(COUNT(*), 0)) * 100, 0)::numeric AS recent_accuracy,
    COALESCE(MAX(wrong_count), 0)::integer AS current_streak,
    COALESCE(MAX(exposure_count), 0)::integer AS total_sessions
  FROM public.sketchfy_word_mastery
  WHERE user_id = COALESCE(p_user_id, auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_review_words(p_limit integer DEFAULT 10)
RETURNS TABLE (
  word_id bigint,
  word_ko text,
  word_en text,
  learning_level text,
  mastery_score numeric,
  next_review_at timestamptz
)
LANGUAGE sql STABLE
AS $$
  SELECT
    m.word_id,
    w.word_ko,
    w.word_en,
    w.learning_level,
    m.mastery_score,
    m.next_review_at
  FROM public.sketchfy_word_mastery m
  JOIN public.sketchfy_words w ON w.id = m.word_id
  WHERE m.user_id = auth.uid()
    AND (m.next_review_at IS NULL OR m.next_review_at <= now())
  ORDER BY COALESCE(m.next_review_at, now()), m.mastery_score ASC NULLS FIRST
  LIMIT COALESCE(NULLIF(p_limit, 0), 10);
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
  IF NOT FOUND OR v_room.game_mode = 'classic' THEN
    RETURN;
  END IF;

  SELECT * INTO v_round
    FROM public.sketchfy_rounds
    WHERE id = COALESCE(p_round_id, v_room.current_round_id);
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sketchfy_learning_events
    WHERE room_id = p_room_id AND round_id = v_round.id AND user_id = v_user
  ) THEN
    PERFORM public.sketchfy_record_learning_result(p_room_id, v_round.id, v_word.id, false, 'global', NULL, NULL, 'viewed_learning_card', '{}'::jsonb);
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
  hint_mode := v_room.hint_mode;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_learning_category_stats(p_user_id uuid DEFAULT NULL)
RETURNS TABLE (
  category text,
  solved bigint,
  total bigint
)
LANGUAGE sql STABLE
AS $$
  SELECT
    w.category,
    COUNT(*) FILTER (WHERE m.correct_count > 0) AS solved,
    COUNT(*) AS total
  FROM public.sketchfy_word_mastery m
  JOIN public.sketchfy_words w ON w.id = m.word_id
  WHERE m.user_id = COALESCE(p_user_id, auth.uid())
  GROUP BY w.category;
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
BEGIN
  RETURN QUERY
  SELECT
    COUNT(*) FILTER (WHERE user_id = COALESCE(p_user_id, auth.uid())),
    COALESCE((SELECT daily_learning_goal FROM public.sketchfy_profiles WHERE id = COALESCE(p_user_id, auth.uid())), 10),
    COUNT(*) FILTER (WHERE user_id = COALESCE(p_user_id, auth.uid()) AND created_at >= date_trunc('day', now())),
    0::integer,
    COALESCE(
      SUM((metadata->>'was_correct')::int) FILTER (WHERE event_type IN ('guessed_wrong', 'guessed_correct')) / NULLIF(COUNT(*), 0) * 100,
      0
    )
  FROM public.sketchfy_learning_events
  WHERE user_id = COALESCE(p_user_id, auth.uid());
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_learning_progress_summary(p_user_id uuid DEFAULT NULL)
RETURNS TABLE (label text, value text)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
    SELECT '학습 진도', COALESCE((SELECT COUNT(*)::text FROM public.sketchfy_word_mastery WHERE user_id = COALESCE(p_user_id, auth.uid()) AND mastery_score >= 70), '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_record_learning_summary(p_user_id uuid, p_room_id uuid, p_round_id uuid, p_word_id bigint, p_mark text)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_user uuid := COALESCE(p_user_id, auth.uid());
BEGIN
  INSERT INTO public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type, metadata)
  VALUES (v_user, p_room_id, p_round_id, p_word_id, CASE
    WHEN p_mark = 'saved' THEN 'saved_to_vocabulary'
    WHEN p_mark = 'hard' THEN 'marked_hard'
    WHEN p_mark = 'easy' THEN 'marked_easy'
    ELSE 'review_completed'
  END, '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_learning_summary_events(p_user_id uuid DEFAULT NULL)
RETURNS TABLE (event_type text, count bigint)
LANGUAGE sql STABLE
AS $$
  SELECT event_type, COUNT(*)::bigint
  FROM public.sketchfy_learning_events
  WHERE user_id = COALESCE(p_user_id, auth.uid())
  GROUP BY event_type;
$$;

GRANT SELECT ON public.sketchfy_learning_events TO authenticated;
GRANT SELECT ON public.sketchfy_word_mastery TO authenticated;
GRANT SELECT ON public.sketchfy_learning_dashboard TO authenticated;

GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_hint(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_record_learning_result(uuid, uuid, bigint, boolean, text, integer, integer, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_progress(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_review_words(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_round_learning_summary(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_learning_category_stats(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_learning_dashboard(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_learning_progress_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_record_learning_summary(uuid, uuid, uuid, bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_summary_events(uuid) TO authenticated;

ALTER TABLE public.sketchfy_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sketchfy_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sketchfy_words ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sketchfy_learning_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sketchfy_word_mastery ENABLE ROW LEVEL SECURITY;

COMMIT;
