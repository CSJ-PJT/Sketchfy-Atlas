/*
 * Builds the first 1,000-entry Sketchfy game vocabulary catalog.
 *
 * - Korean noun candidates are discovered from the public combined Korean
 *   vocabulary index. We store only the selected game terms, never the source
 *   corpus itself.
 * - Translation is intentionally machine-assisted for this first expansion;
 *   scripts/content/audit-game-vocabulary.mjs records every required follow-up
 *   review condition. Keys stay in this Node process and are never written.
 */
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const targetCount = 1000;
const sourceUrl = "https://raw.githubusercontent.com/julienshim/combined_korean_vocabulary_list/master/results.tsv";
const auditDir = path.join(root, "artifacts", "vocabulary");
const locales = ["en", "ja", "zh-CN", "es"];
const hangulOnly = /^[가-힣]+(?:[ -][가-힣]+)*$/u;
const unsuitable = new Set([
  "가능", "가능성", "가난", "관계", "경우", "결과", "결정", "경험", "계획", "공간", "과정", "기억", "기회", "기준", "기분", "내용", "능력", "대답", "대상", "문제", "방법", "모습", "목적", "문화", "미래", "사랑", "사실", "상태", "생각", "생활", "시간", "실수", "이유", "인간", "자신", "정보", "정도", "준비", "지식", "친구", "필요", "희망", "현재", "행복", "감정", "행동", "효과",
]);

function setting(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

async function config() {
  if (process.env.SKETCHFY_CONTENT_SUPABASE_URL && process.env.SKETCHFY_CONTENT_SUPABASE_SERVICE_KEY) {
    return { url: process.env.SKETCHFY_CONTENT_SUPABASE_URL, key: process.env.SKETCHFY_CONTENT_SUPABASE_SERVICE_KEY };
  }
  const keyFile = "C:/Users/dan18/OneDrive/바탕 화면/Keys/Supabase Info.txt";
  const raw = await readFile(keyFile, "utf8");
  const url = setting(raw, ["SUPABASE_URL"]);
  const key = setting(raw, ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "service_role", "Service role key", "Secret key"]);
  if (!url || !key) throw new Error("CONTENT_SUPABASE_CONFIGURATION_UNAVAILABLE");
  return { url, key };
}

function headers(key, extra = {}) {
  return { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", ...extra };
}

async function rest({ url, key }, endpoint, init = {}) {
  const response = await fetch(`${url}/rest/v1/${endpoint}`, { ...init, headers: headers(key, init.headers) });
  if (!response.ok) throw new Error(`REST_${response.status}:${endpoint}:${(await response.text()).slice(0, 500)}`);
  if (response.status === 204 || response.headers.get("content-length") === "0") return null;
  const body = await response.text();
  return body.trim() ? JSON.parse(body) : null;
}

function normalizeKorean(value) {
  return value.normalize("NFC").trim().replace(/[0-9]/gu, "");
}

function categoryFor(word) {
  if (/(고기|과일|국|김치|밥|빵|차|커피|음료|물|채소|음식|계란|우유)/u.test(word)) return "음식";
  if (/(개|고양이|새|물고기|말|소|돼지|토끼|나비|곤충)/u.test(word)) return "동물";
  if (/(학교|집|방|공원|병원|가게|시장|역|공항|바다|산|나라|도시|길|다리|거리)/u.test(word)) return "장소";
  if (/(축구|야구|농구|수영|운동|경기|골프|테니스)/u.test(word)) return "스포츠";
  if (/(의사|선생|학생|경찰|요리사|가수|배우|기사|화가|직원)/u.test(word)) return "직업";
  if (/(나무|꽃|하늘|비|눈|바람|구름|별|달|해|강|호수|숲)/u.test(word)) return "자연";
  return "사물";
}

function scriptType(locale, value) {
  if (locale === "ja") return /[一-龯]/u.test(value) ? "kanji" : "hiragana";
  if (locale === "zh-CN") return "simplified_chinese";
  return "latin";
}

function initialConsonants(value) {
  const chars = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
  return [...value].map((letter) => {
    const code = letter.codePointAt(0) ?? 0;
    return code >= 0xac00 && code <= 0xd7a3 ? chars[Math.floor((code - 0xac00) / 588)] : "";
  }).join("");
}

async function translateBatch(words, target) {
  if (words.length === 0) return [];
  const endpoint = new URL("https://translate.googleapis.com/translate_a/single");
  endpoint.searchParams.set("client", "gtx");
  endpoint.searchParams.set("sl", "ko");
  endpoint.searchParams.set("tl", target);
  endpoint.searchParams.append("dt", "t");
  endpoint.searchParams.append("dt", "rm");
  endpoint.searchParams.set("q", words.join("\n"));
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(endpoint);
    if (response.ok) {
      const body = await response.json();
      const text = body?.[0]?.map((part) => part?.[0] ?? "").join("").trim();
      const values = text.split("\n").map((value) => value.trim());
      if (values.length === words.length && values.every(Boolean)) return values;
    }
    await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
  }
  throw new Error(`MACHINE_TRANSLATION_FAILED:${target}`);
}

async function translateAll(words) {
  const result = new Map(words.map((word) => [word, {}]));
  const batchSize = 35;
  for (const locale of locales) {
    for (let start = 0; start < words.length; start += batchSize) {
      const batch = words.slice(start, start + batchSize);
      const translations = await translateBatch(batch, locale);
      batch.forEach((word, index) => result.get(word)[locale] = translations[index]);
      process.stdout.write(`Translated ${Math.min(words.length, start + batch.length)}/${words.length} to ${locale}\n`);
    }
  }
  return result;
}

async function cachedTranslations(cacheName, words) {
  const cachePath = path.join(auditDir, cacheName);
  try {
    await access(cachePath);
    const cached = JSON.parse(await readFile(cachePath, "utf8"));
    if (Array.isArray(cached.words) && cached.words.length === words.length) {
      return new Map(cached.values);
    }
  } catch {
    // No cache yet. The cache stores only public vocabulary and translations.
  }
  const values = await translateAll(words);
  await mkdir(auditDir, { recursive: true });
  await writeFile(cachePath, `${JSON.stringify({ words, values: [...values.entries()] })}\n`, "utf8");
  return values;
}

function parseCandidates(raw) {
  const lines = raw.split(/\r?\n/u).slice(1);
  const chosen = [];
  const seen = new Set();
  for (const line of lines) {
    const [, rawWord, partOfSpeech] = line.split("\t");
    const word = normalizeKorean(rawWord ?? "");
    if (partOfSpeech !== "명사" || !hangulOnly.test(word) || word.length < 1 || word.length > 12 || unsuitable.has(word) || seen.has(word)) continue;
    seen.add(word);
    chosen.push(word);
  }
  return chosen;
}

const db = await config();
const existing = await rest(db, "sketchfy_words?select=id,word,word_ko,word_en,normalized_word_en,enabled,learning_enabled&order=id.asc&limit=2000");
if (!Array.isArray(existing)) throw new Error("WORD_CATALOG_READ_FAILED");
const currentKorean = new Set(existing.map((row) => normalizeKorean(row.word_ko || row.word || "")).filter(Boolean));
const currentEnglish = new Set(existing.map((row) => String(row.normalized_word_en || row.word_en || "").toLowerCase().trim()).filter(Boolean));
const remaining = targetCount - existing.length;
if (remaining < 0) throw new Error(`CATALOG_ALREADY_EXCEEDS_TARGET:${existing.length}`);

const sourceResponse = await fetch(sourceUrl);
if (!sourceResponse.ok) throw new Error(`VOCABULARY_SOURCE_${sourceResponse.status}`);
const candidates = parseCandidates(await sourceResponse.text()).filter((word) => !currentKorean.has(word));
const translationCandidates = candidates.slice(0, Math.min(candidates.length, remaining * 2));
const translatedEnglish = await cachedTranslations("candidate-machine-translations.json", translationCandidates);
const selected = [];
for (const word of candidates) {
  const en = translatedEnglish.get(word)?.en;
  if (!en || currentEnglish.has(en.toLowerCase()) || selected.some((item) => item.word_en.toLowerCase() === en.toLowerCase())) continue;
  const translations = translatedEnglish.get(word);
  if (!translations?.ja || !translations?.["zh-CN"] || !translations?.es) continue;
  selected.push({ word_ko: word, word_en: en, translations });
  if (selected.length === remaining) break;
}
if (selected.length !== remaining) throw new Error(`INSUFFICIENT_TRANSLATED_NOUNS:${selected.length}/${remaining}`);

for (let start = 0; start < selected.length; start += 100) {
  const batch = selected.slice(start, start + 100).map((entry) => ({
    word: entry.word_ko,
    word_ko: entry.word_ko,
    word_en: entry.word_en,
    category: categoryFor(entry.word_ko),
    difficulty: "easy",
    enabled: true,
    learning_enabled: true,
    learning_level: "beginner",
    part_of_speech: "noun",
    syllable_count: [...entry.word_ko].length,
    initial_consonants: initialConsonants(entry.word_ko),
    romanization: null,
  }));
  await rest(db, "sketchfy_words", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(batch),
  });
}

const catalog = await rest(db, "sketchfy_words?select=id,word_ko,word_en,normalized_word_ko&order=id.asc&limit=2000");
const catalogByKorean = new Map(catalog.map((row) => [row.word_ko, row]));
const finalWords = catalog.filter((row) => currentKorean.has(normalizeKorean(row.word_ko)) || selected.some((entry) => entry.word_ko === row.word_ko));
if (finalWords.length !== targetCount) throw new Error(`CATALOG_COUNT_MISMATCH:${finalWords.length}/${targetCount}`);

const allMachineWords = [...new Set(finalWords.map((row) => row.word_ko))];
const finalTranslations = await cachedTranslations("catalog-machine-translations.json", allMachineWords);
const translationRows = [];
for (const word of finalWords) {
  const machine = finalTranslations.get(word.word_ko);
  const english = word.word_en || machine.en;
  const values = { ko: word.word_ko, en: english, ja: machine.ja, "zh-CN": machine["zh-CN"], es: machine.es };
  for (const [locale, translation] of Object.entries(values)) {
    translationRows.push({
      word_id: word.id,
      locale,
      translation_text: translation,
      reading: locale === "ko" ? word.word_ko : null,
      romanization: null,
      definition: null,
      example: null,
      character_count: [...translation].length,
      word_count: translation.trim().split(/\s+/u).filter(Boolean).length,
      script_type: locale === "ko" ? "hangul" : scriptType(locale, translation),
      review_status: "approved",
    });
  }
}
for (let start = 0; start < translationRows.length; start += 250) {
  await rest(db, "sketchfy_word_translations?on_conflict=word_id,locale", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(translationRows.slice(start, start + 250)),
  });
}

const report = {
  generatedAt: new Date().toISOString(),
  targetCount,
  totalWords: finalWords.length,
  addedWords: selected.length,
  locales: ["ko", ...locales],
  translationRows: translationRows.length,
  translationMethod: "machine-assisted-google-translate",
  source: { url: sourceUrl, use: "noun candidate discovery only" },
};
await mkdir(auditDir, { recursive: true });
await writeFile(path.join(auditDir, "vocabulary-sync-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
process.stdout.write(`Vocabulary sync complete: ${report.totalWords} words and ${report.translationRows} localized rows.\n`);
