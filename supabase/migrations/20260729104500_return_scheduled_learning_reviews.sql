BEGIN;

DROP FUNCTION IF EXISTS public.sketchfy_get_learning_review_queue(text, integer);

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
  category text,
  is_due boolean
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
    w.category,
    m.next_review_at <= now()
  FROM public.sketchfy_word_mastery m
  JOIN public.sketchfy_words w ON w.id = m.word_id
  JOIN public.sketchfy_word_translations tr
    ON tr.word_id = w.id
   AND tr.locale = v_locale
   AND tr.review_status = 'approved'
  WHERE m.user_id = v_user
    AND w.enabled
    AND w.learning_enabled
    AND NULLIF(btrim(w.learning_sense_key), '') IS NOT NULL
    AND NULLIF(btrim(tr.definition), '') IS NOT NULL
    AND NULLIF(btrim(tr.example), '') IS NOT NULL
  ORDER BY m.next_review_at ASC NULLS LAST
  LIMIT least(20, greatest(1, coalesce(p_limit, 10)));
END;
$$;

REVOKE ALL ON FUNCTION public.sketchfy_get_learning_review_queue(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_review_queue(text, integer) TO authenticated;

COMMIT;
