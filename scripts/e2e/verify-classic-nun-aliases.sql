WITH alias_audit AS (
  SELECT
    count(*)::int AS approved_alias_count,
    count(*) FILTER (WHERE alias.locale = 'en')::int AS english_alias_count,
    count(*) FILTER (WHERE alias.locale = 'ja')::int AS japanese_alias_count,
    count(*) FILTER (WHERE alias.locale = 'zh-CN')::int AS chinese_alias_count,
    count(*) FILTER (WHERE alias.locale = 'es')::int AS spanish_alias_count,
    bool_or(alias.answer = '目') AS accepts_japanese_eye
  FROM public.sketchfy_word_answer_aliases AS alias
  JOIN public.sketchfy_words AS word ON word.id = alias.word_id
  WHERE word.word_ko = '눈'
)
SELECT
  alias_audit.*,
  EXISTS (
    SELECT 1
    FROM public.sketchfy_word_translations AS translation
    JOIN public.sketchfy_words AS word ON word.id = translation.word_id
    WHERE word.word_ko = '눈'
      AND translation.locale = 'ja'
      AND translation.translation_text = '雪'
  ) AS accepts_japanese_snow,
  position('sketchfy_word_answer_aliases' IN pg_get_functiondef('public.sketchfy_submit_guess(uuid,uuid,text,text,integer)'::regprocedure)) > 0 AS submit_guess_uses_aliases
FROM alias_audit;
