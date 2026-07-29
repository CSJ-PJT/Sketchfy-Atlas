BEGIN;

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
  IF v_user IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF v_locale NOT IN ('ko', 'en', 'ja', 'zh-cn', 'es') THEN RAISE EXCEPTION 'INVALID_SUPPORT_LOCALE'; END IF;
  IF v_locale = 'zh-cn' THEN v_locale := 'zh-CN'; END IF;

  RETURN QUERY
  WITH ready AS (
    SELECT w.id AS ready_word_id, w.word_ko AS ready_word_ko, v_locale AS ready_locale,
      CASE WHEN v_locale = 'ko' THEN tr.definition ELSE tr.translation_text END AS ready_meaning,
      tr.definition AS ready_definition, tr.example AS ready_example, w.romanization AS ready_romanization,
      tr.reading AS ready_reading, w.category AS ready_category, w.part_of_speech AS ready_pos,
      w.syllable_count AS ready_syllable_count, w.initial_consonants AS ready_initials,
      w.example_ko AS ready_example_ko, m.next_review_at AS ready_next_review_at,
      COALESCE(m.next_review_at <= now(), false) AS ready_is_due,
      m.word_id IS NULL AS ready_is_new,
      m.word_id IS NOT NULL AS ready_has_mastery
    FROM public.sketchfy_words w
    JOIN public.sketchfy_word_translations tr ON tr.word_id = w.id AND tr.locale = v_locale AND tr.review_status = 'approved'
    LEFT JOIN public.sketchfy_word_mastery m ON m.word_id = w.id AND m.user_id = v_user
    WHERE w.enabled AND w.learning_enabled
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
    SELECT * FROM ready WHERE ready_is_due ORDER BY ready_next_review_at ASC LIMIT least(2, v_limit)
  ),
  fresh AS (
    SELECT * FROM ready r
    WHERE r.ready_is_new AND NOT EXISTS (SELECT 1 FROM due d WHERE d.ready_word_id = r.ready_word_id)
    ORDER BY random()
    LIMIT (
      SELECT CASE WHEN EXISTS (SELECT 1 FROM ready WHERE ready_has_mastery)
        THEN least(3, greatest(0, v_limit - (SELECT count(*) FROM due)))
        ELSE greatest(0, v_limit - (SELECT count(*) FROM due)) END
    )
  ),
  scheduled AS (
    SELECT * FROM ready r
    WHERE r.ready_has_mastery
      AND NOT EXISTS (SELECT 1 FROM due d WHERE d.ready_word_id = r.ready_word_id)
      AND NOT EXISTS (SELECT 1 FROM fresh f WHERE f.ready_word_id = r.ready_word_id)
    ORDER BY r.ready_next_review_at ASC NULLS LAST
    LIMIT greatest(0, v_limit - (SELECT count(*) FROM due) - (SELECT count(*) FROM fresh))
  ),
  selected AS (
    SELECT * FROM due UNION ALL SELECT * FROM fresh UNION ALL SELECT * FROM scheduled
  )
  SELECT ready_word_id, ready_word_ko, ready_locale, ready_meaning, ready_definition, ready_example,
    ready_romanization, ready_reading, ready_category, ready_pos, ready_syllable_count, ready_initials,
    ready_example_ko, ready_has_mastery, ready_next_review_at
  FROM selected
  ORDER BY ready_is_due DESC, ready_has_mastery DESC, ready_next_review_at NULLS LAST, ready_word_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sketchfy_get_learning_session_words(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_session_words(text, integer) TO authenticated;

COMMIT;
