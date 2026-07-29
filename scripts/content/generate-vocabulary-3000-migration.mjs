/*
 * Generates the forward-only 3,000-word drawing-catalog migration from the
 * reviewed selection. This script is local-only and never contacts Supabase.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const selectionPath = path.join(root, "artifacts", "vocabulary", "vocabulary-3000-promotion-selection.json");
const migrationPath = path.join(root, "supabase", "migrations", "20260730133000_expand_drawing_vocabulary_to_3000.sql");
const selection = JSON.parse(await readFile(selectionPath, "utf8"));

if (
  selection.currentLiveCount !== 2000 ||
  selection.selectedCount !== 1001 ||
  selection.expectedLiveCount !== 3000 ||
  selection.retireBeforePromotion?.word_ko !== "남" ||
  selection.minimumDrawability < 2
) {
  throw new Error("VOCABULARY_3000_MIGRATION_SELECTION_INVALID");
}

const payload = selection.selected.map((word) => ({
  existing_word_id: word.existingWordId,
  word_ko: word.word_ko,
  word_en: word.word_en,
  category: word.category,
  difficulty: word.difficulty,
  syllable_count: word.syllableCount,
  initial_consonants: word.initialConsonants,
  translations: word.translations,
}));
const payloadJson = JSON.stringify(payload);
const sql = `-- Reviewed 3,000-word drawing catalog expansion.
-- Selection SHA-256: ${selection.selectionSha256}
-- Promotes 1,001 reviewed concrete nouns (drawable grades 2–3) and retires
-- the ambiguous, non-drawable abbreviation \"남\" from Classic selection.
begin;

create temp table vocabulary_3000_payload on commit drop as
select *
from jsonb_to_recordset($vocabulary_3000$${payloadJson}$vocabulary_3000$::jsonb)
  as p(existing_word_id bigint, word_ko text, word_en text, category text, difficulty text,
    syllable_count integer, initial_consonants text, translations jsonb);

do $$
declare
  v_current_enabled integer;
  v_retired_enabled integer;
  v_payload_count integer;
begin
  select count(*)::integer into v_current_enabled
  from public.sketchfy_words
  where enabled;
  if v_current_enabled <> 2000 then
    raise exception 'VOCABULARY_3000_PRECONDITION_ENABLED_COUNT:%', v_current_enabled;
  end if;

  select count(*)::integer into v_retired_enabled
  from public.sketchfy_words
  where enabled and word_ko = '남';
  if v_retired_enabled <> 1 then
    raise exception 'VOCABULARY_3000_PRECONDITION_RETIRED_WORD:%', v_retired_enabled;
  end if;

  select count(*)::integer into v_payload_count
  from pg_temp.vocabulary_3000_payload;
  if v_payload_count <> 1001 then
    raise exception 'VOCABULARY_3000_PRECONDITION_PAYLOAD_COUNT:%', v_payload_count;
  end if;
end;
$$;

do $$
begin
  if exists (
    select 1
    from pg_temp.vocabulary_3000_payload as p
    join public.sketchfy_words as w
      on w.normalized_word_ko = public.sketchfy_norm_text(p.word_ko)
    where p.existing_word_id is null
  ) then
    raise exception 'VOCABULARY_3000_UNEXPECTED_KOREAN_COLLISION';
  end if;

  if exists (
    select 1
    from pg_temp.vocabulary_3000_payload as p
    join public.sketchfy_words as w
      on w.normalized_word_en = public.sketchfy_norm_text(lower(p.word_en))
    where w.id is distinct from p.existing_word_id
  ) then
    raise exception 'VOCABULARY_3000_UNEXPECTED_ENGLISH_COLLISION';
  end if;
end;
$$;

update public.sketchfy_words
set enabled = false,
    learning_enabled = false
where enabled
  and word_ko = '남';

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
from pg_temp.vocabulary_3000_payload as p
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
from pg_temp.vocabulary_3000_payload as p
where p.existing_word_id is null;

with translations as (
  select
    w.id as word_id,
    localized.key as locale,
    localized.value->>'translation' as translation_text,
    nullif(localized.value->>'reading', '') as reading,
    nullif(localized.value->>'romanization', '') as romanization
  from pg_temp.vocabulary_3000_payload as p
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
  v_learning_enabled integer;
begin
  select count(*)::integer into v_final_enabled
  from public.sketchfy_words
  where enabled;
  if v_final_enabled <> 3000 then
    raise exception 'VOCABULARY_3000_POSTCONDITION_ENABLED_COUNT:%', v_final_enabled;
  end if;

  select count(*)::integer into v_translation_rows
  from public.sketchfy_word_translations as t
  join public.sketchfy_words as w on w.id = t.word_id
  where w.enabled
    and t.locale in ('ko', 'en', 'ja', 'zh-CN', 'es');
  if v_translation_rows < 15000 then
    raise exception 'VOCABULARY_3000_POSTCONDITION_TRANSLATION_ROWS:%', v_translation_rows;
  end if;

  select count(*)::integer into v_learning_enabled
  from public.sketchfy_words as w
  join pg_temp.vocabulary_3000_payload as p
    on w.normalized_word_ko = public.sketchfy_norm_text(p.word_ko)
  where w.learning_enabled;
  if v_learning_enabled <> 0 then
    raise exception 'VOCABULARY_3000_POSTCONDITION_LEARNING_LEAK:%', v_learning_enabled;
  end if;
end;
$$;

commit;
`;

await writeFile(migrationPath, sql, "utf8");
console.log(`Generated ${path.basename(migrationPath)} for ${selection.selectedCount} words (${Buffer.byteLength(sql, "utf8")} bytes).`);
