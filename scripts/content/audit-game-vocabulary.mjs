import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const keyFile = "C:/Users/dan18/OneDrive/바탕 화면/Keys/Supabase Info.txt";
const raw = await readFile(keyFile, "utf8");
const value = (names) => {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
};
const url = process.env.SKETCHFY_CONTENT_SUPABASE_URL ?? value(["SUPABASE_URL"]);
const key = process.env.SKETCHFY_CONTENT_SUPABASE_SERVICE_KEY ?? value(["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "service_role", "Service role key", "Secret key"]);
if (!url || !key) throw new Error("CONTENT_SUPABASE_CONFIGURATION_UNAVAILABLE");
const get = async (endpoint, range = null) => {
  const response = await fetch(`${url}/rest/v1/${endpoint}`, { headers: { apikey: key, authorization: `Bearer ${key}`, ...(range ? { Range: range } : {}) } });
  if (!response.ok) throw new Error(`REST_${response.status}:${endpoint}`);
  return response.json();
};
const getAll = async (endpoint) => {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const page = await get(endpoint, `${start}-${start + 999}`);
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
};
const words = await get("sketchfy_words?select=id,word_ko,word_en,enabled,part_of_speech,learning_level&order=id.asc&limit=2000");
const translations = await getAll("sketchfy_word_translations?select=word_id,locale,translation_text,review_status&order=word_id.asc");
const required = ["ko", "en", "ja", "zh-CN", "es"];
const translationIndex = new Map();
for (const row of translations) translationIndex.set(`${row.word_id}:${row.locale}`, row);
const incomplete = words.filter((word) => required.some((locale) => {
  const row = translationIndex.get(`${word.id}:${locale}`);
  return !row || row.review_status !== "approved" || !String(row.translation_text ?? "").trim();
}));
const malformed = words.filter((word) => !/^[가-힣]+(?:[ -][가-힣]+)*$/u.test(String(word.word_ko ?? "")) || !String(word.word_en ?? "").trim());
const playableNonNouns = words.filter((word) => word.enabled && String(word.part_of_speech ?? "").toLowerCase() !== "noun");
const report = {
  generatedAt: new Date().toISOString(),
  totalWords: words.length,
  approvedTranslationRows: translations.filter((row) => row.review_status === "approved").length,
  incompleteWords: incomplete.length,
  malformedWordRows: malformed.length,
  playableNonNouns: playableNonNouns.length,
  manualReviewRequired: ["machine translations are automatically applied and require native-speaker sampling before GA", "homonyms and culturally specific words require semantic review"],
};
await mkdir(path.join(root, "artifacts", "vocabulary"), { recursive: true });
await writeFile(path.join(root, "artifacts", "vocabulary", "vocabulary-audit-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
process.stdout.write(`Vocabulary audit: ${report.totalWords} words, incomplete=${report.incompleteWords}, malformed=${report.malformedWordRows}, playableNonNouns=${report.playableNonNouns}\n`);
if (report.totalWords !== 1000 || report.incompleteWords || report.malformedWordRows || report.playableNonNouns) process.exitCode = 1;
