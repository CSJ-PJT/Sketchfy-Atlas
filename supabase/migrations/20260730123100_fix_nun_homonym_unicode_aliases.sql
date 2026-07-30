-- Insert explicit, encoding-safe aliases for the Korean homonym "눈".
begin;

insert into public.sketchfy_word_answer_aliases (word_id, locale, answer)
select word.id, alias.locale, alias.answer
from public.sketchfy_words as word
cross join (
  values
    ('en', 'eye'), ('en', 'eyes'),
    ('ja', chr(30446)), ('ja', chr(12417)),
    ('zh-CN', chr(30524)), ('zh-CN', chr(30524) || chr(30555)),
    ('es', 'ojo'), ('es', 'ojos')
) as alias(locale, answer)
where word.word_ko = chr(45576)
on conflict (word_id, locale, answer) do nothing;

commit;
