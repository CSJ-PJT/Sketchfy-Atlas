BEGIN;

-- Korean Learning must only serve reviewed, sense-specific content.  The
-- existing room learning contract stays intact; these RPCs are for the
-- independent lesson route only.

ALTER TABLE public.sketchfy_words
  ADD COLUMN IF NOT EXISTS learning_sense_key text;

CREATE TABLE IF NOT EXISTS public.sketchfy_word_answer_aliases (
  word_id bigint NOT NULL REFERENCES public.sketchfy_words(id) ON DELETE CASCADE,
  locale text NOT NULL CHECK (locale IN ('en', 'ja', 'zh-CN', 'es')),
  answer text NOT NULL CHECK (char_length(btrim(answer)) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (word_id, locale, answer)
);

ALTER TABLE public.sketchfy_word_answer_aliases ENABLE ROW LEVEL SECURITY;

-- Curated, unambiguous seed content.  These are intentionally the only words
-- eligible for the relaunched lesson until additional content passes the same
-- review fields below.
WITH content (word_ko, word_en, sense_key, romanization, definition_ko, definition_en, example_ko, example_en) AS (
  VALUES
    ('거리', 'distance', 'distance', 'geori', '두 지점 사이의 떨어진 길이.', 'The length of space between two points.', '집에서 학교까지 거리가 멀어요.', 'The distance from home to school is far.'),
    ('국수', 'noodles', 'noodles', 'guksu', '밀가루 반죽을 가늘게 뽑아 만든 음식.', 'Thin noodles made from flour dough.', '점심으로 국수를 먹었어요.', 'I ate noodles for lunch.'),
    ('관습', 'custom', 'custom', 'gwanseup', '오랫동안 이어져 온 생활 방식이나 사회적 습관.', 'A long-established social or cultural practice.', '설날에는 여러 전통 관습이 있어요.', 'There are many traditional customs on Lunar New Year.'),
    ('그날', 'that day', 'that_day', 'geunal', '말하는 때에 특별히 가리키는 날.', 'The particular day being talked about.', '그날은 비가 왔어요.', 'It rained that day.'),
    ('도자기', 'pottery', 'pottery', 'dojagi', '흙을 빚어 구워 만든 그릇이나 물건.', 'Objects made by shaping and firing clay.', '박물관에서 오래된 도자기를 봤어요.', 'I saw old pottery at the museum.'),
    ('눈', 'snow', 'snow', 'nun', '하늘에서 내리는 하얀 얼음 결정.', 'White ice crystals that fall from the sky.', '겨울에는 눈이 와요.', 'It snows in winter.')
)
UPDATE public.sketchfy_words w
SET word_en = c.word_en,
    learning_sense_key = c.sense_key,
    romanization = c.romanization,
    definition_ko = c.definition_ko,
    definition_en = c.definition_en,
    example_ko = c.example_ko,
    example_en = c.example_en,
    learning_enabled = true
FROM content c
WHERE w.word_ko = c.word_ko;

WITH translations (word_ko, locale, translation_text, reading, romanization, definition, example) AS (
  VALUES
    ('거리', 'ko', '거리', '거리', 'geori', '두 지점 사이의 떨어진 길이.', '집에서 학교까지 거리가 멀어요.'),
    ('거리', 'en', 'distance', NULL, 'geori', 'The length of space between two points.', 'The distance from home to school is far.'),
    ('거리', 'ja', '距離', 'きょり', 'geori', '二つの地点の間の隔たり。', '家から学校までの距離は遠いです。'),
    ('거리', 'zh-CN', '距离', NULL, 'geori', '两点之间相隔的长度。', '从家到学校的距离很远。'),
    ('거리', 'es', 'distancia', NULL, 'geori', 'Longitud que separa dos puntos.', 'La distancia de casa a la escuela es larga.'),

    ('국수', 'ko', '국수', '국수', 'guksu', '밀가루 반죽을 가늘게 뽑아 만든 음식.', '점심으로 국수를 먹었어요.'),
    ('국수', 'en', 'noodles', NULL, 'guksu', 'Thin noodles made from flour dough.', 'I ate noodles for lunch.'),
    ('국수', 'ja', '麺', 'めん', 'guksu', '小麦粉などで作る細長い食べ物。', '昼ごはんに麺を食べました。'),
    ('국수', 'zh-CN', '面条', NULL, 'guksu', '用面粉等制成的细长面食。', '午饭吃了面条。'),
    ('국수', 'es', 'fideos', NULL, 'guksu', 'Alimento de tiras finas hecho con masa de harina.', 'Comí fideos para el almuerzo.'),

    ('관습', 'ko', '관습', '관습', 'gwanseup', '오랫동안 이어져 온 생활 방식이나 사회적 습관.', '설날에는 여러 전통 관습이 있어요.'),
    ('관습', 'en', 'custom', NULL, 'gwanseup', 'A long-established social or cultural practice.', 'There are many traditional customs on Lunar New Year.'),
    ('관습', 'ja', '習慣', 'しゅうかん', 'gwanseup', '長い間受け継がれてきた生活のしかたや社会的な慣行。', '旧正月には多くの伝統的な習慣があります。'),
    ('관습', 'zh-CN', '习俗', NULL, 'gwanseup', '长期沿袭的生活方式或社会习惯。', '春节有许多传统习俗。'),
    ('관습', 'es', 'costumbre', NULL, 'gwanseup', 'Práctica social o cultural mantenida durante mucho tiempo.', 'En el Año Nuevo Lunar hay muchas costumbres tradicionales.'),

    ('그날', 'ko', '그날', '그날', 'geunal', '말하는 때에 특별히 가리키는 날.', '그날은 비가 왔어요.'),
    ('그날', 'en', 'that day', NULL, 'geunal', 'The particular day being talked about.', 'It rained that day.'),
    ('그날', 'ja', 'その日', 'そのひ', 'geunal', '話している場面で特に指している日。', 'その日は雨が降りました。'),
    ('그날', 'zh-CN', '那天', NULL, 'geunal', '谈话中所特指的那一天。', '那天下雨了。'),
    ('그날', 'es', 'ese día', NULL, 'geunal', 'El día concreto del que se está hablando.', 'Ese día llovió.'),

    ('도자기', 'ko', '도자기', '도자기', 'dojagi', '흙을 빚어 구워 만든 그릇이나 물건.', '박물관에서 오래된 도자기를 봤어요.'),
    ('도자기', 'en', 'pottery', NULL, 'dojagi', 'Objects made by shaping and firing clay.', 'I saw old pottery at the museum.'),
    ('도자기', 'ja', '陶磁器', 'とうじき', 'dojagi', '土を形作って焼いた器や品物。', '博物館で古い陶磁器を見ました。'),
    ('도자기', 'zh-CN', '陶瓷', NULL, 'dojagi', '用黏土塑形并烧制成的器物。', '我在博物馆看到了古老的陶瓷。'),
    ('도자기', 'es', 'cerámica', NULL, 'dojagi', 'Objeto hecho al moldear y cocer arcilla.', 'Vi cerámica antigua en el museo.'),

    ('눈', 'ko', '눈', '눈', 'nun', '하늘에서 내리는 하얀 얼음 결정.', '겨울에는 눈이 와요.'),
    ('눈', 'en', 'snow', NULL, 'nun', 'White ice crystals that fall from the sky.', 'It snows in winter.'),
    ('눈', 'ja', '雪', 'ゆき', 'nun', '空から降る白い氷の結晶。', '冬には雪が降ります。'),
    ('눈', 'zh-CN', '雪', NULL, 'nun', '从天空落下的白色冰晶。', '冬天会下雪。'),
    ('눈', 'es', 'nieve', NULL, 'nun', 'Cristales blancos de hielo que caen del cielo.', 'En invierno nieva.')
)
INSERT INTO public.sketchfy_word_translations (
  word_id, locale, translation_text, reading, romanization, definition, example, review_status
)
SELECT w.id, tr.locale, tr.translation_text, tr.reading, tr.romanization, tr.definition, tr.example, 'approved'
FROM translations tr
JOIN public.sketchfy_words w ON w.word_ko = tr.word_ko
ON CONFLICT (word_id, locale) DO UPDATE
SET translation_text = EXCLUDED.translation_text,
    reading = EXCLUDED.reading,
    romanization = EXCLUDED.romanization,
    definition = EXCLUDED.definition,
    example = EXCLUDED.example,
    review_status = 'approved',
    updated_at = now();

-- "눈" is seeded as the weather sense for Learning, but Classic accepts the
-- approved foreign-language answers for its eye sense as well.  This is an
-- explicit answer-alias contract, not a fuzzy or unrestricted translation.
WITH aliases (locale, answer) AS (
  VALUES
    ('en', 'eye'), ('en', 'eyes'),
    ('ja', '目'), ('ja', 'め'), ('ja', '眼'), ('ja', 'まなこ'),
    ('zh-CN', '眼'), ('zh-CN', '眼睛'),
    ('es', 'ojo'), ('es', 'ojos')
)
INSERT INTO public.sketchfy_word_answer_aliases (word_id, locale, answer)
SELECT w.id, a.locale, a.answer
FROM aliases a
JOIN public.sketchfy_words w ON w.word_ko = '눈'
ON CONFLICT (word_id, locale, answer) DO NOTHING;

CREATE OR REPLACE FUNCTION public.sketchfy_get_learning_session_words(
  p_support_locale text,
  p_limit integer DEFAULT 5
)
RETURNS TABLE (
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
  v_limit integer := least(5, greatest(1, coalesce(p_limit, 5)));
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  IF v_locale NOT IN ('ko', 'en', 'ja', 'zh-cn', 'es') THEN
    RAISE EXCEPTION 'INVALID_SUPPORT_LOCALE';
  END IF;
  IF v_locale = 'zh-cn' THEN v_locale := 'zh-CN'; END IF;

  RETURN QUERY
  WITH ready AS (
    SELECT
      w.id AS ready_word_id,
      w.word_ko AS ready_word_ko,
      v_locale AS ready_locale,
      CASE WHEN v_locale = 'ko' THEN tr.definition ELSE tr.translation_text END AS ready_meaning,
      tr.definition AS ready_definition,
      tr.example AS ready_example,
      w.romanization AS ready_romanization,
      tr.reading AS ready_reading,
      w.category AS ready_category,
      w.part_of_speech AS ready_pos,
      w.syllable_count AS ready_syllable_count,
      w.initial_consonants AS ready_initials,
      w.example_ko AS ready_example_ko,
      m.next_review_at AS ready_next_review_at,
      COALESCE(m.next_review_at <= now(), false) AS ready_is_review,
      m.word_id IS NULL AS ready_is_new
    FROM public.sketchfy_words w
    JOIN public.sketchfy_word_translations tr
      ON tr.word_id = w.id
     AND tr.locale = v_locale
     AND tr.review_status = 'approved'
    LEFT JOIN public.sketchfy_word_mastery m
      ON m.word_id = w.id
     AND m.user_id = v_user
    WHERE w.enabled
      AND w.learning_enabled
      AND NULLIF(btrim(w.learning_sense_key), '') IS NOT NULL
      AND NULLIF(btrim(w.category), '') IS NOT NULL
      AND NULLIF(btrim(w.difficulty), '') IS NOT NULL
      AND NULLIF(btrim(w.part_of_speech), '') IS NOT NULL
      AND NULLIF(btrim(w.romanization), '') IS NOT NULL
      AND NULLIF(btrim(w.definition_ko), '') IS NOT NULL
      AND NULLIF(btrim(w.example_ko), '') IS NOT NULL
      AND NULLIF(btrim(tr.translation_text), '') IS NOT NULL
      AND NULLIF(btrim(tr.definition), '') IS NOT NULL
      AND NULLIF(btrim(tr.example), '') IS NOT NULL
  ),
  due AS (
    SELECT * FROM ready
    WHERE ready_is_review
    ORDER BY ready_next_review_at ASC
    LIMIT least(2, v_limit)
  ),
  fresh AS (
    SELECT * FROM ready r
    WHERE r.ready_is_new
      AND NOT EXISTS (SELECT 1 FROM due d WHERE d.ready_word_id = r.ready_word_id)
    ORDER BY random()
    LIMIT greatest(0, v_limit - (SELECT count(*) FROM due))
  ),
  selected AS (
    SELECT * FROM due
    UNION ALL
    SELECT * FROM fresh
  )
  SELECT
    ready_word_id,
    ready_word_ko,
    ready_locale,
    ready_meaning,
    ready_definition,
    ready_example,
    ready_romanization,
    ready_reading,
    ready_category,
    ready_pos,
    ready_syllable_count,
    ready_initials,
    ready_example_ko,
    ready_is_review,
    ready_next_review_at
  FROM selected
  ORDER BY ready_is_review DESC, ready_next_review_at NULLS LAST, ready_word_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_learning_review_queue(
  p_support_locale text,
  p_limit integer DEFAULT 10
)
RETURNS TABLE (
  word_id bigint,
  word_ko text,
  support_meaning text,
  support_definition text,
  localized_example text,
  korean_romanization text,
  next_review_at timestamptz,
  category text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_locale text := lower(coalesce(p_support_locale, ''));
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF v_locale NOT IN ('ko', 'en', 'ja', 'zh-cn', 'es') THEN RAISE EXCEPTION 'INVALID_SUPPORT_LOCALE'; END IF;
  IF v_locale = 'zh-cn' THEN v_locale := 'zh-CN'; END IF;

  RETURN QUERY
  SELECT
    w.id,
    w.word_ko,
    CASE WHEN v_locale = 'ko' THEN tr.definition ELSE tr.translation_text END,
    tr.definition,
    tr.example,
    w.romanization,
    m.next_review_at,
    w.category
  FROM public.sketchfy_word_mastery m
  JOIN public.sketchfy_words w ON w.id = m.word_id
  JOIN public.sketchfy_word_translations tr
    ON tr.word_id = w.id
   AND tr.locale = v_locale
   AND tr.review_status = 'approved'
  WHERE m.user_id = v_user
    AND m.next_review_at <= now()
    AND w.enabled
    AND w.learning_enabled
    AND NULLIF(btrim(w.learning_sense_key), '') IS NOT NULL
    AND NULLIF(btrim(tr.definition), '') IS NOT NULL
    AND NULLIF(btrim(tr.example), '') IS NOT NULL
  ORDER BY m.next_review_at ASC
  LIMIT least(20, greatest(1, coalesce(p_limit, 10)));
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

    IF v_word_id IS NULL OR v_type NOT IN ('meaning', 'syllables', 'typing', 'sentence') THEN
      RAISE EXCEPTION 'INVALID_LESSON_ACTIVITY';
    END IF;

    SELECT CASE WHEN v_locale = 'ko' THEN tr.definition ELSE tr.translation_text END
      INTO v_expected
    FROM public.sketchfy_words w
    JOIN public.sketchfy_word_translations tr
      ON tr.word_id = w.id AND tr.locale = v_locale AND tr.review_status = 'approved'
    WHERE w.id = v_word_id
      AND w.enabled
      AND w.learning_enabled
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
        INTO v_correct
      FROM public.sketchfy_words
      WHERE id = v_word_id;
    END IF;
    IF v_revealed THEN v_correct := false; END IF;

    INSERT INTO public.sketchfy_learning_events (
      user_id, word_id, event_type, answer_language, response_ms, was_correct, hint_stage, metadata
    ) VALUES (
      v_user, v_word_id, 'lesson_answered', v_locale, v_response_ms, v_correct, v_hint_stage,
      jsonb_build_object(
        'session_id', p_session_id,
        'activity_type', v_type,
        'direct_input', v_type IN ('typing', 'sentence'),
        'revealed', v_revealed
      )
    );

    v_attempt_results := v_attempt_results || jsonb_build_array(jsonb_build_object(
      'word_id', v_word_id,
      'activity_type', v_type,
      'correct', v_correct,
      'hint_stage', v_hint_stage,
      'revealed', v_revealed
    ));
    IF v_correct THEN correct_activities := correct_activities + 1; END IF;
    IF v_hint_stage > 0 THEN hinted_activities := hinted_activities + 1; END IF;
  END LOOP;

  SELECT count(DISTINCT (entry->>'word_id')::bigint)
    INTO unique_words
  FROM jsonb_array_elements(v_attempt_results) entry;
  IF unique_words <> 5 THEN RAISE EXCEPTION 'INVALID_SESSION_WORD_COUNT'; END IF;

  FOR v_word_id IN
    SELECT DISTINCT (entry->>'word_id')::bigint
    FROM jsonb_array_elements(v_attempt_results) entry
  LOOP
    SELECT
      count(*) FILTER (WHERE (entry->>'correct')::boolean),
      count(*) FILTER (WHERE NOT (entry->>'correct')::boolean),
      count(*) FILTER (WHERE (entry->>'hint_stage')::integer > 0),
      COALESCE(bool_or((entry->>'revealed')::boolean), false)
    INTO v_word_correct_count, v_word_wrong_count, v_word_hint_count, v_word_revealed
    FROM jsonb_array_elements(v_attempt_results) entry
    WHERE (entry->>'word_id')::bigint = v_word_id;

    SELECT (entry->>'correct')::boolean
      INTO v_last_core_correct
    FROM jsonb_array_elements(v_attempt_results) WITH ORDINALITY entries(entry, ordinal)
    WHERE (entry->>'word_id')::bigint = v_word_id
      AND entry->>'activity_type' IN ('typing', 'sentence')
    ORDER BY ordinal DESC
    LIMIT 1;
    v_has_core_recall := FOUND;
    IF NOT v_has_core_recall THEN RAISE EXCEPTION 'CORE_RECALL_REQUIRED'; END IF;

    v_needs_review := v_word_revealed OR v_word_wrong_count > 0 OR v_word_hint_count >= 2 OR NOT v_last_core_correct;
    v_remembered := NOT v_needs_review AND v_word_correct_count > 0 AND v_last_core_correct;
    SELECT COALESCE(consecutive_correct, 0) INTO v_old_consecutive
    FROM public.sketchfy_word_mastery
    WHERE user_id = v_user AND word_id = v_word_id
    FOR UPDATE;
    v_old_consecutive := COALESCE(v_old_consecutive, 0);

    IF v_needs_review THEN
      v_next_review := now() + interval '10 minutes';
      v_state := 'review';
    ELSIF v_word_hint_count > 0 THEN
      v_next_review := now() + interval '1 day';
      v_state := 'learning';
    ELSIF v_old_consecutive >= 2 THEN
      v_next_review := now() + interval '30 days';
      v_state := 'mastered';
    ELSIF v_old_consecutive >= 1 THEN
      v_next_review := now() + interval '14 days';
      v_state := 'learning';
    ELSE
      v_next_review := now() + interval '7 days';
      v_state := 'learning';
    END IF;

    INSERT INTO public.sketchfy_word_mastery (
      user_id, word_id, exposure_count, correct_count, wrong_count, consecutive_correct,
      mastery_score, last_seen_at, next_review_at, ease_factor, review_interval_days, review_count
    ) VALUES (
      v_user, v_word_id, 1,
      CASE WHEN v_remembered THEN 1 ELSE 0 END,
      CASE WHEN v_needs_review THEN 1 ELSE 0 END,
      CASE WHEN v_remembered THEN 1 ELSE 0 END,
      CASE WHEN v_needs_review THEN 0 WHEN v_word_hint_count > 0 THEN 8 ELSE 20 END,
      now(), v_next_review,
      CASE WHEN v_needs_review THEN 2.3 ELSE 2.5 END,
      CASE WHEN v_needs_review THEN 0 WHEN v_word_hint_count > 0 THEN 1 WHEN v_old_consecutive >= 2 THEN 30 WHEN v_old_consecutive >= 1 THEN 14 ELSE 7 END,
      1
    )
    ON CONFLICT (user_id, word_id) DO UPDATE
    SET exposure_count = public.sketchfy_word_mastery.exposure_count + 1,
        correct_count = public.sketchfy_word_mastery.correct_count + CASE WHEN v_remembered THEN 1 ELSE 0 END,
        wrong_count = public.sketchfy_word_mastery.wrong_count + CASE WHEN v_needs_review THEN 1 ELSE 0 END,
        consecutive_correct = CASE WHEN v_needs_review THEN 0 ELSE public.sketchfy_word_mastery.consecutive_correct + 1 END,
        mastery_score = CASE WHEN v_needs_review THEN GREATEST(0, public.sketchfy_word_mastery.mastery_score - 8) WHEN v_word_hint_count > 0 THEN LEAST(100, public.sketchfy_word_mastery.mastery_score + 8) ELSE LEAST(100, public.sketchfy_word_mastery.mastery_score + 20) END,
        last_seen_at = now(),
        next_review_at = v_next_review,
        ease_factor = CASE WHEN v_needs_review THEN GREATEST(1.3, public.sketchfy_word_mastery.ease_factor - 0.08) ELSE LEAST(3.0, public.sketchfy_word_mastery.ease_factor + 0.05) END,
        review_interval_days = CASE WHEN v_needs_review THEN 0 WHEN v_word_hint_count > 0 THEN 1 WHEN public.sketchfy_word_mastery.consecutive_correct >= 2 THEN 30 WHEN public.sketchfy_word_mastery.consecutive_correct >= 1 THEN 14 ELSE 7 END,
        review_count = public.sketchfy_word_mastery.review_count + 1,
        updated_at = now();

    IF v_remembered THEN
      remembered_word_ids := array_append(remembered_word_ids, v_word_id);
    ELSE
      review_word_ids := array_append(review_word_ids, v_word_id);
    END IF;
  END LOOP;

  incorrect_activities := completed_activities - correct_activities;
  INSERT INTO public.sketchfy_learning_events (
    user_id, event_type, answer_language, metadata
  ) VALUES (
    v_user, 'lesson_session_completed', v_locale,
    jsonb_build_object(
      'session_id', p_session_id,
      'completed_activities', completed_activities,
      'correct_activities', correct_activities,
      'hinted_activities', hinted_activities,
      'unique_words', unique_words,
      'remembered_word_ids', remembered_word_ids,
      'review_word_ids', review_word_ids
    )
  );
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_learning_progress(p_user_id uuid DEFAULT NULL)
RETURNS TABLE (
  learned_count bigint,
  mastered_count bigint,
  review_due_count bigint,
  recent_accuracy numeric,
  current_streak bigint,
  total_sessions bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_attempts numeric;
  v_correct numeric;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_user_id IS NOT NULL AND p_user_id <> v_user THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  SELECT count(*) INTO learned_count FROM public.sketchfy_word_mastery WHERE user_id = v_user;
  SELECT count(*) INTO mastered_count FROM public.sketchfy_word_mastery WHERE user_id = v_user AND mastery_score >= 70;
  SELECT count(*) INTO review_due_count FROM public.sketchfy_word_mastery WHERE user_id = v_user AND COALESCE(next_review_at, now()) <= now();
  SELECT count(*), count(*) FILTER (WHERE was_correct)
    INTO v_attempts, v_correct
  FROM public.sketchfy_learning_events
  WHERE user_id = v_user AND event_type = 'lesson_answered';
  recent_accuracy := CASE WHEN v_attempts = 0 THEN 0 ELSE round(v_correct / v_attempts * 100, 2) END;
  SELECT count(DISTINCT created_at::date) INTO current_streak
  FROM public.sketchfy_learning_events
  WHERE user_id = v_user AND event_type = 'lesson_session_completed' AND created_at >= date_trunc('day', now()) - interval '6 days';
  SELECT count(*) INTO total_sessions
  FROM public.sketchfy_learning_events
  WHERE user_id = v_user AND event_type = 'lesson_session_completed';
  RETURN NEXT;
END;
$$;

-- Keep the existing room/Classic function contract and add only the approved
-- answer-alias lookup for explicitly seeded homonym translations.
CREATE OR REPLACE FUNCTION public.sketchfy_submit_guess(
  p_room_id uuid,
  p_round_id uuid,
  p_guess text,
  p_language text DEFAULT 'global',
  p_hint_stage integer DEFAULT NULL
)
RETURNS TABLE(is_correct boolean, score_delta integer, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_user uuid := auth.uid(); v_room public.sketchfy_rooms; v_round public.sketchfy_rounds;
  v_word public.sketchfy_words; v_norm_guess text; v_elapsed integer; v_total_players integer;
  v_correct_count integer; v_is_match boolean := false; v_drawer_team text; v_guesser_team text;
BEGIN
  IF v_user IS NULL THEN is_correct := false; score_delta := 0; message := 'AUTH_REQUIRED'; RETURN NEXT; RETURN; END IF;
  IF p_guess IS NULL OR length(trim(p_guess)) = 0 OR length(p_guess) > 100 THEN is_correct := false; score_delta := 0; message := 'INVALID_GUESS'; RETURN NEXT; RETURN; END IF;
  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND OR v_room.status <> 'playing' THEN is_correct := false; score_delta := 0; message := 'GAME_NOT_PLAYING'; RETURN NEXT; RETURN; END IF;
  SELECT * INTO v_round FROM public.sketchfy_rounds WHERE id = p_round_id AND room_id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_round.status <> 'drawing' THEN is_correct := false; score_delta := 0; message := 'ROUND_NOT_ACTIVE'; RETURN NEXT; RETURN; END IF;
  IF v_round.drawer_id = v_user THEN is_correct := false; score_delta := 0; message := 'DRAWER_CANNOT_GUESS'; RETURN NEXT; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.sketchfy_messages m WHERE m.room_id = p_room_id AND m.round_id = p_round_id AND m.user_id = v_user AND m.type = 'correct' AND m.is_correct) THEN is_correct := false; score_delta := 0; message := 'ALREADY_SOLVED'; RETURN NEXT; RETURN; END IF;
  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN is_correct := false; score_delta := 0; message := 'WORD_MISSING'; RETURN NEXT; RETURN; END IF;
  v_norm_guess := public.sketchfy_norm_multilingual_guess(p_guess);
  v_is_match := v_norm_guess <> '' AND (
    v_norm_guess = public.sketchfy_norm_multilingual_guess(v_word.word_ko)
    OR v_norm_guess = public.sketchfy_norm_multilingual_guess(v_word.word_en)
    OR EXISTS (
      SELECT 1 FROM public.sketchfy_word_translations tr
      WHERE tr.word_id = v_word.id AND tr.review_status = 'approved'
        AND (v_norm_guess = public.sketchfy_norm_multilingual_guess(tr.translation_text)
          OR (NULLIF(btrim(tr.reading), '') IS NOT NULL AND v_norm_guess = public.sketchfy_norm_multilingual_guess(tr.reading)))
    )
    OR EXISTS (
      SELECT 1 FROM public.sketchfy_word_answer_aliases alias
      WHERE alias.word_id = v_word.id
        AND v_norm_guess = public.sketchfy_norm_multilingual_guess(alias.answer)
    )
  );
  IF v_is_match THEN
    SELECT COALESCE(sum(CASE WHEN m.left_at IS NULL AND m.user_id <> v_round.drawer_id THEN 1 ELSE 0 END), 0) INTO v_total_players FROM public.sketchfy_room_members m WHERE m.room_id = p_room_id;
    SELECT COALESCE(count(*), 0) INTO v_correct_count FROM public.sketchfy_messages m WHERE m.room_id = p_room_id AND m.round_id = p_round_id AND m.type = 'correct' AND m.is_correct;
    v_elapsed := greatest(0, extract(epoch FROM (v_round.ends_at - now()))::integer);
    score_delta := 100 + least(100, (v_elapsed::numeric / nullif(v_room.round_seconds, 0)) * 100)::integer;
    score_delta := score_delta + greatest(0, (v_total_players - v_correct_count - 1)) * 10;
    UPDATE public.sketchfy_room_members SET score = score + score_delta, last_seen_at = now() WHERE room_id = p_room_id AND user_id = v_user;
    IF v_room.game_mode = 'team' THEN
      SELECT team_key INTO v_drawer_team FROM public.sketchfy_room_members WHERE room_id = p_room_id AND user_id = v_round.drawer_id;
      SELECT team_key INTO v_guesser_team FROM public.sketchfy_room_members WHERE room_id = p_room_id AND user_id = v_user;
      IF v_drawer_team IS NOT NULL AND v_drawer_team = v_guesser_team THEN UPDATE public.sketchfy_room_members SET score = score + 20 WHERE room_id = p_room_id AND user_id = v_round.drawer_id; END IF;
    ELSE
      UPDATE public.sketchfy_room_members SET score = score + 20 WHERE room_id = p_room_id AND user_id = v_room.current_drawer_id;
    END IF;
    INSERT INTO public.sketchfy_messages (room_id, round_id, type, content, is_correct, user_id) VALUES (p_room_id, p_round_id, 'correct', 'correct', true, v_user);
    INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct) VALUES (p_room_id, p_round_id, v_user, 'system', COALESCE((SELECT nickname FROM public.sketchfy_profiles WHERE id = v_user), 'Player') || ' got the correct answer.', true);
    PERFORM public.sketchfy_record_learning_result(p_room_id, p_round_id, v_round.word_id, true, COALESCE(lower(p_language), 'global'), v_elapsed, COALESCE(p_hint_stage, public.sketchfy_learning_hint_stage(v_room.round_seconds, v_elapsed)), 'guessed_correct', '{}'::jsonb);
    IF v_room.game_mode = 'team' THEN
      UPDATE public.sketchfy_rounds SET status = 'finished', ended_at = now() WHERE id = p_round_id AND status = 'drawing';
      INSERT INTO public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type, answer_language, was_correct, hint_stage, metadata) VALUES (v_user, p_room_id, p_round_id, v_round.word_id, 'round_completed', COALESCE(lower(p_language), 'global'), true, COALESCE(p_hint_stage, 0), jsonb_build_object('team', v_guesser_team, 'drawer_team', v_drawer_team));
    ELSIF v_correct_count + 1 >= (v_total_players - 1) THEN
      UPDATE public.sketchfy_rounds SET status = 'finished', ended_at = now() WHERE id = p_round_id;
      INSERT INTO public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type, answer_language, was_correct, hint_stage, metadata) VALUES (v_user, p_room_id, p_round_id, v_word.id, 'round_completed', COALESCE(lower(p_language), 'global'), true, COALESCE(p_hint_stage, 0), '{}'::jsonb);
    END IF;
    is_correct := true; message := 'CORRECT'; RETURN NEXT; RETURN;
  END IF;
  INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct) VALUES (p_room_id, p_round_id, v_user, 'guess', left(trim(p_guess), 100), false);
  PERFORM public.sketchfy_record_learning_result(p_room_id, p_round_id, v_round.word_id, false, COALESCE(lower(p_language), 'global'), greatest(0, extract(epoch FROM (v_round.ends_at - now()))::integer), COALESCE(p_hint_stage, 0), 'guessed_wrong', '{}'::jsonb);
  is_correct := false; score_delta := 0; message := 'WRONG'; RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.sketchfy_get_learning_session_words(text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sketchfy_get_learning_review_queue(text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sketchfy_complete_learning_session(uuid, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sketchfy_submit_guess(uuid, uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_session_words(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_review_queue(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_complete_learning_session(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_submit_guess(uuid, uuid, text, text, integer) TO authenticated;

COMMIT;
