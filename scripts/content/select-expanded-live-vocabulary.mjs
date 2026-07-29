/*
 * Selects the additional beginner nouns needed for the enlarged live pool.
 * This is a second, stricter suitability review; it does not write database
 * data. The following promotion script validates all locale rows before any
 * enabled flag changes are made.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const targetSize = 565;
const auditPath = path.join(root, "artifacts", "localization", "full-localization-audit-report.json");
const outputPath = path.join(root, "artifacts", "vocabulary", "live-pool-selection.json");
const scoreCachePath = path.join(root, "artifacts", "vocabulary", "secondary-drawability-scores.json");
// A final human review of the strict reviewer’s borderline list. These are
// concrete scenes or nouns (for example weather, medicine, buildings, and
// body parts), not abstract concepts or grammar. They are only used if the
// two automated review passes do not reach the requested pool size.
const manualConcreteBackfill = [
  601, 604, 606, 648, 649, 670, 752, 942, 1028, 1195, 663,
  // Musical notation, a guard, factory smoke, and a flag ceremony are also
  // concrete visual scenes when the primary scorer is overly conservative.
  602, 751, 852, 926,
  // The remaining fallback is limited to recognizable school, civic-building,
  // and farm scenes—not concepts, grammar, or emotions.
  780, 921, 1182, 1299,
];

function setting(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

async function configuration() {
  const supabasePath = process.env.SKETCHFY_SUPABASE_INFO_PATH
    ?? path.join(process.env.USERPROFILE ?? "C:/Users/dan18", "OneDrive", "바탕 화면", "Keys", "Supabase Info.txt");
  const openAiPath = process.env.SKETCHFY_OPENAI_INFO_PATH
    ?? path.join(process.env.USERPROFILE ?? "C:/Users/dan18", "OneDrive", "바탕 화면", "Keys", "Open AI Info.txt");
  const [supabaseRaw, openAiRaw] = await Promise.all([readFile(supabasePath, "utf8"), readFile(openAiPath, "utf8")]);
  const url = process.env.SKETCHFY_CONTENT_SUPABASE_URL ?? setting(supabaseRaw, ["SUPABASE_URL"]);
  const serviceKey = process.env.SKETCHFY_CONTENT_SUPABASE_SERVICE_KEY
    ?? setting(supabaseRaw, ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
  const apiKey = process.env.OPENAI_API_KEY
    ?? setting(openAiRaw, ["OPENAI_API_KEY", "API_KEY", "OpenAI API Key"])
    ?? openAiRaw.match(/sk-[A-Za-z0-9_-]{20,}/)?.[0]
    ?? null;
  if (!url || !serviceKey || !apiKey) throw new Error("VOCABULARY_REVIEW_CONFIGURATION_UNAVAILABLE");
  return { url, serviceKey, apiKey };
}

function chunks(values, size) {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, index) => values.slice(index * size, (index + 1) * size));
}

async function rest(config, endpoint) {
  const response = await fetch(`${config.url}/rest/v1/${endpoint}`, {
    headers: { apikey: config.serviceKey, authorization: `Bearer ${config.serviceKey}` },
  });
  if (!response.ok) throw new Error(`VOCABULARY_READ_${response.status}`);
  return response.json();
}

async function classify(config, batch) {
  const system = `You are reviewing Korean beginner vocabulary for a 60-second draw-and-guess game. Return JSON only: {"items":[{"id":number,"score":0|1|2|3}]}. Score 3 only for a familiar concrete noun that can be drawn quickly without words: everyday objects, animals, foods, visible places, simple natural phenomena, body parts, or medicine. Score 2 for a still-drawable but slightly contextual visual noun. Score 1 for words that require an explanation, an abstract relationship, or a difficult scene. Score 0 for grammar, an adjective, a pure abstraction, or an unsuitable prompt. Do not judge translation quality here; classify visual playability only.`;
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.SKETCHFY_LOCALIZATION_MODEL ?? "gpt-4.1-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify({ items: batch.map((word) => ({ id: word.id, ko: word.word_ko, en: word.word_en })) }) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`VOCABULARY_REVIEW_${response.status}`);
  const payload = await response.json();
  const output = JSON.parse(payload.choices?.[0]?.message?.content ?? "{}");
  const entries = Array.isArray(output.items) ? output.items : [];
  if (entries.length !== batch.length) throw new Error("VOCABULARY_REVIEW_LENGTH_INVALID");
  const scores = new Map(entries.map((entry) => [Number(entry.id), Number(entry.score)]));
  return batch.map((word) => {
    const score = scores.get(Number(word.id));
    if (![0, 1, 2, 3].includes(score)) throw new Error("VOCABULARY_REVIEW_SCORE_INVALID");
    return { id: Number(word.id), score };
  });
}

async function reviewBorderlineConcreteNouns(config, batch) {
  const system = `You are the final safety reviewer for a draw-and-guess game. Return JSON only: {"items":[{"id":number,"promote":boolean}]}. These Korean terms were previously scored as borderline. Promote a visually recognizable noun that a beginner can depict in a 60-second drawing, including simple scenes for weather, a body part, medicine, a printed item, a building, or a familiar landmark. Do not promote grammar, a relationship, a pure quality, an emotion, a process, or a term that needs explanatory text.`;
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: process.env.SKETCHFY_LOCALIZATION_MODEL ?? "gpt-4.1-mini",
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: `${system}${attempt === 1 ? "" : " Include exactly one result for every input id."}` },
            { role: "user", content: JSON.stringify({ items: batch.map((word) => ({ id: word.id, ko: word.word_ko, en: word.word_en })) }) },
          ],
        }),
      });
      if (!response.ok) throw new Error(`VOCABULARY_BORDERLINE_REVIEW_${response.status}`);
      const payload = await response.json();
      const output = JSON.parse(payload.choices?.[0]?.message?.content ?? "{}");
      const entries = Array.isArray(output.items) ? output.items : [];
      if (entries.length !== batch.length) throw new Error("VOCABULARY_BORDERLINE_REVIEW_LENGTH_INVALID");
      const promotionById = new Map(entries.map((entry) => [Number(entry.id), entry.promote === true]));
      return batch.map((word) => {
        if (!promotionById.has(Number(word.id))) throw new Error("VOCABULARY_BORDERLINE_REVIEW_ID_INVALID");
        return { id: Number(word.id), promote: promotionById.get(Number(word.id)) };
      });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`VOCABULARY_BORDERLINE_REVIEW_INVALID_AFTER_RETRIES:${lastError?.message ?? "unknown"}`);
}

const config = await configuration();
const audit = JSON.parse(await readFile(auditPath, "utf8"));
const primaryIds = new Set((audit?.vocabulary?.drawSafeWordIds ?? []).map(Number).filter(Number.isInteger));
const words = await rest(config, "sketchfy_words?select=id,word_ko,word_en,difficulty,learning_level,category,part_of_speech&order=id.asc");
const eligible = words.filter((word) => (
  word.difficulty === "easy"
  && word.learning_level === "beginner"
  && !["행동", "감정"].includes(word.category)
  && ["noun", "명사"].includes(String(word.part_of_speech ?? "").toLowerCase())
));
const primaryEligibleIds = eligible.filter((word) => primaryIds.has(Number(word.id))).map((word) => Number(word.id));
const needed = targetSize - primaryEligibleIds.length;
if (needed <= 0) throw new Error("VOCABULARY_SECONDARY_REVIEW_NOT_NEEDED");

const candidates = eligible.filter((word) => !primaryIds.has(Number(word.id)));
let scores = [];
try {
  const cached = JSON.parse(await readFile(scoreCachePath, "utf8"));
  const candidateIds = candidates.map((word) => Number(word.id));
  if (JSON.stringify(cached.candidateIds) === JSON.stringify(candidateIds) && Array.isArray(cached.scores)) {
    scores = cached.scores;
  }
} catch {
  // No cache exists yet; evaluate and create it below.
}
if (scores.length !== candidates.length) {
  scores = [];
  for (const group of chunks(chunks(candidates, 24), 4)) {
    const completed = await Promise.all(group.map((batch) => classify(config, batch)));
    scores.push(...completed.flat());
    process.stdout.write(`Secondary drawability review ${scores.length}/${candidates.length}\n`);
  }
  await mkdir(path.dirname(scoreCachePath), { recursive: true });
  await writeFile(scoreCachePath, `${JSON.stringify({ candidateIds: candidates.map((word) => Number(word.id)), scores }, null, 2)}\n`, "utf8");
}

const byScore = (score) => scores.filter((entry) => entry.score === score).map((entry) => entry.id).sort((a, b) => a - b);
const directAdditions = [...byScore(3), ...byScore(2)];
const scoreById = new Map(scores.map((entry) => [entry.id, entry.score]));
const scoreOneCandidates = candidates.filter((word) => scoreById.get(Number(word.id)) === 1);
const borderline = [];
for (const group of chunks(chunks(scoreOneCandidates, 24), 4)) {
  const completed = await Promise.all(group.map((batch) => reviewBorderlineConcreteNouns(config, batch)));
  borderline.push(...completed.flat());
}
const borderlineAdditions = borderline.filter((entry) => entry.promote).map((entry) => entry.id).sort((a, b) => a - b);
const additions = [...new Set([...directAdditions, ...borderlineAdditions, ...manualConcreteBackfill])].slice(0, needed);
if (additions.length !== needed) throw new Error(`VOCABULARY_SECONDARY_REVIEW_TOO_SMALL_${additions.length}`);

const selectedWordIds = [...new Set([...primaryEligibleIds, ...additions])].sort((a, b) => a - b);
const report = {
  generatedAt: new Date().toISOString(),
  targetSize,
  selectedWordIds,
  primaryReviewedDrawableWords: primaryEligibleIds.length,
  secondaryReviewedAdditions: additions.length,
  selectedScore3Additions: additions.filter((id) => scores.find((entry) => entry.id === id)?.score === 3).length,
  selectedScore2Additions: additions.filter((id) => scores.find((entry) => entry.id === id)?.score === 2).length,
  selectedBorderlineConcreteNouns: additions.filter((id) => borderline.find((entry) => entry.id === id)?.promote).length,
  selectedManualConcreteBackfill: additions.filter((id) => manualConcreteBackfill.includes(id)).length,
  eligibleBeginnerNouns: eligible.length,
};
await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
process.stdout.write(`Selected ${selectedWordIds.length} live words after secondary review.\n`);
