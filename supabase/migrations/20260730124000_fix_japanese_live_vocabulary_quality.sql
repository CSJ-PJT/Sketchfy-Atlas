-- Correct Japanese meanings and readings confirmed by the live-vocabulary audit.
begin;

with corrections(word_id, expected_word_ko, translation_text, reading) as (
  values
    (598, chr(44032) || chr(47196) || chr(49688), chr(34903) || chr(36335) || chr(27193), chr(12364) || chr(12356) || chr(12429) || chr(12376) || chr(12421)),
    (663, chr(44053) || chr(45224), chr(27743) || chr(21335), chr(12459) || chr(12531) || chr(12490) || chr(12512)),
    (805, chr(44256) || chr(52647) || chr(44032) || chr(47336), chr(21776) || chr(36763) || chr(23376) || chr(31881), chr(12392) || chr(12358) || chr(12364) || chr(12425) || chr(12375) || chr(12371)),
    (1179, chr(45440) || chr(51060) || chr(53552), chr(36938) || chr(12403) || chr(22580), chr(12354) || chr(12381) || chr(12403) || chr(12400)),
    (10117, chr(51312) || chr(51221), chr(12508) || chr(12540) || chr(12488) || chr(31478) || chr(25216), chr(12412) || chr(12540) || chr(12392) || chr(12365) || chr(12423) || chr(12358) || chr(12366)),
    (10192, chr(51221) || chr(47448) || chr(51109), chr(12496) || chr(12473) || chr(20572), chr(12400) || chr(12377) || chr(12390) || chr(12356)),
    (10213, chr(50724) || chr(45720), chr(20170) || chr(26085), chr(12365) || chr(12423) || chr(12358)),
    (10231, chr(49884) || chr(44036), chr(26178) || chr(38291), chr(12376) || chr(12363) || chr(12435))
)
update public.sketchfy_word_translations as translation
set translation_text = correction.translation_text,
    reading = correction.reading,
    character_count = char_length(correction.translation_text),
    word_count = 1,
    review_status = 'approved'
from corrections as correction
join public.sketchfy_words as word
  on word.id = correction.word_id
 and word.word_ko = correction.expected_word_ko
where translation.word_id = correction.word_id
  and translation.locale = 'ja';

commit;
