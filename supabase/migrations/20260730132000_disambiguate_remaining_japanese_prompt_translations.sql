-- Keep each enabled Korean drawing prompt distinguishable for Japanese users.
-- This is display/answer-localization data only; no schema or game logic change.
begin;

do $$
begin
  if (select count(*) from public.sketchfy_words where enabled and word_ko in ('교수님', '대학교수', '댁', '집', '남', '남성')) <> 6 then
    raise exception 'JAPANESE_PROMPT_DISAMBIGUATION_PRECONDITION_FAILED';
  end if;
end;
$$;

with corrections(word_ko, translation_text, reading) as (
  values
    ('교수님', '教授', 'きょうじゅ'),
    ('대학교수', '大学教授', 'だいがくきょうじゅ'),
    ('댁', 'お宅', 'おたく'),
    ('집', '家', 'いえ'),
    ('남', '男', 'おとこ'),
    ('남성', '男性', 'だんせい')
)
update public.sketchfy_word_translations as translation
set
  translation_text = correction.translation_text,
  reading = correction.reading,
  character_count = char_length(correction.translation_text),
  word_count = 1,
  review_status = 'approved',
  updated_at = now()
from corrections as correction
join public.sketchfy_words as word
  on word.word_ko = correction.word_ko
where translation.word_id = word.id
  and translation.locale = 'ja';

commit;
