/*
 * Replaces the first-pass machine translations with an independent game
 * localization pass. Credentials are read only into process memory and are
 * never written to reports or stdout.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = new Set(process.argv.slice(2));
const onlyUi = args.has("--ui");
const onlyWords = args.has("--words");
const dryRun = args.has("--dry-run");
const syncEnglishOnly = args.has("--sync-english");
const limitMatch = process.argv.find((value) => value.startsWith("--limit="));
const limit = limitMatch ? Number(limitMatch.split("=")[1]) : null;
const locales = ["ko", "en", "ja", "zh-CN", "es"];
const targets = ["ko", "ja", "zh-CN", "es"];

function value(raw, names) {
  for (const name of names) {
    const match = raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

async function configuration() {
  const supabaseFile = process.env.SKETCHFY_SUPABASE_INFO_PATH ?? "C:/Users/dan18/OneDrive/바탕 화면/Keys/Supabase Info.txt";
  const openAiFile = process.env.SKETCHFY_OPENAI_INFO_PATH ?? "C:/Users/dan18/OneDrive/바탕 화면/Keys/Open AI Info.txt";
  const [supabaseRaw, openAiRaw] = await Promise.all([readFile(supabaseFile, "utf8"), readFile(openAiFile, "utf8")]);
  const apiKey = process.env.OPENAI_API_KEY ?? value(openAiRaw, ["OPENAI_API_KEY", "API_KEY", "OpenAI API Key"]) ?? openAiRaw.match(/sk-[A-Za-z0-9_-]{20,}/)?.[0] ?? null;
  const url = process.env.SKETCHFY_CONTENT_SUPABASE_URL ?? value(supabaseRaw, ["SUPABASE_URL"]);
  const serviceKey = process.env.SKETCHFY_CONTENT_SUPABASE_SERVICE_KEY ?? value(supabaseRaw, ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
  if (!apiKey || !url || !serviceKey) throw new Error("LOCALIZATION_CONFIGURATION_UNAVAILABLE");
  return { apiKey, url, serviceKey };
}

function dbHeaders(key, extra = {}) {
  return { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", ...extra };
}

async function rest(db, endpoint, init = {}) {
  const response = await fetch(`${db.url}/rest/v1/${endpoint}`, { ...init, headers: dbHeaders(db.serviceKey, init.headers) });
  if (!response.ok) throw new Error(`DATABASE_${response.status}:${endpoint}`);
  const text = await response.text();
  return text.trim() ? JSON.parse(text) : null;
}

async function allRows(db, endpoint) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const page = await rest(db, endpoint, { headers: { Range: `${start}-${start + 999}` } });
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function openAiJson(apiKey, system, payload) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.SKETCHFY_LOCALIZATION_MODEL ?? "gpt-4.1-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify(payload) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`OPENAI_${response.status}`);
  const body = await response.json();
  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("OPENAI_EMPTY_RESPONSE");
  try {
    return JSON.parse(content);
  } catch {
    throw new Error("OPENAI_INVALID_JSON");
  }
}

function chunks(rows, size) {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => rows.slice(index * size, (index + 1) * size));
}

function clean(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function placeholders(value) {
  return [...String(value).matchAll(/\{\{?\s*[\w.-]+\s*\}?\}/g)].map((match) => match[0]).sort().join("|");
}

const wordSystem = `You are the senior localization editor for a Korean draw-and-guess game. Translate every Korean source term independently; never copy an existing machine translation. Return JSON only: {"items":[{"id":number,"en":string,"ja":string,"jaReading":string,"zhCN":string,"es":string,"drawSafe":boolean}]}. All terms are intended as simple, drawable game nouns. English and Spanish must be common singular game-friendly nouns without articles. Japanese must use natural Japanese game vocabulary, never a Korean sound-alike; jaReading must be hiragana reading for the Japanese term. Chinese must use Simplified Chinese. Do not add explanations, punctuation, parentheses, or definitions. If a term is abstract, grammatical, offensive, or unsuitable to draw, set drawSafe false but still translate accurately. Cultural nouns may use a familiar target-language name only when that is the normal term.`;

function normalizeWordBatch(batch, output) {
  const entries = Array.isArray(output?.items) ? output.items : [];
  if (entries.length !== batch.length) throw new Error("WORD_BATCH_LENGTH_INVALID");

  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  return batch.map((word) => {
    const entry = byId.get(word.id);
    if (!entry || !["en", "ja", "jaReading", "zhCN", "es"].every((key) => clean(entry[key]))) {
      throw new Error("WORD_TRANSLATION_INVALID");
    }

    const normalized = {
      ...entry,
      en: clean(entry.en),
      ja: clean(entry.ja),
      jaReading: clean(entry.jaReading),
      zhCN: clean(entry.zhCN),
      es: clean(entry.es),
      drawSafe: entry.drawSafe !== false,
    };
    if (/[가-힣]/.test(normalized.ja) || /[가-힣]/.test(normalized.zhCN)) {
      throw new Error("WORD_TARGET_SCRIPT_INVALID");
    }
    return { word, entry: normalized };
  });
}

async function translateWordBatch(apiKey, batch) {
  const payload = { items: batch.map((word) => ({ id: word.id, ko: word.word_ko })) };
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const correction = attempt === 1
        ? ""
        : " Previous output failed validation. Japanese and Simplified Chinese must contain no Hangul characters; use the normal native spelling, including for Korean cultural nouns.";
      return normalizeWordBatch(batch, await openAiJson(apiKey, `${wordSystem}${correction}`, payload));
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`WORD_BATCH_TRANSLATION_INVALID_AFTER_RETRIES:${lastError?.message ?? "unknown"}`);
}

async function reviewWords(config) {
  const db = { url: config.url, serviceKey: config.serviceKey };
  const words = await allRows(db, "sketchfy_words?select=id,word_ko,enabled&order=id.asc");
  const translations = await allRows(db, "sketchfy_word_translations?select=word_id,locale,translation_text,reading,romanization,definition,example,word_count,script_type,review_status&order=word_id.asc");
  if (syncEnglishOnly) {
    const english = new Map(translations.filter((row) => row.locale === "en").map((row) => [row.word_id, clean(row.translation_text)]));
    let synchronized = 0;
    let conflicts = 0;
    for (const group of chunks(words, 10)) {
      const outcomes = await Promise.all(group.map(async (word) => {
        const translation = english.get(word.id);
        if (!translation) throw new Error("ENGLISH_TRANSLATION_MISSING");
        try {
          await rest(db, `sketchfy_words?id=eq.${word.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ word_en: translation }) });
          return "updated";
        } catch (error) {
          if (String(error.message).startsWith("DATABASE_409:")) return "conflict";
          throw error;
        }
      }));
      synchronized += outcomes.filter((outcome) => outcome === "updated").length;
      conflicts += outcomes.filter((outcome) => outcome === "conflict").length;
    }
    return { wordReviewed: words.length, englishSynchronized: synchronized, englishUniquenessConflicts: conflicts };
  }
  const selected = limit ? words.slice(0, limit) : words;
  if (selected.length !== (limit ?? 1000) && !limit) throw new Error("VOCABULARY_COUNT_INVALID");
  const existing = new Map(translations.map((row) => [`${row.word_id}:${row.locale}`, row]));
  const reviewed = [];
  const wordBatches = chunks(selected, 20);
  for (const group of chunks(wordBatches, 5)) {
    const translated = await Promise.all(group.map((batch) => translateWordBatch(config.apiKey, batch)));
    for (const batch of translated) {
      reviewed.push(...batch);
      process.stdout.write(`Reviewed vocabulary ${reviewed.length}/${selected.length}\n`);
    }
  }
  if (dryRun) {
    return {
      wordReviewed: reviewed.length,
      disabled: reviewed.filter((row) => !row.entry.drawSafe).length,
      drawSafeWordIds: reviewed.filter((row) => row.entry.drawSafe).map((row) => row.word.id),
    };
  }
  const rows = [];
  for (const { word, entry } of reviewed) {
    const values = { ko: word.word_ko, en: entry.en, ja: entry.ja, "zh-CN": entry.zhCN, es: entry.es };
    for (const locale of locales) {
      const previous = existing.get(`${word.id}:${locale}`) ?? {};
      const translation = clean(values[locale]);
      rows.push({
        word_id: word.id,
        locale,
        translation_text: translation,
        reading: locale === "ja" ? entry.jaReading : (locale === "ko" ? word.word_ko : previous.reading ?? null),
        romanization: previous.romanization ?? null,
        definition: previous.definition ?? null,
        example: previous.example ?? null,
        character_count: [...translation].length,
        word_count: previous.word_count ?? translation.split(/\s+/).filter(Boolean).length,
        script_type: previous.script_type ?? null,
        review_status: "approved",
      });
    }
  }
  for (const batch of chunks(rows, 200)) {
    await rest(db, "sketchfy_word_translations?on_conflict=word_id,locale", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(batch) });
  }
  let englishUniquenessConflicts = 0;
  for (const batch of chunks(reviewed, 10)) {
    await Promise.all(batch.map(async ({ word, entry }) => {
      try {
        await rest(db, `sketchfy_words?id=eq.${word.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ word_en: entry.en, ...(entry.drawSafe ? {} : { enabled: false }) }) });
      } catch (error) {
        if (String(error.message).startsWith("DATABASE_409:")) {
          englishUniquenessConflicts += 1;
          if (!entry.drawSafe) await rest(db, `sketchfy_words?id=eq.${word.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ enabled: false }) });
        } else throw error;
      }
    }));
  }
  return {
    wordReviewed: reviewed.length,
    disabled: reviewed.filter((row) => !row.entry.drawSafe).length,
    drawSafeWordIds: reviewed.filter((row) => row.entry.drawSafe).map((row) => row.word.id),
    englishUniquenessConflicts,
  };
}

const uiSystem = `You are a senior game UI localizer. Translate the English UI values into the requested target locale as natural native game UI, not literal word-for-word output. Return JSON only: {"translations":{"key":"value"}}. Preserve every placeholder exactly, including braces. Keep the brand Sketchfy Atlas unchanged. Use established game terms: Japanese Drawer is 描き手 (never 引き出し), a drawing prompt is お題 (never 描く言葉), and a player currently drawing is 描き手が描画中です. Do not add keys, omit keys, markdown, explanations, or quotation marks inside values.`;

async function reviewUi(config) {
  const directory = path.join(root, "src", "lib", "i18n");
  const english = JSON.parse(await readFile(path.join(directory, "en.json"), "utf8"));
  const keys = Object.keys(english);
  const counts = {};
  for (const locale of targets) {
    const targetPath = path.join(directory, `${locale}.json`);
    const localized = JSON.parse(await readFile(targetPath, "utf8"));
    const revised = { ...localized };
    const uiBatches = chunks(keys, 45);
    for (const group of chunks(uiBatches, 5)) {
      const outputs = await Promise.all(group.map((batch) => {
        const source = Object.fromEntries(batch.map((key) => [key, english[key]]));
        return openAiJson(config.apiKey, `${uiSystem}\nTarget locale: ${locale}.`, { translations: source });
      }));
      for (let index = 0; index < group.length; index += 1) {
        const batch = group[index];
        const output = outputs[index];
      const source = Object.fromEntries(batch.map((key) => [key, english[key]]));
      const translations = output.translations ?? {};
      if (Object.keys(translations).length !== batch.length) throw new Error(`UI_BATCH_LENGTH_INVALID:${locale}`);
      for (const key of batch) {
        const translated = clean(translations[key]);
        if (!translated || placeholders(translated) !== placeholders(english[key])) throw new Error(`UI_TRANSLATION_INVALID:${locale}:${key}`);
        revised[key] = translated;
      }
      process.stdout.write(`Reviewed UI ${locale} ${Math.min(keys.length, batch.at(-1) ? keys.indexOf(batch.at(-1)) + 1 : 0)}/${keys.length}\n`);
      }
    }
    if (!dryRun) await writeFile(targetPath, `${JSON.stringify(revised, null, 2)}\n`, "utf8");
    counts[locale] = keys.length;
  }
  return { uiReviewed: counts };
}

const config = await configuration();
const report = { generatedAt: new Date().toISOString(), vocabulary: null, ui: null, dryRun };
if (!onlyUi) report.vocabulary = await reviewWords(config);
if (!onlyWords) report.ui = await reviewUi(config);
await mkdir(path.join(root, "artifacts", "localization"), { recursive: true });
await writeFile(path.join(root, "artifacts", "localization", "full-localization-audit-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
process.stdout.write(`Full localization audit complete: words=${report.vocabulary?.wordReviewed ?? 0}, ui=${Object.values(report.ui?.uiReviewed ?? {}).reduce((sum, count) => sum + count, 0)}.\n`);
