/*
 * Reviews a small, resumable batch of candidate Korean nouns for the 2,000
 * word drawing pool. Results stay in an artifact manifest until a separate
 * migration-generation and verification stage approves them for production.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const vocabularyLabel = process.env.SKETCHFY_VOCABULARY_LABEL ?? "2000";
const candidatePath = path.join(root, "artifacts", "vocabulary", `vocabulary-${vocabularyLabel}-candidate-manifest.json`);
const outputPath = path.join(root, "artifacts", "vocabulary", `vocabulary-${vocabularyLabel}-localization-review.json`);
const startArgument = process.argv.find((value) => value.startsWith("--start="));
const limitArgument = process.argv.find((value) => value.startsWith("--limit="));
const start = startArgument ? Number(startArgument.slice("--start=".length)) : 1;
const limit = limitArgument ? Number(limitArgument.slice("--limit=".length)) : 12;

if (!Number.isInteger(start) || start < 1) throw new Error("VOCABULARY_REVIEW_START_INVALID");
// Twenty 12-item review groups provide useful throughput while keeping every
// request small enough for the model to return strict JSON reliably.
if (!Number.isInteger(limit) || limit < 1 || limit > 240) throw new Error("VOCABULARY_REVIEW_LIMIT_INVALID");

function chunks(values, size) {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, index) => values.slice(index * size, (index + 1) * size));
}

function setting(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

async function configuration() {
  const supabasePath = process.env.SKETCHFY_SUPABASE_INFO_PATH;
  const openAiPath = process.env.SKETCHFY_OPENAI_INFO_PATH;
  if (!supabasePath || !openAiPath) throw new Error("VOCABULARY_REVIEW_INFO_PATH_REQUIRED");
  const [supabaseRaw, openAiRaw] = await Promise.all([readFile(supabasePath, "utf8"), readFile(openAiPath, "utf8")]);
  const url = setting(supabaseRaw, ["SUPABASE_URL"]);
  const serviceKey = setting(supabaseRaw, ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
  const apiKey = setting(openAiRaw, ["OPENAI_API_KEY", "API_KEY", "OpenAI API Key"]) ?? openAiRaw.match(/sk-[A-Za-z0-9_-]{20,}/)?.[0] ?? null;
  if (!url || !serviceKey || !apiKey) throw new Error("VOCABULARY_REVIEW_CONFIGURATION_UNAVAILABLE");
  return { url, serviceKey, apiKey };
}

function clean(value) {
  return String(value ?? "").replace(/\s+/gu, " ").trim();
}

function hasHangul(value) {
  return [...String(value)].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code >= 0xac00 && code <= 0xd7a3;
  });
}

function validJapaneseReading(value) {
  return /^[\u3041-\u3096\u309d-\u309e\u30a1-\u30fa\u30fc\s]+$/u.test(clean(value));
}

async function allWords(config) {
  const rows = [];
  for (let startAt = 0; ; startAt += 1000) {
    const response = await fetch(`${config.url}/rest/v1/sketchfy_words?select=word_ko&order=id.asc`, {
      headers: { apikey: config.serviceKey, authorization: `Bearer ${config.serviceKey}`, Range: `${startAt}-${startAt + 999}` },
    });
    if (!response.ok) throw new Error(`VOCABULARY_REVIEW_DATABASE_${response.status}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function requestReview(apiKey, candidates) {
  const system = `You are the editorial board for a Korean draw-and-guess game. Return JSON only: {"items":[{"candidateId":number,"en":string,"ja":string,"jaReading":string,"zhCN":string,"es":string,"category":"animal|food|object|place|person|job|sport|nature|transport|body|culture|abstract","drawability":0|1|2|3,"ambiguous":boolean}]}. Translate Korean nouns to common, natural target-language game words. Japanese must be Japanese, jaReading must be the Japanese pronunciation in hiragana or katakana, and Simplified Chinese must not contain Korean Hangul. A 3 is a concrete beginner-friendly object, animal, food, place, person, body part, vehicle, or natural phenomenon that can be drawn in 60 seconds. A 2 is visible but context-dependent; 1 is difficult; 0 is grammatical, abstract, temporal, relational, offensive, or unsuitable. Mark ambiguous true if the Korean source needs an unresolved sense choice. Do not use articles, explanations, punctuation-only values, or Korean sound-alikes as Japanese.`;
  const payload = { items: candidates.map((candidate) => ({ candidateId: candidate.candidateId, ko: candidate.word_ko })) };
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          model: process.env.SKETCHFY_LOCALIZATION_MODEL ?? "gpt-4.1-mini",
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(payload) }],
        }),
      });
      if (!response.ok) throw new Error(`VOCABULARY_REVIEW_OPENAI_${response.status}`);
      const body = await response.json();
      const items = JSON.parse(body.choices?.[0]?.message?.content ?? "{}").items;
      if (!Array.isArray(items) || items.length !== candidates.length) throw new Error("VOCABULARY_REVIEW_RESPONSE_LENGTH_INVALID");
      return items;
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`VOCABULARY_REVIEW_OPENAI_UNAVAILABLE_${lastError?.name ?? "unknown"}`);
}

const config = await configuration();
const candidateManifest = JSON.parse(await readFile(candidatePath, "utf8"));
const existing = new Set((await allWords(config)).map((word) => clean(word.word_ko).normalize("NFC")).filter(Boolean));
let current = { generatedAt: null, candidateManifestGeneratedAt: candidateManifest.generatedAt, reviewed: [] };
try {
  current = JSON.parse(await readFile(outputPath, "utf8"));
} catch {
  // The first batch creates the review manifest.
}
for (const item of current.reviewed ?? []) {
  if (item.status === "validation_failed" && item.category === "abstract" && [0, 1, 2, 3].includes(Number(item.drawability))) {
    item.status = "reviewed";
  }
}

const reviewedIds = new Set((current.reviewed ?? []).map((item) => Number(item.candidateId)));
const pending = (candidateManifest.candidates ?? [])
  .filter((candidate) => candidate.candidateId >= start && !reviewedIds.has(Number(candidate.candidateId)))
  .slice(0, limit);
if (pending.length === 0) throw new Error("VOCABULARY_REVIEW_NO_PENDING_CANDIDATES");

const returned = (await Promise.all(chunks(pending, 12).map((batch) => requestReview(config.apiKey, batch)))).flat();
const returnedById = new Map(returned.map((item) => [Number(item.candidateId), item]));
const reviewed = [...(current.reviewed ?? [])];
for (const candidate of pending) {
  const item = returnedById.get(candidate.candidateId);
  if (!item) throw new Error("VOCABULARY_REVIEW_RESPONSE_ID_INVALID");
  const normalized = {
    candidateId: candidate.candidateId,
    word_ko: candidate.word_ko,
    sourceRank: candidate.sourceRank,
    origin: candidate.origin,
    existingWordId: candidate.existingWordId ?? null,
    en: clean(item.en),
    ja: clean(item.ja),
    jaReading: clean(item.jaReading),
    zhCN: clean(item.zhCN),
    es: clean(item.es),
    category: clean(item.category),
    drawability: Number(item.drawability),
    ambiguous: item.ambiguous === true,
  };
  const valid = [normalized.en, normalized.ja, normalized.jaReading, normalized.zhCN, normalized.es].every(Boolean)
    && !hasHangul(normalized.ja)
    && !hasHangul(normalized.zhCN)
    && validJapaneseReading(normalized.jaReading)
    && ["animal", "food", "object", "place", "person", "job", "sport", "nature", "transport", "body", "culture", "abstract"].includes(normalized.category)
    && [0, 1, 2, 3].includes(normalized.drawability)
    && (candidate.origin === "existing_inactive" || !existing.has(normalized.word_ko.normalize("NFC")));
  reviewed.push({ ...normalized, status: valid ? "reviewed" : "validation_failed", eligibleForPromotion: valid && normalized.drawability === 3 && !normalized.ambiguous });
}

reviewed.sort((left, right) => left.candidateId - right.candidateId);
const report = {
  generatedAt: new Date().toISOString(),
  candidateManifestGeneratedAt: candidateManifest.generatedAt,
  targetLiveCount: candidateManifest.targetLiveCount,
  reviewedCount: reviewed.length,
  eligibleForPromotionCount: reviewed.filter((item) => item.eligibleForPromotion).length,
  validationFailedCount: reviewed.filter((item) => item.status === "validation_failed").length,
  reviewed,
};
await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`Vocabulary review batch: reviewed=${report.reviewedCount}, eligible=${report.eligibleForPromotionCount}, nextCandidateId=${pending.at(-1).candidateId + 1}`);
