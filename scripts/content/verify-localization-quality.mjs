import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const keyFile = process.env.SKETCHFY_SUPABASE_INFO_PATH ?? "C:/Users/dan18/OneDrive/바탕 화면/Keys/Supabase Info.txt";
const raw = await readFile(keyFile, "utf8");
const pick = (names) => names.map((name) => raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"))?.[1]?.trim()).find(Boolean) ?? null;
const url = pick(["SUPABASE_URL"]);
const serviceKey = pick(["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
if (!url || !serviceKey) throw new Error("LOCALIZATION_AUDIT_CONFIGURATION_UNAVAILABLE");

async function request(endpoint, range = null) {
  const response = await fetch(`${url}/rest/v1/${endpoint}`, { headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, ...(range ? { Range: range } : {}) } });
  if (!response.ok) throw new Error(`LOCALIZATION_AUDIT_DATABASE_${response.status}`);
  return response.json();
}
async function all(endpoint) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const page = await request(endpoint, `${start}-${start + 999}`);
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
const words = await all("sketchfy_words?select=id,word_ko,enabled&order=id.asc");
const rows = await all("sketchfy_word_translations?select=word_id,locale,translation_text,reading,review_status&order=word_id.asc");
const byWord = new Map(words.map((word) => [word.id, []]));
for (const row of rows) byWord.get(row.word_id)?.push(row);
const target = new Set(["ko", "en", "ja", "zh-CN", "es"]);
const missing = [];
const duplicateLocale = [];
const targetScriptIssues = [];
for (const word of words) {
  const entries = byWord.get(word.id) ?? [];
  const seen = new Set(entries.map((entry) => entry.locale));
  if (seen.size !== 5 || [...target].some((locale) => !seen.has(locale)) || entries.some((entry) => entry.review_status !== "approved" || !String(entry.translation_text ?? "").trim())) missing.push(word.id);
  if (seen.size !== entries.length) duplicateLocale.push(word.id);
  for (const entry of entries) {
    const text = String(entry.translation_text ?? "");
    if ((entry.locale === "ja" || entry.locale === "zh-CN") && /[가-힣]/.test(text)) targetScriptIssues.push({ word: word.word_ko, locale: entry.locale, reason: "hangul-in-target" });
    // Japanese readings may use hiragana or katakana: Korean proper names
    // such as 江南 are conventionally rendered as カンナム.
    if (entry.locale === "ja" && (!String(entry.reading ?? "").trim() || !/^[ぁ-ゖゝゞァ-ヺー\s]+$/.test(String(entry.reading)))) targetScriptIssues.push({ word: word.word_ko, locale: entry.locale, reason: "invalid-ja-reading" });
  }
}
const sampleWord = words.find((word) => word.word_ko === "돌멩이");
const sampleEntries = (sampleWord ? byWord.get(sampleWord.id) : []).map((entry) => [entry.locale, entry.translation_text, entry.reading]);
const sampleJa = sampleEntries.find(([locale]) => locale === "ja")?.[1] ?? "";
const forbiddenSample = sampleWord ? /ドルメン/.test(sampleJa) || !/(小石|石ころ|石)/.test(sampleJa) : true;

const english = JSON.parse(await readFile(path.join(root, "src", "lib", "i18n", "en.json"), "utf8"));
const uiIssues = [];
for (const locale of ["ko", "ja", "zh-CN", "es"]) {
  const localized = JSON.parse(await readFile(path.join(root, "src", "lib", "i18n", `${locale}.json`), "utf8"));
  const keys = Object.keys(localized);
  if (keys.length !== Object.keys(english).length || Object.keys(english).some((key) => !(key in localized))) uiIssues.push(locale);
  for (const key of Object.keys(english)) {
    const sourceTokens = [...String(english[key]).matchAll(/\{\{?\s*[\w.-]+\s*\}?\}/g)].map((match) => match[0]).sort().join("|");
    const targetTokens = [...String(localized[key]).matchAll(/\{\{?\s*[\w.-]+\s*\}?\}/g)].map((match) => match[0]).sort().join("|");
    if (!String(localized[key] ?? "").trim() || sourceTokens !== targetTokens || /�/.test(String(localized[key]))) uiIssues.push(`${locale}:${key}`);
  }
}
const report = {
  generatedAt: new Date().toISOString(),
  words: words.length,
  activeWords: words.filter((word) => word.enabled).length,
  translationRows: rows.length,
  missingOrUnapprovedWordCount: missing.length,
  duplicateLocaleWordCount: duplicateLocale.length,
  targetScriptIssueWordCount: targetScriptIssues.length,
  targetScriptIssues: targetScriptIssues.slice(0, 20),
  knownRegression: { korean: "돌멩이", ja: sampleJa, fixed: !forbiddenSample },
  ui: { keys: Object.keys(english).length, issueCount: uiIssues.length },
};
await mkdir(path.join(root, "artifacts", "localization"), { recursive: true });
await writeFile(path.join(root, "artifacts", "localization", "verification-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
process.stdout.write(`Localization verification: words=${report.words}, active=${report.activeWords}, rows=${report.translationRows}, missing=${report.missingOrUnapprovedWordCount}, scriptIssues=${report.targetScriptIssueWordCount}, uiIssues=${report.ui.issueCount}, pebbleJa=${report.knownRegression.ja}.\n`);
const expectedActiveWords = Number(process.env.SKETCHFY_EXPECTED_ACTIVE_WORDS ?? 3000);
if (report.activeWords !== expectedActiveWords || report.translationRows !== report.words * 5 || report.missingOrUnapprovedWordCount || report.duplicateLocaleWordCount || report.targetScriptIssueWordCount || !report.knownRegression.fixed || report.ui.issueCount) process.exitCode = 1;
