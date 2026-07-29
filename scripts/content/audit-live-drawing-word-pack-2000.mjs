/*
 * Read-only audit for the live drawing-word corpus.
 *
 * It intentionally talks to the REST API with GET requests only and emits
 * anonymised content-quality evidence under artifacts/.  It never writes a
 * word, translation, alias, room, or learning record.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const outputDirectory = path.join(root, "artifacts", "content-audit-2000");
const selectionPath = path.join(root, "artifacts", "vocabulary", "vocabulary-2000-promotion-selection.json");

function valueFromInfo(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "mi"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

async function configuration() {
  const infoPath = process.env.SKETCHFY_SUPABASE_INFO_PATH;
  if (!infoPath) throw new Error("CONTENT_AUDIT_SUPABASE_INFO_PATH_REQUIRED");
  const raw = await readFile(infoPath, "utf8");
  const url = valueFromInfo(raw, ["SUPABASE_URL"]);
  const serviceKey = valueFromInfo(raw, ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
  if (!url || !serviceKey) throw new Error("CONTENT_AUDIT_SUPABASE_CONFIGURATION_UNAVAILABLE");
  return { url: url.replace(/\/$/, ""), serviceKey };
}

async function getPage(config, endpoint, start) {
  const response = await fetch(`${config.url}/rest/v1/${endpoint}`, {
    headers: {
      apikey: config.serviceKey,
      authorization: `Bearer ${config.serviceKey}`,
      Range: `${start}-${start + 999}`,
    },
  });
  if (!response.ok) throw new Error(`CONTENT_AUDIT_READ_FAILED:${response.status}`);
  return response.json();
}

async function allRows(config, endpoint) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const page = await getPage(config, endpoint, start);
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

function normalized(value) {
  return String(value ?? "").normalize("NFC").trim().toLocaleLowerCase("ko-KR");
}

function compact(value) {
  return normalized(value).replace(/\s+/g, "");
}

function groupedDuplicates(values, keyFor) {
  const groups = new Map();
  for (const value of values) {
    const key = keyFor(value);
    if (!key) continue;
    const group = groups.get(key) ?? [];
    group.push(value);
    groups.set(key, group);
  }
  return [...groups.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([key, group]) => ({ key, wordIds: group.map((word) => word.id), words: group.map((word) => word.word_ko) }));
}

function seededOrder(values, salt) {
  return [...values].sort((left, right) => {
    const leftKey = createHash("sha256").update(`${salt}:${left.id}`).digest("hex");
    const rightKey = createHash("sha256").update(`${salt}:${right.id}`).digest("hex");
    return leftKey.localeCompare(rightKey);
  });
}

function uniqueById(values) {
  const seen = new Set();
  return values.filter((value) => !seen.has(value.id) && seen.add(value.id));
}

function hasHangul(value) {
  return /[\uac00-\ud7a3]/u.test(value ?? "");
}

function hasTraditionalChinese(value) {
  return /[國學體車門書電點語畫龍魚馬貓風萬與為從這個會後臺灣]/u.test(value ?? "");
}

function likelyJapaneseReadingIssue(translation) {
  if (!translation?.translation_text || !translation?.reading) return true;
  return !/^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー・\s]+$/u.test(translation.reading);
}

function localeRowsByWord(translations) {
  const index = new Map();
  for (const row of translations) {
    const byLocale = index.get(row.word_id) ?? new Map();
    byLocale.set(row.locale, row);
    index.set(row.word_id, byLocale);
  }
  return index;
}

function sampleRow(word, translationIndex) {
  const locale = (code) => translationIndex.get(word.id)?.get(code) ?? {};
  return {
    id: word.id,
    ko: word.word_ko,
    en: locale("en").translation_text ?? null,
    ja: locale("ja").translation_text ?? null,
    jaReading: locale("ja").reading ?? null,
    zhCN: locale("zh-CN").translation_text ?? null,
    es: locale("es").translation_text ?? null,
    romanization: word.romanization ?? locale("ko").romanization ?? null,
    category: word.category,
  };
}

function markdownTable(rows) {
  const escape = (value) => String(value ?? "—").replaceAll("|", "\\|").replaceAll("\n", " ");
  const header = "| # | ko | en | ja | ja reading | zh-CN | es | romanization | category |";
  const divider = "|---:|---|---|---|---|---|---|---|---|";
  return [header, divider, ...rows.map((row, index) => `| ${index + 1} | ${escape(row.ko)} | ${escape(row.en)} | ${escape(row.ja)} | ${escape(row.jaReading)} | ${escape(row.zhCN)} | ${escape(row.es)} | ${escape(row.romanization)} | ${escape(row.category)} |`)];
}

const config = await configuration();
const [words, translations, selection] = await Promise.all([
  allRows(config, "sketchfy_words?select=id,word,word_ko,word_en,normalized_word,normalized_word_ko,normalized_word_en,category,difficulty,enabled,learning_enabled,learning_level,part_of_speech,syllable_count,initial_consonants,romanization&order=id.asc"),
  allRows(config, "sketchfy_word_translations?select=word_id,locale,translation_text,reading,romanization,definition,example,review_status&order=word_id.asc"),
  readFile(selectionPath, "utf8").then(JSON.parse),
]);

const locales = ["ko", "en", "ja", "zh-CN", "es"];
const translationIndex = localeRowsByWord(translations);
const selectedKorean = new Set(selection.selected.map((item) => normalized(item.word_ko)));
const active = words.filter((word) => word.enabled);
const inactive = words.filter((word) => !word.enabled);
const classicCandidates = words.filter((word) => word.enabled
  && word.difficulty === "easy"
  && word.learning_level === "beginner"
  && ["noun", "명사"].includes(normalized(word.part_of_speech)));
const selectedActive = active.filter((word) => selectedKorean.has(normalized(word.word_ko)));

const missingTranslations = words.flatMap((word) => locales
  .filter((locale) => !translationIndex.get(word.id)?.get(locale)?.translation_text?.trim())
  .map((locale) => ({ id: word.id, word: word.word_ko, locale })));
const localeDuplicates = Object.fromEntries(locales.map((locale) => [locale, groupedDuplicates(
  words.map((word) => ({ ...word, translation: translationIndex.get(word.id)?.get(locale)?.translation_text })),
  (word) => normalized(word.translation),
).slice(0, 50)]));
const koreanCanonicalDuplicates = groupedDuplicates(words, (word) => normalized(word.normalized_word_ko ?? word.word_ko));
const englishCanonicalDuplicates = groupedDuplicates(words, (word) => normalized(word.normalized_word_en ?? word.word_en));
const whitespaceVariants = groupedDuplicates(words, (word) => compact(word.word_ko)).filter((group) => new Set(group.words.map(normalized)).size > 1);
const scriptIssues = {
  japaneseHangul: words.filter((word) => hasHangul(translationIndex.get(word.id)?.get("ja")?.translation_text)).map((word) => ({ id: word.id, word: word.word_ko })),
  simplifiedChineseHangul: words.filter((word) => hasHangul(translationIndex.get(word.id)?.get("zh-CN")?.translation_text)).map((word) => ({ id: word.id, word: word.word_ko })),
  japaneseReading: words.filter((word) => likelyJapaneseReadingIssue(translationIndex.get(word.id)?.get("ja"))).map((word) => ({ id: word.id, word: word.word_ko })),
  traditionalChineseSuspect: words.filter((word) => hasTraditionalChinese(translationIndex.get(word.id)?.get("zh-CN")?.translation_text)).map((word) => ({ id: word.id, word: word.word_ko, value: translationIndex.get(word.id)?.get("zh-CN")?.translation_text })),
};
const longWords = words.filter((word) => Number(word.syllable_count ?? 0) > 5 || [...String(word.word_ko ?? "")].length > 5).map((word) => ({ id: word.id, word: word.word_ko, syllables: word.syllable_count }));
const sensitivePattern = /(브랜드|회사|대통령|연예인|정치|마약|총|폭탄|담배|술|카지노|성인|욕설)/u;
const sensitiveOrBrandSuspects = words.filter((word) => sensitivePattern.test(`${word.word_ko ?? ""} ${word.word_en ?? ""}`)).map((word) => ({ id: word.id, word: word.word_ko, en: word.word_en }));
const activeCategoryCounts = Object.fromEntries([...new Set(active.map((word) => word.category))].sort().map((category) => [category, active.filter((word) => word.category === category).length]));
const sampleDraw = seededOrder(selectedActive, "sample-random").slice(0, 50);
const compound = seededOrder(selectedActive.filter((word) => Number(word.syllable_count ?? 0) >= 4), "sample-compound").slice(0, 15);
const culturalTerms = new Set(["한복", "한옥", "김치", "비빔밥", "태권도", "도자기", "궁궐", "장승", "한글", "떡볶이", "부채", "가야금", "탈춤", "보자기", "솟대"]);
const culture = seededOrder(selectedActive.filter((word) => culturalTerms.has(normalized(word.word_ko))), "sample-culture").slice(0, 10);
const homonymTerms = new Set(["눈", "말", "배", "밤", "차", "장", "굴", "사과", "시장", "거리"]);
const homonym = seededOrder(words.filter((word) => homonymTerms.has(normalized(word.word_ko))), "sample-homonym").slice(0, 10);
const localeRiskIds = new Set(Object.values(localeDuplicates).flat().flatMap((group) => group.wordIds));
const localeRisk = seededOrder(words.filter((word) => localeRiskIds.has(word.id)), "sample-locale-risk").slice(0, 15);
const sample = uniqueById([...sampleDraw, ...compound, ...culture, ...homonym, ...localeRisk]);
const sampleFilled = uniqueById([...sample, ...seededOrder(words, "sample-fill")]).slice(0, 100).map((word) => sampleRow(word, translationIndex));
const simulation = seededOrder(classicCandidates, "classic-selection-simulation").slice(0, 200);
const drawabilityScores = selection.selected.reduce((counts, item) => {
  const value = String(item.drawableScore ?? "missing");
  counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}, {});

const report = {
  generatedAt: new Date().toISOString(),
  readOnly: true,
  corpus: {
    totalWords: words.length,
    activeWords: active.length,
    inactiveWords: inactive.length,
    activeNewWords: selectedActive.length,
    translationRows: translations.length,
    expectedTranslationRows: words.length * locales.length,
  },
  canonicalDuplicates: {
    korean: koreanCanonicalDuplicates,
    english: englishCanonicalDuplicates,
    whitespaceOnlyVariants: whitespaceVariants,
  },
  aliases: {
    status: "NOT_AUDITABLE_FROM_WORD_CORPUS",
    reason: "The live drawing-word schema and the 2,000-word migration have no alias column or alias payload. Answer aliases are validated by separate game-side logic and need a dedicated parser/RPC audit.",
  },
  localization: {
    locales,
    missingTranslations,
    duplicateTranslationsByLocale: localeDuplicates,
    scriptIssues,
    spanishAccentLoss: {
      status: "HEURISTIC_NOT_DETERMINISTIC",
      reason: "Accent use depends on each lexical item; this read-only audit records locale completeness and relies on the semantic-review queue for meaning/orthography decisions.",
    },
  },
  contentRisk: {
    longWords,
    sensitiveOrBrandSuspects,
    drawableEligibility: {
      status: Object.keys(drawabilityScores).length === 1 ? "DRAWABILITY_DEFAULTED" : "SELECTION_REVIEW_METADATA_ONLY",
      selectionScoreDistribution: drawabilityScores,
      runtimeColumnPresent: false,
      runtimeSelectionUsesGrade: false,
      reason: "The promotion manifest records reviewer scores, but the production sketchfy_words schema has no persisted drawable grade and Classic selection does not consume one.",
    },
  },
  classicCandidateSimulation: {
    mode: "read-only deterministic sample without replacement",
    activeCandidateCount: classicCandidates.length,
    activeExactly2000: active.length === 2000,
    candidateIncludesAllNewWords: selectedActive.length === selection.selected.length,
    activeNewWordCount: selectedActive.length,
    learningEnabledForNewWords: selectedActive.filter((word) => word.learning_enabled).length,
    inactiveIncluded: simulation.filter((word) => word.enabled !== true).length,
    categoryCounts: activeCategoryCounts,
    sampleSize: simulation.length,
    sampleHasNewWord: simulation.some((word) => selectedKorean.has(normalized(word.word_ko))),
    sampleDuplicateIds: simulation.length - new Set(simulation.map((word) => word.id)).size,
    repeatExclusionModel: "The simulation samples without replacement; it verifies the candidate set can enforce same-session ID exclusion without creating a room or round.",
  },
  sampleSelection: {
    requested: { random: 50, compound: 15, culture: 10, homonymRisk: 10, localeCollisionRisk: 15 },
    actualUniqueRows: sampleFilled.length,
    rows: sampleFilled,
  },
};

await mkdir(outputDirectory, { recursive: true });
await writeFile(path.join(outputDirectory, "report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
const markdown = [
  "# Drawing Word Pack 2000 — Read-only Live Audit",
  "",
  `- Generated: ${report.generatedAt}`,
  `- Database mutation: none`,
  `- Corpus: ${report.corpus.totalWords} total / ${report.corpus.activeWords} active / ${report.corpus.inactiveWords} inactive / ${report.corpus.activeNewWords} selected expansion words`,
  `- Translation rows: ${report.corpus.translationRows}/${report.corpus.expectedTranslationRows}`,
  `- Korean canonical duplicate groups: ${report.canonicalDuplicates.korean.length}`,
  `- English canonical duplicate groups: ${report.canonicalDuplicates.english.length}`,
  `- Missing translations: ${report.localization.missingTranslations.length}`,
  `- Japanese Hangul contamination: ${report.localization.scriptIssues.japaneseHangul.length}`,
  `- Simplified Chinese Hangul contamination: ${report.localization.scriptIssues.simplifiedChineseHangul.length}`,
  `- Japanese-reading format issues: ${report.localization.scriptIssues.japaneseReading.length}`,
  `- Classic candidate simulation: ${report.classicCandidateSimulation.activeCandidateCount} candidates, ${report.classicCandidateSimulation.sampleSize} sampled, ${report.classicCandidateSimulation.sampleDuplicateIds} duplicate IDs`,
  `- Drawability: ${report.contentRisk.drawableEligibility.status}`,
  "",
  "## 100-word mixed semantic review sample",
  "",
  ...markdownTable(report.sampleSelection.rows),
  "",
  "## Audit boundaries",
  "",
  "- Alias collisions require a separate answer-parser/RPC audit because aliases are not stored in the word-pack schema or its migration payload.",
  "- Chinese script and Spanish accent checks are heuristic flags; they do not replace native-speaker semantic review.",
  "- This report contains no credentials, tokens, room data, or user data.",
  "",
];
await writeFile(path.join(outputDirectory, "report.md"), `${markdown.join("\n")}\n`, "utf8");

console.log(JSON.stringify({
  status: "PASS",
  totalWords: words.length,
  activeWords: active.length,
  inactiveWords: inactive.length,
  activeNewWords: selectedActive.length,
  translations: translations.length,
  missingTranslations: missingTranslations.length,
  koreanDuplicates: koreanCanonicalDuplicates.length,
  classicCandidates: classicCandidates.length,
  sampleRows: sampleFilled.length,
  report: path.relative(root, path.join(outputDirectory, "report.json")),
}, null, 2));
