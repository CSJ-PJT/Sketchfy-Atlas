/*
 * Generates the forward-only data migration from the verified promotion
 * selection. This does not contact Supabase and never contains credentials.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const selectionPath = path.join(root, "artifacts", "vocabulary", "vocabulary-2000-promotion-selection.json");
const migrationPath = path.join(root, "supabase", "migrations", "20260730130000_expand_drawing_vocabulary_to_2000.sql");
const selection = JSON.parse(await readFile(selectionPath, "utf8"));

if (selection.expectedLiveCount !== 2000 || selection.selectedCount !== 1447 || selection.minimumDrawability !== 3) {
  throw new Error("VOCABULARY_2000_MIGRATION_SELECTION_INVALID");
}

const payload = selection.selected.map((word) => ({
  existing_word_id: word.existingWordId,
  word_ko: word.word_ko,
  word_en: word.word_en,
  category: word.category,
  difficulty: word.difficulty,
  syllable_count: word.syllableCount,
  initial_consonants: word.initialConsonants,
  drawable_score: word.drawableScore,
  familiarity_score: word.familiarityScore,
  fun_score: word.funScore,
  translations: word.translations,
}));
const payloadJson = JSON.stringify(payload);
const sql = `-- Verified 2,000-word drawing catalog expansion.
-- Selection SHA-256: ${selection.selectionSha256}
-- The migration is forward-only and only promotes 1,447 verified concrete nouns.
begin;

create temp table vocabulary_2000_payload on commit drop as
select *
from jsonb_to_recordset($vocabulary_2000$${payloadJson}$vocabulary_2000$::jsonb)
  as p(existing_word_id bigint, word_ko text, word_en text, category text, difficulty text,
    syllable_count integer, initial_consonants text, drawable_score integer,
    familiarity_score integer, fun_score integer, translations jsonb);

do $$
declare
  v_current_enabled integer;
  v_expected_new integer;
begin
  select count(*)::integer into v_current_enabled
  from public.sketchfy_words
  where enabled;
  if v_current_enabled <> ${selection.currentLiveCount} then
    raise exception 'VOCABULARY_2000_PRECONDITION_ENABLED_COUNT:%', v_current_enabled;
  end if;

  select count(*)::integer into v_expected_new
  from pg_temp.vocabulary_2000_payload;
  if v_expected_new <> ${selection.selectedCount} then
    raise exception 'VOCABULARY_2000_PRECONDITION_PAYLOAD_COUNT:%', v_expected_new;
  end if;
end;
$$;

do $$
begin
  if exists (
    select 1
    from pg_temp.vocabulary_2000_payload as p
    join public.sketchfy_words as w
      on w.normalized_word_ko = public.sketchfy_norm_text(p.word_ko)
    where p.existing_word_id is null
  ) then
    raise exception 'VOCABULARY_2000_UNEXPECTED_KOREAN_COLLISION';
  end if;

  if exists (
    select 1
    from pg_temp.vocabulary_2000_payload as p
    join public.sketchfy_words as w
      on w.normalized_word_en = public.sketchfy_norm_text(lower(p.word_en))
    where w.id is distinct from p.existing_word_id
  ) then
    raise exception 'VOCABULARY_2000_UNEXPECTED_ENGLISH_COLLISION';
  end if;
end;
$$;

update public.sketchfy_words as w
set
  word = p.word_ko,
  word_ko = p.word_ko,
  word_en = p.word_en,
  normalized_word_ko = public.sketchfy_norm_text(p.word_ko),
  normalized_word_en = public.sketchfy_norm_text(lower(p.word_en)),
  category = p.category,
  difficulty = p.difficulty,
  enabled = true,
  learning_enabled = false,
  learning_level = 'beginner',
  part_of_speech = 'noun',
  syllable_count = p.syllable_count,
  initial_consonants = p.initial_consonants,
  romanization = null
from pg_temp.vocabulary_2000_payload as p
where p.existing_word_id is not null
  and w.id = p.existing_word_id;

insert into public.sketchfy_words (
  word, word_ko, word_en, normalized_word_ko, normalized_word_en,
  category, difficulty, enabled, learning_enabled, learning_level, part_of_speech,
  syllable_count, initial_consonants, romanization
)
select
  p.word_ko, p.word_ko, p.word_en,
  public.sketchfy_norm_text(p.word_ko), public.sketchfy_norm_text(lower(p.word_en)),
  p.category, p.difficulty, true, false, 'beginner', 'noun',
  p.syllable_count, p.initial_consonants, null
from pg_temp.vocabulary_2000_payload as p
where p.existing_word_id is null;

with translations as (
  select
    w.id as word_id,
    localized.key as locale,
    localized.value->>'translation' as translation_text,
    nullif(localized.value->>'reading', '') as reading,
    nullif(localized.value->>'romanization', '') as romanization
  from pg_temp.vocabulary_2000_payload as p
  join public.sketchfy_words as w
    on w.normalized_word_ko = public.sketchfy_norm_text(p.word_ko)
  cross join lateral jsonb_each(p.translations) as localized(key, value)
)
insert into public.sketchfy_word_translations (
  word_id, locale, translation_text, reading, romanization,
  character_count, word_count, script_type, review_status
)
select
  t.word_id,
  t.locale,
  t.translation_text,
  t.reading,
  t.romanization,
  char_length(t.translation_text),
  case when btrim(t.translation_text) = '' then 0 else cardinality(regexp_split_to_array(btrim(t.translation_text), E'\\s+')) end,
  case t.locale
    when 'ko' then 'hangul'
    when 'ja' then 'japanese'
    when 'zh-CN' then 'simplified_chinese'
    else 'latin'
  end,
  'approved'
from translations as t
on conflict (word_id, locale) do update set
  translation_text = excluded.translation_text,
  reading = excluded.reading,
  romanization = excluded.romanization,
  character_count = excluded.character_count,
  word_count = excluded.word_count,
  script_type = excluded.script_type,
  review_status = excluded.review_status,
  updated_at = now();

do $$
declare
  v_final_enabled integer;
  v_translation_rows integer;
begin
  select count(*)::integer into v_final_enabled
  from public.sketchfy_words
  where enabled;
  if v_final_enabled <> 2000 then
    raise exception 'VOCABULARY_2000_POSTCONDITION_ENABLED_COUNT:%', v_final_enabled;
  end if;

  select count(*)::integer into v_translation_rows
  from public.sketchfy_word_translations as t
  join public.sketchfy_words as w on w.id = t.word_id
  where w.enabled
    and t.locale in ('ko', 'en', 'ja', 'zh-CN', 'es');
  if v_translation_rows < 10000 then
    raise exception 'VOCABULARY_2000_POSTCONDITION_TRANSLATION_ROWS:%', v_translation_rows;
  end if;
end;
$$;

commit;
`;

await writeFile(migrationPath, sql, "utf8");
console.log(`Generated ${path.basename(migrationPath)} for ${selection.selectedCount} words (${Buffer.byteLength(sql, "utf8")} bytes).`);
