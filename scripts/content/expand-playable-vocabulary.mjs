/*
 * Promotes a reviewed, drawable vocabulary pool for live random rounds.
 * It never creates or deletes terms: it only toggles `enabled` after
 * confirming that every selected term has the complete approved locale set.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const reportPath = path.join(root, "artifacts", "vocabulary", "live-pool-selection.json");
const requiredLocales = ["ko", "en", "ja", "zh-CN", "es"];
const minimumLiveWords = 565;

function setting(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

async function configuration() {
  const source = process.env.SKETCHFY_SUPABASE_INFO_PATH
    ?? path.join(process.env.USERPROFILE ?? "C:/Users/dan18", "OneDrive", "바탕 화면", "Keys", "Supabase Info.txt");
  const raw = await readFile(source, "utf8");
  const url = process.env.SKETCHFY_CONTENT_SUPABASE_URL ?? setting(raw, ["SUPABASE_URL"]);
  const serviceKey = process.env.SKETCHFY_CONTENT_SUPABASE_SERVICE_KEY
    ?? setting(raw, ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
  if (!url || !serviceKey) throw new Error("VOCABULARY_CONFIGURATION_UNAVAILABLE");
  return { url, serviceKey };
}

function headers(serviceKey, extra = {}) {
  return {
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    "content-type": "application/json",
    ...extra,
  };
}

async function request(config, endpoint, init = {}) {
  const response = await fetch(`${config.url}/rest/v1/${endpoint}`, {
    ...init,
    headers: headers(config.serviceKey, init.headers),
  });
  if (!response.ok) throw new Error(`VOCABULARY_DATABASE_${response.status}`);
  const text = await response.text();
  return text.trim() ? JSON.parse(text) : null;
}

function chunks(values, size) {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, index) => values.slice(index * size, (index + 1) * size));
}

const selection = JSON.parse(await readFile(reportPath, "utf8"));
const reviewedIds = Array.isArray(selection?.selectedWordIds)
  ? selection.selectedWordIds.map(Number).filter(Number.isInteger)
  : [];
const selectedIds = [...new Set(reviewedIds)].sort((left, right) => left - right);
if (selectedIds.length < minimumLiveWords) {
  throw new Error(`VOCABULARY_TARGET_TOO_SMALL_${selectedIds.length}`);
}

const config = await configuration();
const words = await request(config, "sketchfy_words?select=id,enabled&order=id.asc");
const wordIds = new Set(words.map((word) => Number(word.id)));
if (selectedIds.some((id) => !wordIds.has(id))) throw new Error("VOCABULARY_SELECTED_WORD_MISSING");

const translations = [];
for (const batch of chunks(selectedIds, 100)) {
  const rows = await request(
    config,
    `sketchfy_word_translations?select=word_id,locale,translation_text,review_status&word_id=in.(${batch.join(",")})`,
  );
  translations.push(...rows);
}

const translationIndex = new Map(translations.map((row) => [`${row.word_id}:${row.locale}`, row]));
for (const id of selectedIds) {
  for (const locale of requiredLocales) {
    const row = translationIndex.get(`${id}:${locale}`);
    if (!row || row.review_status !== "approved" || !String(row.translation_text ?? "").trim()) {
      throw new Error("VOCABULARY_TRANSLATION_INCOMPLETE");
    }
  }
}

const selected = new Set(selectedIds);
const enableIds = words.filter((word) => selected.has(Number(word.id)) && !word.enabled).map((word) => Number(word.id));
const disableIds = words.filter((word) => !selected.has(Number(word.id)) && word.enabled).map((word) => Number(word.id));
for (const ids of chunks(enableIds, 100)) {
  await request(config, `sketchfy_words?id=in.(${ids.join(",")})`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ enabled: true }),
  });
}
for (const ids of chunks(disableIds, 100)) {
  await request(config, `sketchfy_words?id=in.(${ids.join(",")})`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ enabled: false }),
  });
}

const report = {
  generatedAt: new Date().toISOString(),
  catalogWords: words.length,
  liveWords: selectedIds.length,
  reviewedDrawableWords: reviewedIds.length,
  manualDrawablePromotions: 0,
  enabledNow: enableIds.length,
  disabledNow: disableIds.length,
  approvedLocaleRequirements: requiredLocales,
};
await mkdir(path.join(root, "artifacts", "vocabulary"), { recursive: true });
await writeFile(
  path.join(root, "artifacts", "vocabulary", "live-vocabulary-expansion-report.json"),
  `${JSON.stringify(report, null, 2)}\n`,
  "utf8",
);
process.stdout.write(`Live vocabulary expanded to ${report.liveWords} reviewed terms.\n`);
