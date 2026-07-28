-- Supabase CLI migration generation is unavailable in this OneDrive worktree
-- (LegacyMigrationNewWriteError). This is a new, append-only migration.
-- Sketchfy drawing prompts are limited to nominal vocabulary.

begin;

update public.sketchfy_words
set enabled = false
where enabled = true
  and lower(btrim(coalesce(part_of_speech, 'noun'))) not in ('noun', '명사');

update public.sketchfy_words
set part_of_speech = 'noun'
where nullif(btrim(part_of_speech), '') is null;

alter table public.sketchfy_words
  drop constraint if exists sketchfy_words_noun_only_check;

alter table public.sketchfy_words
  add constraint sketchfy_words_noun_only_check
  check (lower(btrim(part_of_speech)) in ('noun', '명사'));

create index if not exists idx_sketchfy_words_enabled_noun
  on public.sketchfy_words (learning_enabled, learning_level)
  where enabled and lower(btrim(part_of_speech)) in ('noun', '명사');

commit;
