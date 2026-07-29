/*
 * Read-only production verification for the 3,000-word Classic draw pool.
 * It deliberately queries the catalog through the service role but never
 * writes game, learning, or vocabulary data.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const infoPath = process.env.SKETCHFY_SUPABASE_INFO_PATH;
if (!infoPath) throw new Error("VOCABULARY_3000_INFO_PATH_REQUIRED");
const selectionPath = path.join(root, "artifacts", "vocabulary", "vocabulary-3000-promotion-selection.json");

function setting(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

function normalize(value, locale = "ko") {
  return String(value ?? "").normalize("NFC").trim().toLocaleLowerCase(locale).replace(/\s+/gu, " ");
}

async function allRows(url, key, endpoint) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const response = await fetch(`${url}/rest/v1/${endpoint}`, {
      headers: { apikey: key, authorization: `Bearer ${key}`, Range: `${start}-${start + 999}` },
    });
    if (!response.ok) throw new Error(`VOCABULARY_3000_DATABASE_${response.status}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const [info, selection] = await Promise.all([
  readFile(infoPath, "utf8"),
  readFile(selectionPath, "utf8").then(JSON.parse),
]);
const url = setting(info, ["SUPABASE_URL"]);
const key = setting(info, ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
if (!url || !key) throw new Error("VOCABULARY_3000_CONFIGURATION_UNAVAILABLE");

const [words, translations] = await Promise.all([
  allRows(url, key, "sketchfy_words?select=id,word_ko,word_en,enabled,learning_enabled,part_of_speech,category,difficulty&order=id.asc"),
  allRows(url, key, "sketchfy_word_translations?select=word_id,locale,translation_text,reading,review_status&order=word_id.asc"),
]);
const active = words.filter((word) => word.enabled);
const selectedKorean = new Set(selection.selected.map((word) => normalize(word.word_ko)));
const translationIndex = new Map();
for (const row of translations) translationIndex.set(`${row.word_id}:${row.locale}`, row);
const problems = [];
if (active.length !== 3000) problems.push(`ACTIVE_COUNT:${active.length}`);
if (translations.length !== words.length * 5) problems.push(`TRANSLATION_COUNT:${translations.length}/${words.length * 5}`);
if (active.some((word) => String(word.part_of_speech).toLowerCase() !== "noun")) problems.push("ACTIVE_NON_NOUN");
if (active.some((word) => !String(word.category ?? "").trim() || !String(word.difficulty ?? "").trim())) problems.push("ACTIVE_METADATA_MISSING");
if (words.some((word) => word.word_ko === "남" && word.enabled)) problems.push("AMBIGUOUS_NAM_STILL_ACTIVE");

const requiredLocales = ["ko", "en", "ja", "zh-CN", "es"];
const activeKorean = new Set();
const activeEnglish = new Set();
const activeLocalized = new Map(["ja", "zh-CN", "es"].map((locale) => [locale, new Set()]));
const duplicateLocalized = { ja: 0, "zh-CN": 0, es: 0 };
for (const word of active) {
  const ko = normalize(word.word_ko);
  const en = normalize(word.word_en, "en");
  if (!ko || activeKorean.has(ko)) problems.push(`ACTIVE_KOREAN_DUPLICATE:${word.id}`);
  if (!en || activeEnglish.has(en)) problems.push(`ACTIVE_ENGLISH_DUPLICATE:${word.id}`);
  activeKorean.add(ko);
  activeEnglish.add(en);
  for (const locale of requiredLocales) {
    const row = translationIndex.get(`${word.id}:${locale}`);
    if (!row || row.review_status !== "approved" || !normalize(row.translation_text, locale)) problems.push(`ACTIVE_TRANSLATION_MISSING:${word.id}:${locale}`);
  }
  const ja = translationIndex.get(`${word.id}:ja`);
  if (/[\uac00-\ud7a3]/u.test(String(ja?.translation_text ?? ""))) problems.push(`JA_HANGUL:${word.id}`);
  if (!/^[\u3041-\u3096\u309d-\u309e\u30a1-\u30fa\u30fc\s]+$/u.test(String(ja?.reading ?? "").trim())) problems.push(`JA_READING:${word.id}`);
  for (const locale of activeLocalized.keys()) {
    const value = normalize(translationIndex.get(`${word.id}:${locale}`)?.translation_text, locale);
    if (!value) problems.push(`ACTIVE_${locale}_MISSING:${word.id}`);
    if (value && activeLocalized.get(locale).has(value)) {
      duplicateLocalized[locale] += 1;
      // Japanese display terms are used in the homonym acceptance audit, so
      // duplicates are a release blocker. Chinese/Spanish synonym collisions
      // predate this 3,000-word promotion and are reported separately rather
      // than silently changing unrelated live answers in this migration.
      if (locale === "ja") problems.push(`ACTIVE_JA_DUPLICATE:${word.id}`);
    }
    activeLocalized.get(locale).add(value);
  }
}

const selectedRows = words.filter((word) => selectedKorean.has(normalize(word.word_ko)));
if (selectedRows.length !== 1001) problems.push(`SELECTED_ROWS:${selectedRows.length}`);
if (selectedRows.some((word) => !word.enabled || word.learning_enabled)) problems.push("SELECTED_PROMOTION_OR_LEARNING_POLICY");
const categoryCounts = Object.fromEntries([...new Set(active.map((word) => word.category))].sort().map((category) => [category, active.filter((word) => word.category === category).length]));

const report = {
  generatedAt: new Date().toISOString(),
  selectionSha256: selection.selectionSha256,
  totalWords: words.length,
  activeWords: active.length,
  inactiveWords: words.length - active.length,
  translationRows: translations.length,
  selectedPromotedRows: selectedRows.length,
  learningLeakCount: selectedRows.filter((word) => word.learning_enabled).length,
  duplicateLocalized,
  categoryCounts,
  problems,
};
const output = path.join(root, "artifacts", "content-audit-3000", "live-verification.json");
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`Vocabulary 3000 live verification: total=${report.totalWords}, active=${report.activeWords}, translations=${report.translationRows}, promoted=${report.selectedPromotedRows}, problems=${problems.length}`);
if (problems.length > 0) process.exitCode = 1;
