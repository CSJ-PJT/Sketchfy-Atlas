-- The Supabase CLI migration generator cannot create files in this OneDrive
-- checkout (LegacyMigrationNewWriteError). Keep this as a forward-only,
-- idempotent content migration; it does not alter schema or game contracts.
begin;

with required_locales(locale) as (
  values ('ko'), ('en'), ('ja'), ('zh-CN'), ('es')
), eligible_words as (
  select word.id
  from public.sketchfy_words as word
  where word.difficulty = 'easy'
    and word.learning_level = 'beginner'
    and word.part_of_speech = 'noun'
    and word.category not in ('행동', '감정')
    and btrim(coalesce(word.word_ko, '')) <> ''
    and btrim(coalesce(word.word_en, '')) <> ''
    and not exists (
      select 1
      from required_locales as required
      where not exists (
        select 1
        from public.sketchfy_word_translations as translation
        where translation.word_id = word.id
          and translation.locale = required.locale
          and translation.review_status = 'approved'
          and btrim(coalesce(translation.translation_text, '')) <> ''
      )
    )
)
update public.sketchfy_words as word
set enabled = true
from eligible_words as eligible
where word.id = eligible.id
  and word.enabled is distinct from true;

commit;
