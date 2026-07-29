/*
 * Builds a resumable, read-only candidate manifest for the 2,000-word live
 * drawing pool. This script never writes to Supabase and never enables terms.
 * A later localization review must approve a candidate before it becomes part
 * of a migration or the active random-round pool.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sourceUrl = "https://raw.githubusercontent.com/julienshim/combined_korean_vocabulary_list/master/results.tsv";
const vocabularyLabel = process.env.SKETCHFY_VOCABULARY_LABEL ?? "2000";
const desiredLiveCount = Number(process.env.SKETCHFY_LIVE_VOCABULARY_TARGET ?? 2000);
const candidateMultiplier = Number(process.env.SKETCHFY_CANDIDATE_MULTIPLIER ?? 2);
const outputPath = path.join(root, "artifacts", "vocabulary", `vocabulary-${vocabularyLabel}-candidate-manifest.json`);
const nounPartOfSpeech = String.fromCodePoint(47749, 49324);
const hangulWord = /^[\uac00-\ud7a3]+(?:[ -][\uac00-\ud7a3]+)*$/u;

if (!/^[0-9]+$/u.test(vocabularyLabel) || !Number.isInteger(desiredLiveCount) || desiredLiveCount < 1) throw new Error("LIVE_VOCABULARY_TARGET_INVALID");
if (!Number.isFinite(candidateMultiplier) || candidateMultiplier < 1.25 || candidateMultiplier > 3) throw new Error("CANDIDATE_MULTIPLIER_INVALID");

function setting(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

async function configuration() {
  const infoPath = process.env.SKETCHFY_SUPABASE_INFO_PATH;
  if (!infoPath) throw new Error("VOCABULARY_CANDIDATE_SUPABASE_INFO_PATH_REQUIRED");
  const raw = await readFile(infoPath, "utf8");
  const url = setting(raw, ["SUPABASE_URL"]);
  const serviceKey = setting(raw, ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
  if (!url || !serviceKey) throw new Error("VOCABULARY_CANDIDATE_CONFIGURATION_UNAVAILABLE");
  return { url, serviceKey };
}

async function getAllWords(config) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const response = await fetch(`${config.url}/rest/v1/sketchfy_words?select=id,word_ko,enabled&order=id.asc`, {
      headers: {
        apikey: config.serviceKey,
        authorization: `Bearer ${config.serviceKey}`,
        Range: `${start}-${start + 999}`,
      },
    });
    if (!response.ok) throw new Error(`VOCABULARY_CANDIDATE_DATABASE_${response.status}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

function normalizeKorean(value) {
  return String(value ?? "").normalize("NFC").trim().replace(/[0-9]/gu, "");
}

function isCandidateWord(word) {
  if (!hangulWord.test(word)) return false;
  const visibleLength = [...word].filter((character) => character !== " " && character !== "-").length;
  if (visibleLength < 1 || visibleLength > 8) return false;
  // Semantic suitability is determined by the dedicated localization reviewer.
  // A suffix-only filter would wrongly discard concrete words such as 성 or 수도.
  return true;
}

function parseSource(source) {
  const candidates = new Map();
  for (const line of source.split(/\r?\n/u).slice(1)) {
    const [rankRaw, rawWord, partOfSpeech] = line.split("\t");
    const word = normalizeKorean(rawWord);
    const rank = Number(rankRaw);
    if (partOfSpeech !== nounPartOfSpeech || !Number.isSafeInteger(rank) || rank <= 0 || !isCandidateWord(word)) continue;
    const current = candidates.get(word);
    if (!current || rank < current.sourceRank) candidates.set(word, { word_ko: word, sourceRank: rank });
  }
  return [...candidates.values()].sort((left, right) => left.sourceRank - right.sourceRank || left.word_ko.localeCompare(right.word_ko, "ko"));
}

const config = await configuration();
const [existingWords, sourceResponse] = await Promise.all([
  getAllWords(config),
  fetch(sourceUrl),
]);
if (!sourceResponse.ok) throw new Error(`VOCABULARY_CANDIDATE_SOURCE_${sourceResponse.status}`);

const currentKorean = new Set(existingWords.map((word) => normalizeKorean(word.word_ko)).filter(Boolean));
const activeLiveCount = existingWords.filter((word) => word.enabled).length;
const requiredAdditionalLiveWords = Math.max(0, desiredLiveCount - activeLiveCount);
const requestedCandidateCount = Math.ceil(requiredAdditionalLiveWords * candidateMultiplier);
const parsedCandidates = parseSource(await sourceResponse.text()).filter((candidate) => !currentKorean.has(candidate.word_ko));
const inactiveCandidates = existingWords
  .filter((word) => !word.enabled && normalizeKorean(word.word_ko))
  .map((word) => ({
    word_ko: normalizeKorean(word.word_ko),
    sourceRank: null,
    origin: "existing_inactive",
    existingWordId: Number(word.id),
  }));
const allCandidates = [
  ...inactiveCandidates,
  ...parsedCandidates.map((candidate) => ({ ...candidate, origin: "new_source", existingWordId: null })),
];
if (allCandidates.length < requestedCandidateCount) {
  throw new Error(`VOCABULARY_CANDIDATE_POOL_TOO_SMALL_${allCandidates.length}_${requestedCandidateCount}`);
}

const report = {
  generatedAt: new Date().toISOString(),
  source: { url: sourceUrl, role: "Korean noun candidate discovery only" },
  targetLiveCount: desiredLiveCount,
  currentCatalogCount: existingWords.length,
  currentLiveCount: activeLiveCount,
  requiredAdditionalLiveWords,
  requestedCandidateCount,
  availableCandidateCount: allCandidates.length,
  existingInactiveCandidateCount: inactiveCandidates.length,
  newSourceCandidateCount: parsedCandidates.length,
  candidateCount: requestedCandidateCount,
  candidates: allCandidates.slice(0, requestedCandidateCount).map((candidate, index) => ({
    candidateId: index + 1,
    ...candidate,
    status: "pending_localization_review",
  })),
  mutation: "none",
};

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`Vocabulary candidate manifest: currentLive=${activeLiveCount}, required=${requiredAdditionalLiveWords}, candidates=${report.candidateCount}`);
