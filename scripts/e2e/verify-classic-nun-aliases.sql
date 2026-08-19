WITH alias_audit AS (
  SELECT
    count(*)::int AS retained_alias_count,
    count(*) FILTER (WHERE alias.locale = 'en')::int AS english_alias_count,
    count(*) FILTER (WHERE alias.locale = 'ja')::int AS japanese_alias_count,
    count(*) FILTER (WHERE alias.locale = 'zh-CN')::int AS chinese_alias_count,
    count(*) FILTER (WHERE alias.locale = 'es')::int AS spanish_alias_count,
    coalesce(bool_or(alias.answer IN ('eye', 'eyes', 'ojo', 'ojos', 'まなこ', 'め', '目', '眼', '眼睛')), false) AS has_eye_sense_alias,
    bool_or(alias.answer = '雪') AS has_japanese_snow_alias,
    bool_or(alias.answer = 'ゆき') AS has_japanese_snow_reading_alias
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
  position('sketchfy_word_answer_aliases' IN pg_get_functiondef('public.sketchfy_submit_guess(uuid,uuid,text,text,integer)'::regprocedure)) > 0 AS submit_guess_uses_aliases,
  position('allow_translation_answer' IN pg_get_functiondef('public.sketchfy_submit_guess(uuid,uuid,text,text,integer)'::regprocedure)) > 0 AS submit_guess_honors_translation_setting,
  position('alias.word_id = v_word.id' IN pg_get_functiondef('public.sketchfy_submit_guess(uuid,uuid,text,text,integer)'::regprocedure)) > 0 AS aliases_scoped_to_round_target
FROM alias_audit;
