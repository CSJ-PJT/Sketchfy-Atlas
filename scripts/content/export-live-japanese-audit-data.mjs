import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const keyPath = process.env.SKETCHFY_SUPABASE_INFO_PATH;
if (!keyPath) throw new Error("JAPANESE_AUDIT_SUPABASE_INFO_PATH_REQUIRED");
const raw = await readFile(keyPath, "utf8");
const pick = (names) => names
  .map((name) => raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"))?.[1]?.trim())
  .find(Boolean) ?? null;
const url = pick(["SUPABASE_URL"]);
const serviceKey = pick(["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
if (!url || !serviceKey) throw new Error("JAPANESE_AUDIT_CONFIGURATION_UNAVAILABLE");

async function rows(endpoint) {
  const response = await fetch(`${url}/rest/v1/${endpoint}`, {
    headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
  });
  if (!response.ok) throw new Error(`JAPANESE_AUDIT_DATABASE_${response.status}`);
  return response.json();
}

const [words, translations] = await Promise.all([
  rows("sketchfy_words?select=id,word_ko,category,difficulty,romanization,enabled&enabled=eq.true&order=id.asc"),
  rows("sketchfy_word_translations?select=word_id,translation_text,reading,definition,example,review_status&locale=eq.ja&order=word_id.asc"),
]);
const japaneseByWord = new Map(translations.map((translation) => [translation.word_id, translation]));
const report = words.map((word) => ({
  ...word,
  ja: japaneseByWord.get(word.id)?.translation_text ?? null,
  jaReading: japaneseByWord.get(word.id)?.reading ?? null,
  jaDefinition: japaneseByWord.get(word.id)?.definition ?? null,
  jaExample: japaneseByWord.get(word.id)?.example ?? null,
  jaReviewStatus: japaneseByWord.get(word.id)?.review_status ?? null,
}));
const outputDirectory = path.join(root, "artifacts", "localization");
await mkdir(outputDirectory, { recursive: true });
await writeFile(path.join(outputDirectory, "live-japanese-audit-data.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`Japanese audit export: ${report.length} enabled words`);
