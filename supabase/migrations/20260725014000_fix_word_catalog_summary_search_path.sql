BEGIN;

CREATE OR REPLACE FUNCTION public.sketchfy_get_word_catalog_summary()
RETURNS TABLE (
  category text,
  learning_level text,
  difficulty text,
  total_words bigint,
  learning_enabled_count bigint
) LANGUAGE sql SECURITY INVOKER STABLE
SET search_path = pg_catalog, public, auth AS $$
  SELECT
    category,
    learning_level,
    difficulty,
    count(*)::bigint AS total_words,
    count(*) FILTER (WHERE learning_enabled) AS learning_enabled_count
  FROM public.sketchfy_words
  GROUP BY category, learning_level, difficulty;
$$;

COMMIT;
