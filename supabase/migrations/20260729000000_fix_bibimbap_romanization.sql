-- Correct a confirmed Korean Revised Romanization typo without changing legacy seed migrations.
-- This updates only the exact approved translation rows for 비빔밥.
update public.sketchfy_word_translations as translation
set romanization = 'bibimbap',
    updated_at = now()
from public.sketchfy_words as word
where word.id = translation.word_id
  and word.word_ko = '비빔밥'
  and translation.romanization = 'bibimbab';

update public.sketchfy_words
set romanization = 'bibimbap'
where word_ko = '비빔밥'
  and romanization = 'bibimbab';
