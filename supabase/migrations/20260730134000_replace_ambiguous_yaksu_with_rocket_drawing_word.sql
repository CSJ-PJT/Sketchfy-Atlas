-- Retire the unresolved homonym "약수" from Classic drawing rounds and keep
-- the 3,000-word pool stable by promoting the reviewed concrete noun "로켓".
begin;

do $$
declare
  v_active integer;
  v_yaksu integer;
begin
  select count(*)::integer into v_active from public.sketchfy_words where enabled;
  if v_active <> 3000 then raise exception 'YAKSU_REPLACEMENT_PRECONDITION_ACTIVE:%', v_active; end if;
  select count(*)::integer into v_yaksu from public.sketchfy_words where enabled and word_ko = '약수';
  if v_yaksu <> 1 then raise exception 'YAKSU_REPLACEMENT_PRECONDITION_YAKSU:%', v_yaksu; end if;
  if exists (
    select 1 from public.sketchfy_words
    where normalized_word_ko = public.sketchfy_norm_text('로켓')
       or normalized_word_en = public.sketchfy_norm_text('rocket')
  ) then raise exception 'YAKSU_REPLACEMENT_ROCKET_COLLISION'; end if;
end;
$$;

update public.sketchfy_words set enabled = false, learning_enabled = false
where enabled and word_ko = '약수';

with promoted as (
  insert into public.sketchfy_words (
    word, word_ko, word_en, normalized_word_ko, normalized_word_en,
    category, difficulty, enabled, learning_enabled, learning_level, part_of_speech,
    syllable_count, initial_consonants, romanization
  ) values (
    '로켓', '로켓', 'rocket', public.sketchfy_norm_text('로켓'), public.sketchfy_norm_text('rocket'),
    '교통', 'easy', true, false, 'beginner', 'noun', 2, 'ㄹㅋ', null
  ) returning id
)
insert into public.sketchfy_word_translations (
  word_id, locale, translation_text, reading, romanization,
  character_count, word_count, script_type, review_status
)
select promoted.id, localized.locale, localized.translation_text, localized.reading, null,
  char_length(localized.translation_text),
  case when btrim(localized.translation_text) = '' then 0 else cardinality(regexp_split_to_array(btrim(localized.translation_text), E'\\s+')) end,
  localized.script_type, 'approved'
from promoted
cross join lateral (
  values
    ('ko'::text, '로켓'::text, '로켓'::text, 'hangul'::text),
    ('en'::text, 'rocket'::text, null::text, 'latin'::text),
    ('ja'::text, 'ロケット'::text, 'ろけっと'::text, 'japanese'::text),
    ('zh-CN'::text, '火箭'::text, null::text, 'simplified_chinese'::text),
    ('es'::text, 'cohete'::text, null::text, 'latin'::text)
) as localized(locale, translation_text, reading, script_type);

do $$
declare
  v_active integer;
  v_yaksu integer;
  v_rocket integer;
  v_translations integer;
begin
  select count(*)::integer into v_active from public.sketchfy_words where enabled;
  select count(*)::integer into v_yaksu from public.sketchfy_words where enabled and word_ko = '약수';
  select count(*)::integer into v_rocket from public.sketchfy_words where enabled and word_ko = '로켓' and not learning_enabled;
  select count(*)::integer into v_translations from public.sketchfy_word_translations as translation
  join public.sketchfy_words as word on word.id = translation.word_id
  where word.word_ko = '로켓' and translation.locale in ('ko', 'en', 'ja', 'zh-CN', 'es') and translation.review_status = 'approved';
  if v_active <> 3000 or v_yaksu <> 0 or v_rocket <> 1 or v_translations <> 5 then
    raise exception 'YAKSU_REPLACEMENT_POSTCONDITION:%/%/%/%', v_active, v_yaksu, v_rocket, v_translations;
  end if;
end;
$$;

commit;
