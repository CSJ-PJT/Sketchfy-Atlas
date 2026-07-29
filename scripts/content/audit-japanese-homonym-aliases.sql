-- Read-only audit: Japanese answer aliases and homonym collision risk.
with active_words as (
  select id, word_ko
  from public.sketchfy_words
  where enabled
),
alias_rows as (
  select
    alias.word_id,
    alias.locale,
    alias.answer,
    public.sketchfy_norm_multilingual_guess(alias.answer) as normalized_answer
  from public.sketchfy_word_answer_aliases as alias
  join active_words as word on word.id = alias.word_id
),
cross_word_collisions as (
  select
    locale,
    normalized_answer,
    array_agg(distinct word_id order by word_id) as word_ids,
    count(distinct word_id) as word_count
  from alias_rows
  where normalized_answer <> ''
  group by locale, normalized_answer
  having count(distinct word_id) > 1
),
ja_translation_collisions as (
  select
    public.sketchfy_norm_multilingual_guess(translation.translation_text) as normalized_translation,
    array_agg(distinct word.word_ko order by word.word_ko) as words,
    count(distinct word.id) as word_count
  from public.sketchfy_word_translations as translation
  join active_words as word on word.id = translation.word_id
  where translation.locale = 'ja'
    and translation.review_status = 'approved'
  group by public.sketchfy_norm_multilingual_guess(translation.translation_text)
  having count(distinct word.id) > 1
)
select jsonb_build_object(
  'active_words', (select count(*) from active_words),
  'japanese_aliases', (select count(*) from alias_rows where locale = 'ja'),
  'alias_cross_word_collisions', (select count(*) from cross_word_collisions),
  'alias_cross_word_collision_samples', (
    select coalesce(jsonb_agg(to_jsonb(collision)), '[]'::jsonb)
    from (select * from cross_word_collisions order by locale, normalized_answer limit 100) as collision
  ),
  'japanese_translation_collision_groups', (select count(*) from ja_translation_collisions),
  'japanese_translation_collision_samples', (
    select coalesce(jsonb_agg(to_jsonb(collision)), '[]'::jsonb)
    from (select * from ja_translation_collisions order by normalized_translation limit 100) as collision
  ),
  'nun_aliases', (
    select coalesce(
      jsonb_agg(jsonb_build_object('locale', locale, 'answer', answer, 'normalized', normalized_answer) order by locale, answer),
      '[]'::jsonb
    )
    from alias_rows
    where word_id = (select id from active_words where word_ko = '눈' limit 1)
  ),
  'nun_accepted_variants', (
    select jsonb_build_object(
      'ko', exists(select 1 from active_words as word where word.word_ko = '눈'),
      'en_eye', exists(select 1 from alias_rows where word_id = (select id from active_words where word_ko = '눈' limit 1) and normalized_answer = public.sketchfy_norm_multilingual_guess('eye')),
      'en_snow', exists(select 1 from alias_rows where word_id = (select id from active_words where word_ko = '눈' limit 1) and normalized_answer = public.sketchfy_norm_multilingual_guess('snow')),
      'ja_me', exists(select 1 from alias_rows where word_id = (select id from active_words where word_ko = '눈' limit 1) and normalized_answer = public.sketchfy_norm_multilingual_guess('め')),
      'ja_eye', exists(select 1 from alias_rows where word_id = (select id from active_words where word_ko = '눈' limit 1) and normalized_answer = public.sketchfy_norm_multilingual_guess('目')),
      'ja_yuki', exists(select 1 from alias_rows where word_id = (select id from active_words where word_ko = '눈' limit 1) and normalized_answer = public.sketchfy_norm_multilingual_guess('ゆき')),
      'ja_snow', exists(select 1 from alias_rows where word_id = (select id from active_words where word_ko = '눈' limit 1) and normalized_answer = public.sketchfy_norm_multilingual_guess('雪'))
    )
  )
) as audit;
