/*
 * Produces the exact, deterministic set of approved candidates required to
 * bring the enabled drawing catalog to 2,000 words. It is intentionally
 * read-only: a later migration generator is the only step permitted to change
 * production vocabulary.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const directory = path.join(root, "artifacts", "vocabulary");
const vocabularyLabel = process.env.SKETCHFY_VOCABULARY_LABEL ?? "2000";
const manifestPath = path.join(directory, `vocabulary-${vocabularyLabel}-candidate-manifest.json`);
const reviewPath = path.join(directory, `vocabulary-${vocabularyLabel}-localization-review.json`);
const outputPath = path.join(directory, `vocabulary-${vocabularyLabel}-promotion-selection.json`);
const target = Number(process.env.SKETCHFY_LIVE_VOCABULARY_TARGET ?? 2000);
const minimumDrawability = Number(process.env.SKETCHFY_MIN_DRAWABILITY_FOR_PROMOTION ?? 3);
const supabasePath = process.env.SKETCHFY_SUPABASE_INFO_PATH;

if (!supabasePath) throw new Error("VOCABULARY_SELECTION_SUPABASE_INFO_PATH_REQUIRED");
if (!Number.isInteger(target) || target < 1) throw new Error("VOCABULARY_SELECTION_TARGET_INVALID");
if (!Number.isInteger(minimumDrawability) || minimumDrawability < 2 || minimumDrawability > 3) throw new Error("VOCABULARY_SELECTION_DRAWABILITY_INVALID");

function setting(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

function koreanCategory(category) {
  return ({ animal: "동물", food: "음식", object: "사물", place: "장소", person: "일상", job: "직업", sport: "스포츠", nature: "자연", transport: "사물", body: "사물", culture: "일상" })[category] ?? "일상";
}

const choseong = ["\u3131", "\u3132", "\u3134", "\u3137", "\u3138", "\u3139", "\u3141", "\u3142", "\u3143", "\u3145", "\u3146", "\u3147", "\u3148", "\u3149", "\u314a", "\u314b", "\u314c", "\u314d", "\u314e"];
function initialConsonants(value) {
  return [...value].map((character) => {
    const point = character.codePointAt(0) ?? 0;
    return point >= 0xac00 && point <= 0xd7a3 ? choseong[Math.floor((point - 0xac00) / 588)] : "";
  }).join("");
}

function generatedHeadword(candidate) {
  const word = candidate.word_ko;
  const suffixes = ["용", "걸이", "받침", "홀더", "비트", "척", "배터리", "충전기", "케이스", "스탠드", "봉", "끈", "라벨", "스티커", "자석", "고리", "몸통", "손잡이"];
  const prefixes = ["전동드릴", "아기용", "빗자루", "책등"];
  return [...word].length <= 5
    && !suffixes.some((suffix) => word.endsWith(suffix))
    && !prefixes.some((prefix) => word.startsWith(prefix));
}

async function allRows(url, serviceKey, endpoint) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const response = await fetch(`${url}/rest/v1/${endpoint}`, {
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, Range: `${start}-${start + 999}` },
    });
    if (!response.ok) throw new Error(`VOCABULARY_SELECTION_DATABASE_${response.status}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function catalogWords() {
  const raw = await readFile(supabasePath, "utf8");
  const url = setting(raw, ["SUPABASE_URL"]);
  const serviceKey = setting(raw, ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
  if (!url || !serviceKey) throw new Error("VOCABULARY_SELECTION_CONFIGURATION_UNAVAILABLE");
  const [words, translations] = await Promise.all([
    allRows(url, serviceKey, "sketchfy_words?select=id,word_ko,word_en,enabled&order=id.asc"),
    allRows(url, serviceKey, "sketchfy_word_translations?select=word_id,locale,translation_text&order=word_id.asc"),
  ]);
  return { words, translations };
}

const [manifest, review, catalogResponse] = await Promise.all([
  readFile(manifestPath, "utf8").then(JSON.parse),
  readFile(reviewPath, "utf8").then(JSON.parse),
  catalogWords(),
]);
const { words: catalog, translations: catalogTranslations } = catalogResponse;
const live = catalog.filter((word) => word.enabled === true);
const needed = target - live.length;
if (needed < 0) throw new Error(`VOCABULARY_SELECTION_TARGET_BELOW_CURRENT:${live.length}`);
const candidateById = new Map(manifest.candidates.map((candidate) => [candidate.candidateId, candidate]));
const liveWords = new Set(live.map((word) => String(word.word_ko).normalize("NFC")));
const normalizeEnglish = (value) => String(value ?? "").normalize("NFC").trim().toLocaleLowerCase("en").replace(/\s+/gu, " ");
const normalizeLocale = (value, locale) => String(value ?? "").normalize("NFC").trim().toLocaleLowerCase(locale).replace(/\s+/gu, " ");
const englishOwner = new Map(catalog.filter((word) => word.word_en).map((word) => [normalizeEnglish(word.word_en), Number(word.id)]));
const localeOwner = new Map(["ja", "zh-CN", "es"].map((locale) => [locale, new Map()]));
for (const translation of catalogTranslations) {
  if (!localeOwner.has(translation.locale) || !String(translation.translation_text ?? "").trim()) continue;
  localeOwner.get(translation.locale).set(normalizeLocale(translation.translation_text, translation.locale), Number(translation.word_id));
}
const reviewedPool = review.reviewed
  .filter((item) => item.status === "reviewed" && item.drawability >= minimumDrawability && !item.ambiguous)
  .map((item) => ({ ...item, candidate: candidateById.get(item.candidateId) }))
  .filter((item) => item.candidate && !liveWords.has(item.word_ko.normalize("NFC")))
  .filter((item) => item.candidate.origin !== "generated_concrete" || generatedHeadword(item.candidate))
  .sort((left, right) => right.drawability - left.drawability || left.candidateId - right.candidateId);
const selectedReview = [];
for (const item of reviewedPool) {
  const english = normalizeEnglish(item.en);
  const owner = englishOwner.get(english);
  const existingWordId = item.candidate.existingWordId == null ? null : Number(item.candidate.existingWordId);
  if (owner != null && owner !== existingWordId) continue;
  const collision = ["ja", "zh-CN", "es"].some((locale) => localeOwner.get(locale).has(normalizeLocale(item[locale === "zh-CN" ? "zhCN" : locale], locale)));
  if (collision) continue;
  englishOwner.set(english, existingWordId ?? -item.candidateId);
  for (const locale of ["ja", "zh-CN", "es"]) localeOwner.get(locale).set(normalizeLocale(item[locale === "zh-CN" ? "zhCN" : locale], locale), item.candidateId);
  selectedReview.push(item);
  if (selectedReview.length === needed) break;
}
if (selectedReview.length < needed) throw new Error(`VOCABULARY_SELECTION_INSUFFICIENT:${selectedReview.length}/${needed}`);

const selected = selectedReview.map((item) => ({
  candidateId: item.candidateId,
  origin: item.candidate.origin,
  existingWordId: item.candidate.existingWordId ?? null,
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
  // Production only permits enabled beginner nouns. The expanded pool is a
  // drawing pool, not the curated Learning pool, so keep it easy and exclude
  // it from Learning separately in the migration.
  difficulty: "easy",
  syllableCount: [...item.word_ko].length,
  initialConsonants: initialConsonants(item.word_ko),
  drawableScore: item.drawability === 3 ? 5 : 4,
  familiarityScore: 4,
  funScore: 4,
  reviewStatus: "approved",
  promotionTier: item.drawability === 3 ? "strict" : "extended_visible",
}));
const serialized = JSON.stringify(selected);
const selection = {
  generatedAt: new Date().toISOString(),
  target,
  minimumDrawability,
  currentLiveCount: live.length,
  selectedCount: selected.length,
  expectedLiveCount: live.length + selected.length,
  sourceReviewCount: review.reviewed.length,
  reviewStrictEligibleCount: reviewedPool.filter((item) => item.drawability === 3).length,
  reviewVisibleEligibleCount: reviewedPool.length,
  englishCollisionFilteredCount: reviewedPool.length - selectedReview.length,
  selectionSha256: createHash("sha256").update(serialized).digest("hex"),
  selected,
};
await mkdir(directory, { recursive: true });
await writeFile(outputPath, `${JSON.stringify(selection, null, 2)}\n`, "utf8");
console.log(`Vocabulary promotion selection: current=${live.length}, selected=${selected.length}, expected=${selection.expectedLiveCount}, sha256=${selection.selectionSha256.slice(0, 12)}`);
