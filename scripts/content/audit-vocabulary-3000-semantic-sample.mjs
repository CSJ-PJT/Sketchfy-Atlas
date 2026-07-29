/*
 * Read-only deterministic semantic QA sample for the 3,000-word selection.
 * The result is an ignored artifact; it does not mutate the database.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const selectionPath = path.join(root, "artifacts", "vocabulary", "vocabulary-3000-promotion-selection.json");
const outputPath = path.join(root, "artifacts", "content-audit-3000", "semantic-sample.json");
const openAiPath = process.env.SKETCHFY_OPENAI_INFO_PATH;
if (!openAiPath) throw new Error("VOCABULARY_3000_SEMANTIC_OPENAI_INFO_PATH_REQUIRED");

function setting(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

function chunks(values, size) {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, index) => values.slice(index * size, (index + 1) * size));
}

async function inspect(apiKey, batch) {
  const system = "You are a senior Japanese, English, Simplified Chinese, and Spanish localization editor for a Korean draw-and-guess game. Audit each entry for the ordinary, concrete Korean noun sense. Japanese reading must match its Japanese translation and must be kana. Return JSON only: {\\\"items\\\":[{\\\"id\\\":number,\\\"grade\\\":\\\"pass\\\"|\\\"review\\\"|\\\"fail\\\",\\\"issues\\\":[{\\\"locale\\\":\\\"en\\\"|\\\"ja\\\"|\\\"zh-CN\\\"|\\\"es\\\"|\\\"ko\\\",\\\"code\\\":\\\"wrong_meaning\\\"|\\\"reading_mismatch\\\"|\\\"unnatural\\\"|\\\"not_drawable\\\"|\\\"ambiguous\\\",\\\"suggestion\\\":string}]}]}. A fail means a materially wrong translation, source echo, broken Japanese reading, or non-drawable/invalid Korean term. A review is a plausible regional or register preference. Do not invent issues.";
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      model: process.env.SKETCHFY_LOCALIZATION_MODEL ?? "gpt-4o-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify({ items: batch }) }],
    }),
  });
  if (!response.ok) throw new Error(`VOCABULARY_3000_SEMANTIC_OPENAI_${response.status}`);
  const body = await response.json();
  const items = JSON.parse(body.choices?.[0]?.message?.content ?? "{}").items;
  if (!Array.isArray(items) || items.length !== batch.length) throw new Error("VOCABULARY_3000_SEMANTIC_RESPONSE_INVALID");
  return items;
}

const [selection, openAiRaw] = await Promise.all([
  readFile(selectionPath, "utf8").then(JSON.parse),
  readFile(openAiPath, "utf8"),
]);
const apiKey = setting(openAiRaw, ["OPENAI_API_KEY", "API_KEY", "OpenAI API Key"]) ?? openAiRaw.match(/sk-[A-Za-z0-9_-]{20,}/)?.[0];
if (!apiKey) throw new Error("VOCABULARY_3000_SEMANTIC_OPENAI_KEY_UNAVAILABLE");

const sample = [...selection.selected]
  .sort((left, right) => createHash("sha256").update(`${left.word_ko}:${selection.selectionSha256}`).digest("hex").localeCompare(createHash("sha256").update(`${right.word_ko}:${selection.selectionSha256}`).digest("hex")))
  .slice(0, 100)
  .map((word, index) => ({
    id: index + 1,
    word_ko: word.word_ko,
    en: word.translations.en.translation,
    ja: word.translations.ja.translation,
    jaReading: word.translations.ja.reading,
    zhCN: word.translations["zh-CN"].translation,
    es: word.translations.es.translation,
    drawability: word.drawableScore,
  }));
const reviewed = [];
for (const batch of chunks(sample, 10)) {
  reviewed.push(...await inspect(apiKey, batch));
  process.stdout.write(`Semantic sample checked ${reviewed.length}/${sample.length}\n`);
}
const report = {
  generatedAt: new Date().toISOString(),
  selectionSha256: selection.selectionSha256,
  checked: reviewed.length,
  pass: reviewed.filter((item) => item.grade === "pass").length,
  review: reviewed.filter((item) => item.grade === "review").length,
  fail: reviewed.filter((item) => item.grade === "fail").length,
  flagged: reviewed.filter((item) => item.grade !== "pass"),
};
await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`Vocabulary 3000 semantic sample: checked=${report.checked}, pass=${report.pass}, review=${report.review}, fail=${report.fail}`);
if (report.fail > 0) process.exitCode = 2;
