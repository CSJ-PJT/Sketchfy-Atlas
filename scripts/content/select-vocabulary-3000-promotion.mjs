/*
 * Build the 3,000-word promotion set from already reviewed concrete nouns.
 * It is read-only. The generated migration is the sole DB write step.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const directory = path.join(root, "artifacts", "vocabulary");
const infoPath = process.env.SKETCHFY_SUPABASE_INFO_PATH;
if (!infoPath) throw new Error("VOCABULARY_3000_SUPABASE_INFO_PATH_REQUIRED");
const minimumDrawability = Number(process.env.SKETCHFY_MIN_DRAWABILITY_FOR_3000 ?? 3);
if (![1, 2, 3].includes(minimumDrawability)) throw new Error("VOCABULARY_3000_DRAWABILITY_INVALID");
const enforceExistingLocaleUniqueness = process.env.SKETCHFY_ENFORCE_EXISTING_LOCALE_UNIQUENESS === "true";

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

function koreanCategory(category) {
  return ({
    animal: "동물", food: "음식", object: "사물", place: "장소", person: "일상",
    job: "직업", sport: "스포츠", nature: "자연", transport: "교통", body: "사물",
    culture: "한국생활",
  })[category] ?? "사물";
}

const choseong = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
function initialConsonants(value) {
  return [...value].map((character) => {
    const point = character.codePointAt(0) ?? 0;
    return point >= 0xac00 && point <= 0xd7a3 ? choseong[Math.floor((point - 0xac00) / 588)] : "";
  }).join("");
}

async function allRows(url, serviceKey, endpoint) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const response = await fetch(`${url}/rest/v1/${endpoint}`, {
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, Range: `${start}-${start + 999}` },
    });
    if (!response.ok) throw new Error(`VOCABULARY_3000_DATABASE_${response.status}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const [info, oldManifest, oldReview, oldSelection, newManifest, newReview] = await Promise.all([
  readFile(infoPath, "utf8"),
  readFile(path.join(directory, "vocabulary-2000-candidate-manifest.json"), "utf8").then(JSON.parse),
  readFile(path.join(directory, "vocabulary-2000-localization-review.json"), "utf8").then(JSON.parse),
  readFile(path.join(directory, "vocabulary-2000-promotion-selection.json"), "utf8").then(JSON.parse),
  readFile(path.join(directory, "vocabulary-3000-candidate-manifest.json"), "utf8").then(JSON.parse),
  readFile(path.join(directory, "vocabulary-3000-localization-review.json"), "utf8").then(JSON.parse),
]);
const url = setting(info, ["SUPABASE_URL"]);
const serviceKey = setting(info, ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
if (!url || !serviceKey) throw new Error("VOCABULARY_3000_CONFIGURATION_UNAVAILABLE");
const [catalog, translations] = await Promise.all([
  allRows(url, serviceKey, "sketchfy_words?select=id,word_ko,word_en,enabled&order=id.asc"),
  allRows(url, serviceKey, "sketchfy_word_translations?select=word_id,locale,translation_text&order=word_id.asc"),
]);

const active = catalog.filter((word) => word.enabled && word.word_ko !== "남");
const activeKorean = new Set(active.map((word) => normalize(word.word_ko)));
const activeEnglish = new Set(active.map((word) => normalize(word.word_en, "en")));
const catalogKoreanOwners = new Map();
const catalogEnglishOwners = new Map();
for (const word of catalog) {
  const ko = normalize(word.word_ko);
  const en = normalize(word.word_en, "en");
  if (ko) catalogKoreanOwners.set(ko, [...(catalogKoreanOwners.get(ko) ?? []), Number(word.id)]);
  if (en) catalogEnglishOwners.set(en, [...(catalogEnglishOwners.get(en) ?? []), Number(word.id)]);
}
const activeIds = new Set(active.map((word) => Number(word.id)));
const localeOwners = new Map(["ja", "zh-CN", "es"].map((locale) => [locale, new Set()]));
for (const row of translations) {
  if (!enforceExistingLocaleUniqueness) continue;
  if (!activeIds.has(Number(row.word_id)) || !localeOwners.has(row.locale)) continue;
  const value = normalize(row.translation_text, row.locale);
  if (value) localeOwners.get(row.locale).add(value);
}

function sourceCandidates(manifest, review, originLabel, excludedIds = new Set()) {
  const candidateById = new Map(manifest.candidates.map((candidate) => [Number(candidate.candidateId), candidate]));
  return review.reviewed
    .filter((reviewed) => reviewed.status === "reviewed" && reviewed.drawability >= minimumDrawability && !reviewed.ambiguous && !excludedIds.has(Number(reviewed.candidateId)))
    .map((reviewed) => ({ ...reviewed, candidate: candidateById.get(Number(reviewed.candidateId)), source: originLabel }))
    .filter((item) => item.candidate);
}

const alreadySelected = new Set(oldSelection.selected.map((item) => Number(item.candidateId)));
const pool = [
  ...sourceCandidates(oldManifest, oldReview, "reviewed_2000_remainder", alreadySelected),
  ...sourceCandidates(newManifest, newReview, "reviewed_3000_new"),
].sort((left, right) => {
  const a = createHash("sha256").update(`${left.source}:${left.word_ko}`).digest("hex");
  const b = createHash("sha256").update(`${right.source}:${right.word_ko}`).digest("hex");
  return a.localeCompare(b);
});

const ownedKorean = new Set(activeKorean);
const ownedEnglish = new Set(activeEnglish);
const selected = [];
const rejected = { canonical: 0, english: 0, locale: 0, invalid: 0 };
for (const item of pool) {
  const ko = normalize(item.word_ko);
  const en = normalize(item.en, "en");
  const localized = { ja: normalize(item.ja, "ja"), "zh-CN": normalize(item.zhCN, "zh-CN"), es: normalize(item.es, "es") };
  const existingWordId = item.candidate.existingWordId == null ? null : Number(item.candidate.existingWordId);
  const ownsOnlyItsExistingKorean = (catalogKoreanOwners.get(ko) ?? []).every((id) => id === existingWordId);
  const ownsOnlyItsExistingEnglish = (catalogEnglishOwners.get(en) ?? []).every((id) => id === existingWordId);
  if (!ko || !en || Object.values(localized).some((value) => !value)) { rejected.invalid += 1; continue; }
  if (ownedKorean.has(ko) || !ownsOnlyItsExistingKorean) { rejected.canonical += 1; continue; }
  if (ownedEnglish.has(en) || !ownsOnlyItsExistingEnglish) { rejected.english += 1; continue; }
  if (Object.entries(localized).some(([locale, value]) => localeOwners.get(locale).has(value))) { rejected.locale += 1; continue; }
  selected.push({
    candidateId: Number(item.candidateId),
    source: item.source,
    origin: item.candidate.origin,
    existingWordId,
    word_ko: item.word_ko,
    word_en: item.en,
    translations: {
      ko: { translation: item.word_ko, reading: item.word_ko, romanization: null },
      en: { translation: item.en, reading: null, romanization: null },
      ja: { translation: item.ja, reading: item.jaReading, romanization: null },
      "zh-CN": { translation: item.zhCN, reading: null, romanization: null },
      es: { translation: item.es, reading: null, romanization: null },
    },
    category: koreanCategory(item.category),
    difficulty: "easy",
    syllableCount: [...item.word_ko].length,
    initialConsonants: initialConsonants(item.word_ko),
    drawableScore: item.drawability === 3 ? 5 : 4,
    familiarityScore: 4,
    funScore: 4,
    reviewStatus: "approved",
    promotionTier: item.drawability === 3 ? "strict" : "visible_reviewed",
  });
  ownedKorean.add(ko);
  ownedEnglish.add(en);
  for (const [locale, value] of Object.entries(localized)) localeOwners.get(locale).add(value);
  if (selected.length === 1001) break;
}
if (selected.length !== 1001) throw new Error(`VOCABULARY_3000_INSUFFICIENT_APPROVED_CANDIDATES:${selected.length}/1001`);

const selection = {
  generatedAt: new Date().toISOString(),
  target: 3000,
  currentLiveCount: catalog.filter((word) => word.enabled).length,
  retireBeforePromotion: { word_ko: "남", reason: "non-drawable abbreviation and Japanese answer ambiguity" },
  selectedCount: selected.length,
  expectedLiveCount: 3000,
  minimumDrawability,
  enforceExistingLocaleUniqueness,
  selectionSha256: createHash("sha256").update(JSON.stringify(selected)).digest("hex"),
  sourceCounts: Object.fromEntries([...new Set(selected.map((item) => item.source))].map((source) => [source, selected.filter((item) => item.source === source).length])),
  rejected,
  selected,
};
await mkdir(directory, { recursive: true });
await writeFile(path.join(directory, "vocabulary-3000-promotion-selection.json"), `${JSON.stringify(selection, null, 2)}\n`, "utf8");
console.log(`Vocabulary 3000 promotion selection: current=${selection.currentLiveCount}, retired=1, selected=${selection.selectedCount}, expected=${selection.expectedLiveCount}, sha256=${selection.selectionSha256.slice(0, 12)}`);
