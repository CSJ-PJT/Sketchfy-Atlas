BEGIN;

CREATE TABLE IF NOT EXISTS public.sketchfy_learning_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  support_locale text NOT NULL CHECK (support_locale IN ('ko', 'en', 'ja', 'zh-CN', 'es')),
  word_ids bigint[] NOT NULL CHECK (cardinality(word_ids) = 5),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'expired')),
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 minutes'),
  completed_at timestamptz
);

ALTER TABLE public.sketchfy_learning_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sketchfy_learning_sessions FROM anon, authenticated;

CREATE INDEX IF NOT EXISTS sketchfy_learning_sessions_user_active_idx
  ON public.sketchfy_learning_sessions (user_id, status, expires_at DESC);

CREATE OR REPLACE FUNCTION public.sketchfy_start_learning_session(p_support_locale text)
RETURNS TABLE (
  session_id uuid,
  word_id bigint,
  word_ko text,
  support_locale text,
  support_meaning text,
  support_definition text,
  localized_example text,
  korean_romanization text,
  localized_reading text,
  category text,
  part_of_speech text,
  syllable_count integer,
  initial_consonants text,
  example_ko text,
  is_review boolean,
  next_review_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_locale text := lower(coalesce(p_support_locale, ''));
  v_session uuid;
  v_word_ids bigint[];
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF v_locale NOT IN ('ko', 'en', 'ja', 'zh-cn', 'es') THEN RAISE EXCEPTION 'INVALID_SUPPORT_LOCALE'; END IF;
  IF v_locale = 'zh-cn' THEN v_locale := 'zh-CN'; END IF;

  SELECT array_agg(source.word_id ORDER BY source.word_id)
    INTO v_word_ids
  FROM public.sketchfy_get_learning_session_words(v_locale, 5) source;
  IF cardinality(v_word_ids) <> 5 THEN RAISE EXCEPTION 'REVIEWED_CONTENT_NOT_READY'; END IF;

  INSERT INTO public.sketchfy_learning_sessions (user_id, support_locale, word_ids)
  VALUES (v_user, v_locale, v_word_ids)
  RETURNING id INTO v_session;

  RETURN QUERY
  SELECT
    v_session,
    w.id,
    w.word_ko,
    v_locale,
    CASE WHEN v_locale = 'ko' THEN tr.definition ELSE tr.translation_text END,
    tr.definition,
    tr.example,
    w.romanization,
    tr.reading,
    w.category,
    w.part_of_speech,
    w.syllable_count,
    w.initial_consonants,
    w.example_ko,
    COALESCE(m.next_review_at <= now(), false),
    m.next_review_at
  FROM public.sketchfy_words w
  JOIN public.sketchfy_word_translations tr
    ON tr.word_id = w.id AND tr.locale = v_locale AND tr.review_status = 'approved'
  LEFT JOIN public.sketchfy_word_mastery m
    ON m.word_id = w.id AND m.user_id = v_user
  WHERE w.id = ANY(v_word_ids)
  ORDER BY COALESCE(m.next_review_at <= now(), false) DESC, m.next_review_at NULLS LAST, w.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_complete_learning_session(
  p_session_id uuid,
  p_support_locale text,
  p_attempts jsonb
)
RETURNS TABLE (
  completed_activities integer,
  correct_activities integer,
  incorrect_activities integer,
  hinted_activities integer,
  unique_words integer,
  remembered_word_ids bigint[],
  review_word_ids bigint[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_locale text := lower(coalesce(p_support_locale, ''));
  v_session_words bigint[];
  v_attempt_words bigint[];
  v_item jsonb;
  v_word_id bigint;
  v_type text;
  v_answer text;
  v_hint_stage integer;
  v_response_ms integer;
  v_revealed boolean;
  v_expected text;
  v_correct boolean;
  v_attempt_results jsonb := '[]'::jsonb;
  v_last_core_correct boolean;
  v_has_core_recall boolean;
  v_word_correct_count integer;
  v_word_wrong_count integer;
  v_word_hint_count integer;
  v_word_revealed boolean;
  v_needs_review boolean;
  v_remembered boolean;
  v_old_consecutive integer;
  v_next_review timestamptz;
  v_state text;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_session_id IS NULL THEN RAISE EXCEPTION 'INVALID_SESSION'; END IF;
  IF v_locale NOT IN ('ko', 'en', 'ja', 'zh-cn', 'es') THEN RAISE EXCEPTION 'INVALID_SUPPORT_LOCALE'; END IF;
  IF v_locale = 'zh-cn' THEN v_locale := 'zh-CN'; END IF;
  IF jsonb_typeof(p_attempts) <> 'array' OR jsonb_array_length(p_attempts) NOT BETWEEN 6 AND 8 THEN
    RAISE EXCEPTION 'INVALID_SESSION_ACTIVITY_COUNT';
  END IF;

  SELECT word_ids INTO v_session_words
  FROM public.sketchfy_learning_sessions
  WHERE id = p_session_id
    AND user_id = v_user
    AND support_locale = v_locale
    AND status = 'active'
    AND expires_at > now()
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_OR_EXPIRED_LESSON_SESSION'; END IF;

  SELECT array_agg(DISTINCT NULLIF(entry->>'word_id', '')::bigint ORDER BY NULLIF(entry->>'word_id', '')::bigint)
    INTO v_attempt_words
  FROM jsonb_array_elements(p_attempts) entry;
  IF v_attempt_words IS DISTINCT FROM v_session_words THEN RAISE EXCEPTION 'LESSON_SESSION_WORD_MISMATCH'; END IF;

  completed_activities := jsonb_array_length(p_attempts);
  correct_activities := 0;
  hinted_activities := 0;
  remembered_word_ids := ARRAY[]::bigint[];
  review_word_ids := ARRAY[]::bigint[];

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_attempts)
  LOOP
    v_word_id := NULLIF(v_item->>'word_id', '')::bigint;
    v_type := lower(coalesce(v_item->>'activity_type', ''));
    v_answer := coalesce(v_item->>'answer', '');
    v_hint_stage := least(6, greatest(0, coalesce(NULLIF(v_item->>'hint_stage', '')::integer, 0)));
    v_response_ms := least(600000, greatest(0, coalesce(NULLIF(v_item->>'response_ms', '')::integer, 0)));
    v_revealed := coalesce(NULLIF(v_item->>'revealed', '')::boolean, false);
    IF v_word_id IS NULL OR v_type NOT IN ('meaning', 'syllables', 'typing', 'sentence') THEN RAISE EXCEPTION 'INVALID_LESSON_ACTIVITY'; END IF;

    SELECT CASE WHEN v_locale = 'ko' THEN tr.definition ELSE tr.translation_text END
      INTO v_expected
    FROM public.sketchfy_words w
    JOIN public.sketchfy_word_translations tr ON tr.word_id = w.id AND tr.locale = v_locale AND tr.review_status = 'approved'
    WHERE w.id = v_word_id AND w.enabled AND w.learning_enabled
      AND NULLIF(btrim(w.learning_sense_key), '') IS NOT NULL
      AND NULLIF(btrim(w.category), '') IS NOT NULL
      AND NULLIF(btrim(w.difficulty), '') IS NOT NULL
      AND NULLIF(btrim(w.part_of_speech), '') IS NOT NULL
      AND NULLIF(btrim(w.romanization), '') IS NOT NULL
      AND NULLIF(btrim(w.definition_ko), '') IS NOT NULL
      AND NULLIF(btrim(w.example_ko), '') IS NOT NULL
      AND NULLIF(btrim(tr.translation_text), '') IS NOT NULL
      AND NULLIF(btrim(tr.definition), '') IS NOT NULL
      AND NULLIF(btrim(tr.example), '') IS NOT NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'WORD_NOT_LESSON_ELIGIBLE'; END IF;

    IF v_type = 'meaning' THEN
      v_correct := public.sketchfy_norm_multilingual_guess(v_answer) = public.sketchfy_norm_multilingual_guess(v_expected);
    ELSE
      SELECT public.sketchfy_norm_multilingual_guess(v_answer) = public.sketchfy_norm_multilingual_guess(word_ko)
        INTO v_correct FROM public.sketchfy_words WHERE id = v_word_id;
    END IF;
    IF v_revealed THEN v_correct := false; END IF;

    INSERT INTO public.sketchfy_learning_events (user_id, word_id, event_type, answer_language, response_ms, was_correct, hint_stage, metadata)
    VALUES (v_user, v_word_id, 'lesson_answered', v_locale, v_response_ms, v_correct, v_hint_stage,
      jsonb_build_object('session_id', p_session_id, 'activity_type', v_type, 'direct_input', v_type IN ('typing', 'sentence'), 'revealed', v_revealed));
    v_attempt_results := v_attempt_results || jsonb_build_array(jsonb_build_object('word_id', v_word_id, 'activity_type', v_type, 'correct', v_correct, 'hint_stage', v_hint_stage, 'revealed', v_revealed));
    IF v_correct THEN correct_activities := correct_activities + 1; END IF;
    IF v_hint_stage > 0 THEN hinted_activities := hinted_activities + 1; END IF;
  END LOOP;

  unique_words := cardinality(v_attempt_words);
  FOR v_word_id IN SELECT unnest(v_session_words)
  LOOP
    SELECT count(*) FILTER (WHERE (entry->>'correct')::boolean), count(*) FILTER (WHERE NOT (entry->>'correct')::boolean), count(*) FILTER (WHERE (entry->>'hint_stage')::integer > 0), COALESCE(bool_or((entry->>'revealed')::boolean), false)
      INTO v_word_correct_count, v_word_wrong_count, v_word_hint_count, v_word_revealed
    FROM jsonb_array_elements(v_attempt_results) entry WHERE (entry->>'word_id')::bigint = v_word_id;
    SELECT (entry->>'correct')::boolean INTO v_last_core_correct
    FROM jsonb_array_elements(v_attempt_results) WITH ORDINALITY entries(entry, ordinal)
    WHERE (entry->>'word_id')::bigint = v_word_id AND entry->>'activity_type' IN ('typing', 'sentence')
    ORDER BY ordinal DESC LIMIT 1;
    v_has_core_recall := FOUND;
    IF NOT v_has_core_recall THEN RAISE EXCEPTION 'CORE_RECALL_REQUIRED'; END IF;
    v_needs_review := v_word_revealed OR v_word_wrong_count > 0 OR v_word_hint_count >= 2 OR NOT v_last_core_correct;
    v_remembered := NOT v_needs_review AND v_word_correct_count > 0 AND v_last_core_correct;
    SELECT COALESCE(consecutive_correct, 0) INTO v_old_consecutive FROM public.sketchfy_word_mastery WHERE user_id = v_user AND word_id = v_word_id FOR UPDATE;
    v_old_consecutive := COALESCE(v_old_consecutive, 0);
    IF v_needs_review THEN v_next_review := now() + interval '10 minutes'; v_state := 'review';
    ELSIF v_word_hint_count > 0 THEN v_next_review := now() + interval '1 day'; v_state := 'learning';
    ELSIF v_old_consecutive >= 2 THEN v_next_review := now() + interval '30 days'; v_state := 'mastered';
    ELSIF v_old_consecutive >= 1 THEN v_next_review := now() + interval '14 days'; v_state := 'learning';
    ELSE v_next_review := now() + interval '7 days'; v_state := 'learning'; END IF;

    INSERT INTO public.sketchfy_word_mastery (user_id, word_id, exposure_count, correct_count, wrong_count, consecutive_correct, mastery_score, last_seen_at, next_review_at, ease_factor, review_interval_days, review_count)
    VALUES (v_user, v_word_id, 1, CASE WHEN v_remembered THEN 1 ELSE 0 END, CASE WHEN v_needs_review THEN 1 ELSE 0 END, CASE WHEN v_remembered THEN 1 ELSE 0 END, CASE WHEN v_needs_review THEN 0 WHEN v_word_hint_count > 0 THEN 8 ELSE 20 END, now(), v_next_review, CASE WHEN v_needs_review THEN 2.3 ELSE 2.5 END, CASE WHEN v_needs_review THEN 0 WHEN v_word_hint_count > 0 THEN 1 WHEN v_old_consecutive >= 2 THEN 30 WHEN v_old_consecutive >= 1 THEN 14 ELSE 7 END, 1)
    ON CONFLICT (user_id, word_id) DO UPDATE SET
      exposure_count = public.sketchfy_word_mastery.exposure_count + 1,
      correct_count = public.sketchfy_word_mastery.correct_count + CASE WHEN v_remembered THEN 1 ELSE 0 END,
      wrong_count = public.sketchfy_word_mastery.wrong_count + CASE WHEN v_needs_review THEN 1 ELSE 0 END,
      consecutive_correct = CASE WHEN v_needs_review THEN 0 ELSE public.sketchfy_word_mastery.consecutive_correct + 1 END,
      mastery_score = CASE WHEN v_needs_review THEN GREATEST(0, public.sketchfy_word_mastery.mastery_score - 8) WHEN v_word_hint_count > 0 THEN LEAST(100, public.sketchfy_word_mastery.mastery_score + 8) ELSE LEAST(100, public.sketchfy_word_mastery.mastery_score + 20) END,
      last_seen_at = now(), next_review_at = v_next_review,
      ease_factor = CASE WHEN v_needs_review THEN GREATEST(1.3, public.sketchfy_word_mastery.ease_factor - 0.08) ELSE LEAST(3.0, public.sketchfy_word_mastery.ease_factor + 0.05) END,
      review_interval_days = CASE WHEN v_needs_review THEN 0 WHEN v_word_hint_count > 0 THEN 1 WHEN public.sketchfy_word_mastery.consecutive_correct >= 2 THEN 30 WHEN public.sketchfy_word_mastery.consecutive_correct >= 1 THEN 14 ELSE 7 END,
      review_count = public.sketchfy_word_mastery.review_count + 1, updated_at = now();
    IF v_remembered THEN remembered_word_ids := array_append(remembered_word_ids, v_word_id); ELSE review_word_ids := array_append(review_word_ids, v_word_id); END IF;
  END LOOP;

  incorrect_activities := completed_activities - correct_activities;
  INSERT INTO public.sketchfy_learning_events (user_id, event_type, answer_language, metadata)
  VALUES (v_user, 'lesson_session_completed', v_locale, jsonb_build_object('session_id', p_session_id, 'completed_activities', completed_activities, 'correct_activities', correct_activities, 'hinted_activities', hinted_activities, 'unique_words', unique_words, 'remembered_word_ids', remembered_word_ids, 'review_word_ids', review_word_ids));
  UPDATE public.sketchfy_learning_sessions SET status = 'completed', completed_at = now() WHERE id = p_session_id;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.sketchfy_start_learning_session(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sketchfy_start_learning_session(text) TO authenticated;
REVOKE ALL ON FUNCTION public.sketchfy_complete_learning_session(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sketchfy_complete_learning_session(uuid, text, jsonb) TO authenticated;

COMMIT;
