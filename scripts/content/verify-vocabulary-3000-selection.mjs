/*
 * Local contract verification for the reviewed 3,000-word promotion set.
 * It intentionally has no network or database side effects.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const file = path.join(root, "artifacts", "vocabulary", "vocabulary-3000-promotion-selection.json");
const selection = JSON.parse(await readFile(file, "utf8"));

const normalize = (value, locale = "ko") => String(value ?? "").normalize("NFC").trim().toLocaleLowerCase(locale).replace(/\s+/gu, " ");
const hasHangul = (value) => /[\uac00-\ud7a3]/u.test(String(value ?? ""));
const isJapaneseReading = (value) => /^[\u3041-\u3096\u309d-\u309e\u30a1-\u30fa\u30fc\s]+$/u.test(String(value ?? "").trim());

const problems = [];
if (selection.currentLiveCount !== 2000) problems.push("CURRENT_COUNT");
if (selection.selectedCount !== 1001 || selection.selected.length !== 1001) problems.push("SELECTION_COUNT");
if (selection.expectedLiveCount !== 3000) problems.push("EXPECTED_COUNT");
if (selection.minimumDrawability !== 2) problems.push("DRAWABILITY_FLOOR");
if (selection.enforceExistingLocaleUniqueness !== true) problems.push("LOCALE_UNIQUENESS");
if (selection.retireBeforePromotion?.word_ko !== "남") problems.push("RETIREMENT_CONTRACT");

const requiredLocales = ["ko", "en", "ja", "zh-CN", "es"];
const korean = new Set();
const english = new Set();
const localized = new Map(["ja", "zh-CN", "es"].map((locale) => [locale, new Set()]));
let gradeTwo = 0;
let gradeThree = 0;
for (const word of selection.selected) {
  const ko = normalize(word.word_ko);
  const en = normalize(word.word_en, "en");
  if (!ko || korean.has(ko)) problems.push(`KOREAN_DUPLICATE:${word.word_ko}`);
  if (!en || english.has(en)) problems.push(`ENGLISH_DUPLICATE:${word.word_ko}`);
  korean.add(ko);
  english.add(en);
  if (word.drawableScore === 4) gradeTwo += 1;
  else if (word.drawableScore === 5) gradeThree += 1;
  else problems.push(`DRAWABILITY:${word.word_ko}`);
  for (const locale of requiredLocales) {
    const translation = word.translations?.[locale]?.translation;
    if (!normalize(translation, locale)) problems.push(`MISSING_${locale}:${word.word_ko}`);
  }
  const ja = word.translations?.ja;
  if (hasHangul(ja?.translation)) problems.push(`JA_HANGUL:${word.word_ko}`);
  if (!isJapaneseReading(ja?.reading)) problems.push(`JA_READING:${word.word_ko}`);
  for (const locale of localized.keys()) {
    const value = normalize(word.translations?.[locale]?.translation, locale);
    if (localized.get(locale).has(value)) problems.push(`${locale}_DUPLICATE:${word.word_ko}`);
    localized.get(locale).add(value);
  }
}

const report = {
  selected: selection.selected.length,
  expectedLiveCount: selection.expectedLiveCount,
  localeUniqueness: selection.enforceExistingLocaleUniqueness,
  gradeTwo,
  gradeThree,
  problems,
};
console.log(JSON.stringify(report, null, 2));
if (problems.length > 0) process.exitCode = 1;
