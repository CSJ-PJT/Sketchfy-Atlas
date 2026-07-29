/*
 * Read-only semantic review for the live drawing vocabulary. It deliberately
 * never writes to Supabase: reviewers receive a report first, and corrections
 * are handled by a separate, explicitly approved pass.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const limitArgument = process.argv.find((value) => value.startsWith("--limit="));
const offsetArgument = process.argv.find((value) => value.startsWith("--offset="));
const afterIdArgument = process.argv.find((value) => value.startsWith("--after-id="));
const limit = limitArgument ? Number(limitArgument.slice("--limit=".length)) : 120;
const offset = offsetArgument ? Number(offsetArgument.slice("--offset=".length)) : 0;
const afterId = afterIdArgument ? Number(afterIdArgument.slice("--after-id=".length)) : null;
if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("QUALITY_AUDIT_LIMIT_INVALID");
if (!Number.isInteger(offset) || offset < 0) throw new Error("QUALITY_AUDIT_OFFSET_INVALID");
if (afterId !== null && (!Number.isInteger(afterId) || afterId < 0)) throw new Error("QUALITY_AUDIT_AFTER_ID_INVALID");

function setting(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

async function configuration() {
  const keyDirectory = path.join(process.env.USERPROFILE ?? "C:/Users/dan18", "OneDrive", "바탕 화면", "Keys");
  const supabasePath = process.env.SKETCHFY_SUPABASE_INFO_PATH ?? path.join(keyDirectory, "Supabase Info.txt");
  const openAiPath = process.env.SKETCHFY_OPENAI_INFO_PATH ?? path.join(keyDirectory, "Open AI Info.txt");
  const [supabaseRaw, openAiRaw] = await Promise.all([readFile(supabasePath, "utf8"), readFile(openAiPath, "utf8")]);
  const url = process.env.SKETCHFY_CONTENT_SUPABASE_URL ?? setting(supabaseRaw, ["SUPABASE_URL"]);
  const serviceKey = process.env.SKETCHFY_CONTENT_SUPABASE_SERVICE_KEY
    ?? setting(supabaseRaw, ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
  const apiKey = process.env.OPENAI_API_KEY
    ?? setting(openAiRaw, ["OPENAI_API_KEY", "API_KEY", "OpenAI API Key"])
    ?? openAiRaw.match(/sk-[A-Za-z0-9_-]{20,}/)?.[0];
  if (!url || !serviceKey || !apiKey) throw new Error("QUALITY_AUDIT_CONFIGURATION_UNAVAILABLE");
  return { url, serviceKey, apiKey };
}

async function rest(config, endpoint, range = null) {
  const response = await fetch(`${config.url}/rest/v1/${endpoint}`, {
    headers: {
      apikey: config.serviceKey,
      authorization: `Bearer ${config.serviceKey}`,
      ...(range ? { Range: range } : {}),
    },
  });
  if (!response.ok) throw new Error(`QUALITY_AUDIT_DATABASE_${response.status}`);
  return response.json();
}

async function allRows(config, endpoint) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const page = await rest(config, endpoint, `${start}-${start + 999}`);
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

function chunks(values, size) {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, index) => values.slice(index * size, (index + 1) * size));
}

async function inspectBatch(apiKey, batch) {
  const system = `You are a senior localization QA editor for a Korean draw-and-guess game. Check whether each English, Japanese, Simplified Chinese, and Spanish translation correctly expresses the Korean noun's ordinary drawable sense. Japanese reading must match the Japanese term. Return JSON only: {"items":[{"id":number,"grade":"pass"|"review"|"fail","issues":[{"locale":"en"|"ja"|"zh-CN"|"es","code":"wrong_meaning"|"source_echo"|"wrong_script"|"reading_mismatch"|"unnatural","suggestion":string}]}]}. Use pass when each language is usable. Use review for ambiguity, regional wording, or a questionable but plausible translation. Use fail only for a wrong meaning, source-language copy, wrong script, or broken reading. Do not invent issues.`;
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.SKETCHFY_LOCALIZATION_MODEL ?? "gpt-4.1-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify({ items: batch }) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`QUALITY_AUDIT_OPENAI_${response.status}`);
  const payload = await response.json();
  const output = JSON.parse(payload.choices?.[0]?.message?.content ?? "{}");
  const items = Array.isArray(output.items) ? output.items : [];
  if (items.length !== batch.length) throw new Error("QUALITY_AUDIT_BATCH_LENGTH_INVALID");
  const byId = new Map(items.map((item) => [Number(item.id), item]));
  return batch.map((word) => {
    const result = byId.get(word.id);
    if (!result || !["pass", "review", "fail"].includes(result.grade) || !Array.isArray(result.issues)) {
      throw new Error("QUALITY_AUDIT_RESPONSE_INVALID");
    }
    return { id: word.id, word_ko: word.word_ko, grade: result.grade, issues: result.issues };
  });
}

const config = await configuration();
const [words, translations] = await Promise.all([
  allRows(config, "sketchfy_words?select=id,word_ko,enabled&enabled=eq.true&order=id.asc"),
  allRows(config, "sketchfy_word_translations?select=word_id,locale,translation_text,reading&order=word_id.asc"),
]);
const translationIndex = new Map(translations.map((translation) => [`${translation.word_id}:${translation.locale}`, translation]));
const auditCandidates = afterId === null ? words.slice(offset) : words.filter((word) => Number(word.id) > afterId);
const selected = auditCandidates.slice(0, limit).map((word) => ({
  id: Number(word.id),
  word_ko: word.word_ko,
  en: translationIndex.get(`${word.id}:en`)?.translation_text ?? "",
  ja: translationIndex.get(`${word.id}:ja`)?.translation_text ?? "",
  jaReading: translationIndex.get(`${word.id}:ja`)?.reading ?? "",
  zhCN: translationIndex.get(`${word.id}:zh-CN`)?.translation_text ?? "",
  es: translationIndex.get(`${word.id}:es`)?.translation_text ?? "",
}));
if (selected.length === 0) throw new Error("QUALITY_AUDIT_NO_WORDS_AT_OFFSET");

const reviewed = [];
for (const batch of chunks(selected, 12)) {
  reviewed.push(...await inspectBatch(config.apiKey, batch));
  process.stdout.write(`Semantic quality checked ${reviewed.length}/${selected.length}\n`);
}

const report = {
  generatedAt: new Date().toISOString(),
  offset,
  afterId,
  checkedLiveWords: reviewed.length,
  firstReviewedId: selected[0]?.id ?? null,
  lastReviewedId: selected.at(-1)?.id ?? null,
  summary: {
    pass: reviewed.filter((item) => item.grade === "pass").length,
    review: reviewed.filter((item) => item.grade === "review").length,
    fail: reviewed.filter((item) => item.grade === "fail").length,
  },
  flagged: reviewed.filter((item) => item.grade !== "pass"),
  mutation: "none",
};
const outputDirectory = path.join(root, "artifacts", "localization");
await mkdir(outputDirectory, { recursive: true });
const batchLabel = afterId === null ? `offset-${offset}` : `after-${afterId}`;
await writeFile(path.join(outputDirectory, `live-vocabulary-semantic-quality-${batchLabel}-${reviewed.length}.json`), `${JSON.stringify(report, null, 2)}\n`, "utf8");
process.stdout.write(`Semantic quality audit: checked=${reviewed.length}, pass=${report.summary.pass}, review=${report.summary.review}, fail=${report.summary.fail}\n`);
if (report.summary.fail > 0) process.exitCode = 2;
