/* Validates the immutable selection manifest before migration generation. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pathToSelection = path.join(root, "artifacts", "vocabulary", "vocabulary-2000-promotion-selection.json");
const selection = JSON.parse(await readFile(pathToSelection, "utf8"));
const expectedTarget = Number(process.env.SKETCHFY_LIVE_VOCABULARY_TARGET ?? 2000);
const failures = [];
const locales = ["ko", "en", "ja", "zh-CN", "es"];
const normalized = (value, locale) => String(value ?? "").normalize("NFC").trim().toLocaleLowerCase(locale).replace(/\s+/gu, " ");
const containsHangul = (value) => /[\uac00-\ud7a3]/u.test(String(value));
const kana = /^[\u3041-\u3096\u309d-\u309e\u30a1-\u30fa\u30fc\s]+$/u;

if (selection.expectedLiveCount !== expectedTarget) failures.push(`TARGET:${selection.expectedLiveCount}/${expectedTarget}`);
if (selection.selected.length !== selection.selectedCount) failures.push("SELECTED_COUNT_MISMATCH");
if (selection.minimumDrawability !== 3) failures.push(`NON_STRICT_DRAWABILITY:${selection.minimumDrawability}`);

for (const property of ["candidateId", "word_ko", "word_en"]) {
  const seen = new Set();
  for (const word of selection.selected) {
    const value = normalized(word[property], property === "word_en" ? "en" : "ko");
    if (!value || seen.has(value)) failures.push(`DUPLICATE_${property}:${word.candidateId}`);
    seen.add(value);
  }
}

for (const locale of locales) {
  const seen = new Set();
  for (const word of selection.selected) {
    const translation = word.translations?.[locale];
    const value = normalized(translation?.translation, locale);
    if (!value) failures.push(`EMPTY_${locale}:${word.candidateId}`);
    if (locale !== "ko" && value === normalized(word.word_ko, "ko")) failures.push(`KOREAN_ECHO_${locale}:${word.candidateId}`);
    if (locale === "ja" && (containsHangul(value) || !kana.test(String(translation?.reading ?? "").trim()))) failures.push(`JAPANESE_FORMAT:${word.candidateId}`);
    if (locale === "zh-CN" && containsHangul(value)) failures.push(`CHINESE_HANGUL:${word.candidateId}`);
    if (seen.has(value)) failures.push(`DUPLICATE_${locale}:${word.candidateId}`);
    seen.add(value);
  }
}

const sourceCounts = selection.selected.reduce((counts, word) => {
  counts[word.origin] = (counts[word.origin] ?? 0) + 1;
  return counts;
}, {});
const difficultyCounts = selection.selected.reduce((counts, word) => {
  counts[word.difficulty] = (counts[word.difficulty] ?? 0) + 1;
  return counts;
}, {});
if (failures.length) throw new Error(`VOCABULARY_2000_SELECTION_INVALID:${failures.slice(0, 10).join(",")}`);
console.log(JSON.stringify({
  status: "PASS",
  currentLiveCount: selection.currentLiveCount,
  selectedCount: selection.selectedCount,
  expectedLiveCount: selection.expectedLiveCount,
  selectionSha256: selection.selectionSha256,
  sourceCounts,
  difficultyCounts,
  locales,
}, null, 2));
