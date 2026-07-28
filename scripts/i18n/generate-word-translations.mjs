import { writeFile } from "node:fs/promises";
import { toHiragana } from "wanakana";
import { createAdminClient, readAdminConfig } from "../e2e/create-temp-users.mjs";

const config = await readAdminConfig({ removeAfterRead: true });
const client = createAdminClient(config);
const { data, error } = await client
  .from("sketchfy_words")
  .select("id,word,word_ko,word_en,category,learning_level,enabled,learning_enabled")
  .eq("enabled", true)
  .eq("learning_enabled", true)
  .order("id");
if (error) throw error;
if (!data || data.length !== 229) throw new Error(`Expected 229 approved source words, got ${data?.length ?? 0}`);

const repairs = new Map([
  [1, { word_ko: "고양이", word_en: "cat", category: "동물" }],
  [2, { word_ko: "강아지", word_en: "dog", category: "동물" }],
  [3, { word_ko: "주택", word_en: "house", category: "장소" }],
  [4, { word_ko: "물", word_en: "water", category: "음식" }],
  [5, { word_ko: "사과", word_en: "apple", category: "음식" }],
]);
const words = data.map((row) => ({ ...row, ...(repairs.get(row.id) ?? {}) }));
words.push({
  id: null,
  word: "고추",
  word_ko: "고추",
  word_en: "chili pepper",
  category: "음식",
  learning_level: "beginner",
  enabled: true,
  learning_enabled: true,
});

const macrons = { ā: "aa", ē: "ee", ī: "ii", ō: "ou", ū: "uu", Ā: "Aa", Ē: "Ee", Ī: "Ii", Ō: "Ou", Ū: "Uu" };
const expandMacrons = (value) => value.replace(/[āēīōūĀĒĪŌŪ]/g, (letter) => macrons[letter]);
const sql = (value) => value == null ? "null" : `'${String(value).replaceAll("'", "''")}'`;
const codePoints = (value) => Array.from(value.normalize("NFC"));
const letters = (value) => codePoints(value).filter((char) => /\p{L}/u.test(char)).length;
const wordsCount = (value) => value.trim() ? value.trim().split(/\s+/u).length : 0;
const hangulCount = (value) => codePoints(value).filter((char) => /[가-힣]/u.test(char)).length;
const hanCount = (value) => codePoints(value).filter((char) => /\p{Script=Han}/u.test(char)).length;
const japaneseCount = (value) => codePoints(value).filter((char) => /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(char)).length;
const choseong = ["ㄱ","ㄲ","ㄴ","ㄷ","ㄸ","ㄹ","ㅁ","ㅂ","ㅃ","ㅅ","ㅆ","ㅇ","ㅈ","ㅉ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"];
const initials = (value) => codePoints(value).map((char) => {
  const point = char.codePointAt(0);
  return point >= 0xac00 && point <= 0xd7a3 ? choseong[Math.floor((point - 0xac00) / 588)] : "";
}).join("");

async function googleTranslate(value, locale, source = "ko", romanize = false) {
  const endpoint = new URL("https://translate.googleapis.com/translate_a/single");
  endpoint.searchParams.set("client", "gtx");
  endpoint.searchParams.set("sl", source);
  endpoint.searchParams.set("tl", locale);
  endpoint.searchParams.append("dt", "t");
  if (romanize) endpoint.searchParams.append("dt", "rm");
  endpoint.searchParams.set("q", value);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(endpoint);
    if (response.ok) {
      const payload = await response.json();
      return {
        text: payload[0].filter((part) => part[0]).map((part) => part[0]).join("").trim(),
        sourceRomanization: payload[0]?.find((part) => part?.[3])?.[3] ?? null,
      };
    }
    await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** attempt));
  }
  throw new Error(`Translation failed: ${source} -> ${locale}`);
}

const translated = new Array(words.length);
let cursor = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (cursor < words.length) {
    const index = cursor++;
    const word = words[index];
    const [ja, zh, es] = await Promise.all([
      googleTranslate(word.word_ko, "ja", "ko", true),
      googleTranslate(word.word_ko, "zh-CN"),
      googleTranslate(word.word_ko, "es"),
    ]);
    const jaReadingResult = await googleTranslate(ja.text, "en", "ja", true);
    const jaReading = word.word_ko === "고추"
      ? "とうがらし"
      : toHiragana(expandMacrons(jaReadingResult.sourceRomanization ?? ""));
    translated[index] = {
      word,
      romanization: word.word_ko === "고추" ? "gochu" : ja.sourceRomanization,
      ja: { text: word.word_ko === "고추" ? "唐辛子" : ja.text, reading: jaReading || null },
      zh: { text: word.word_ko === "고추" ? "辣椒" : zh.text },
      es: { text: word.word_ko === "고추" ? "chile" : es.text },
    };
  }
}));

const tuples = [];
for (const row of translated) {
  const sourceKey = row.word.word_ko;
  const definition = sourceKey === "고추";
  const sourceEnglish = row.word.word_en;
  tuples.push(`(${sql(sourceKey)},${sql(sourceEnglish)},'ko',${sql(sourceKey)},${sql(sourceKey)},${sql(row.romanization)},${sql(definition ? "음식에 매운맛을 더하는 채소입니다." : null)},${sql(definition ? "고추를 조금 넣어 주세요." : null)},${hangulCount(sourceKey)},${wordsCount(sourceKey)},'hangul','approved')`);
  tuples.push(`(${sql(sourceKey)},${sql(sourceEnglish)},'en',${sql(row.word.word_en)},null,${sql(row.romanization)},${sql(definition ? "A spicy vegetable used to add heat to food." : null)},${sql(definition ? "Please add a little chili pepper." : null)},${letters(row.word.word_en)},${wordsCount(row.word.word_en)},'latin','approved')`);
  tuples.push(`(${sql(sourceKey)},${sql(sourceEnglish)},'ja',${sql(row.ja.text)},${sql(row.ja.reading)},${sql(row.romanization)},${sql(definition ? "料理に辛味を加える野菜です。" : null)},${sql(definition ? "唐辛子を少し入れてください。" : null)},${japaneseCount(row.ja.reading || row.ja.text)},${wordsCount(row.ja.text)},${/[\u4e00-\u9fff]/u.test(row.ja.text) ? "'kanji'" : "'hiragana'"},'approved')`);
  tuples.push(`(${sql(sourceKey)},${sql(sourceEnglish)},'zh-CN',${sql(row.zh.text)},null,${sql(row.romanization)},${sql(definition ? "一种给食物增添辣味的蔬菜。" : null)},${sql(definition ? "请放一点辣椒。" : null)},${hanCount(row.zh.text)},${wordsCount(row.zh.text)},'simplified_chinese','approved')`);
  tuples.push(`(${sql(sourceKey)},${sql(sourceEnglish)},'es',${sql(row.es.text)},null,${sql(row.romanization)},${sql(definition ? "Una verdura picante que añade sabor a la comida." : null)},${sql(definition ? "Añade un poco de chile, por favor." : null)},${letters(row.es.text)},${wordsCount(row.es.text)},'latin','approved')`);
}

const migration = `-- Generated from the 229 enabled learning words plus the required QA word 고추.
-- Translation rows are joined by Korean source text so generated bigint IDs are never hardcoded.
update public.sketchfy_words set word_ko='고양이', normalized_word_ko='고양이', word_en='cat', normalized_word_en='cat', category='동물', syllable_count=3, initial_consonants='ㄱㅇㅇ', romanization='goyangi' where id=1 and word_ko='goyangi';
update public.sketchfy_words set word_ko='강아지', normalized_word_ko='강아지', word_en='dog', normalized_word_en='dog', category='동물', syllable_count=3, initial_consonants='ㄱㅇㅈ', romanization='gangaji' where id=2 and word_ko='gangaji';
update public.sketchfy_words set word_ko='주택', normalized_word_ko='주택', word_en='house', normalized_word_en='house', category='장소', syllable_count=2, initial_consonants='ㅈㅌ', romanization='jutaek' where id=3 and word_ko='jip';
update public.sketchfy_words set word_ko='물', normalized_word_ko='물', word_en='water', normalized_word_en='water', category='음식', syllable_count=1, initial_consonants='ㅁ', romanization='mul' where id=4 and word_ko='mul';
update public.sketchfy_words set word_ko='사과', normalized_word_ko='사과', word_en='apple', normalized_word_en='apple', category='음식', syllable_count=2, initial_consonants='ㅅㄱ', romanization='sagwa' where id=5 and word_ko='sagwa';

insert into public.sketchfy_words (
  word, category, difficulty, hint, enabled, word_ko, word_en,
  normalized_word_ko, normalized_word_en, learning_level, syllable_count,
  initial_consonants, romanization, part_of_speech, definition_ko, definition_en,
  example_ko, example_en, learning_enabled
)
select 'chili pepper','음식','easy',null,true,'고추','chili pepper','고추','chili pepper',
  'beginner',2,'ㄱㅊ','gochu','noun','음식에 매운맛을 더하는 채소입니다.',
  'A spicy vegetable used to add heat to food.','고추를 조금 넣어 주세요.',
  'Please add a little chili pepper.',true
where not exists (select 1 from public.sketchfy_words where word_ko='고추');

with translations (
  word_ko, word_en, locale, translation_text, reading, romanization, definition, example,
  character_count, word_count, script_type, review_status
) as (
  values
  ${tuples.join(",\n  ")}
)
insert into public.sketchfy_word_translations (
  word_id, locale, translation_text, reading, romanization, definition, example,
  character_count, word_count, script_type, review_status
)
select w.id, t.locale, t.translation_text, t.reading, t.romanization, t.definition,
  t.example, t.character_count, t.word_count, t.script_type, t.review_status
from translations t
join public.sketchfy_words w on w.word_ko=t.word_ko and w.word_en=t.word_en
where w.enabled and w.learning_enabled
on conflict (word_id, locale) do update set
  translation_text=excluded.translation_text,
  reading=excluded.reading,
  romanization=excluded.romanization,
  definition=excluded.definition,
  example=excluded.example,
  character_count=excluded.character_count,
  word_count=excluded.word_count,
  script_type=excluded.script_type,
  review_status=excluded.review_status,
  updated_at=now();
`;

await writeFile(
  new URL("../../supabase/migrations/20260728000100_seed_word_translations.sql", import.meta.url),
  migration,
  "utf8",
);
process.stdout.write(`Generated ${tuples.length} translation rows for ${translated.length} words.\n`);
