import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const locales = ["ko", "en", "ja", "zh-CN", "es"];
const forbidden = {
  ko: ["권위 있는"],
  ja: ["全ランキング", '"home": "家"'],
  "zh-CN": ["留出空间", '"home": "家"', '"profile": "轮廓"', '"lobby": "大堂"'],
  es: ["Hogar", "partituras", "salir de la habitación"],
};

const placeholderPattern = /\{[a-zA-Z][a-zA-Z0-9_]*\}/g;
const tagPattern = /<\/?[a-zA-Z][^>]*>/g;
const errors = [];
const bundles = {};

for (const locale of locales) {
  const source = await readFile(path.join(root, "src", "lib", "i18n", `${locale}.json`), "utf8");
  try {
    bundles[locale] = JSON.parse(source);
  } catch (error) {
    errors.push(`${locale}: invalid JSON (${error.message})`);
    continue;
  }
  for (const term of forbidden[locale] ?? []) {
    if (source.includes(term)) errors.push(`${locale}: forbidden wording: ${term}`);
  }
}

const base = bundles.ko ?? {};
const baseKeys = Object.keys(base).sort();
for (const locale of locales) {
  const bundle = bundles[locale];
  if (!bundle) continue;
  const keys = Object.keys(bundle).sort();
  const missing = baseKeys.filter((key) => !keys.includes(key));
  const extra = keys.filter((key) => !baseKeys.includes(key));
  if (missing.length) errors.push(`${locale}: missing keys: ${missing.join(", ")}`);
  if (extra.length) errors.push(`${locale}: extra keys: ${extra.join(", ")}`);
  for (const key of baseKeys) {
    const value = bundle[key];
    if (typeof value !== "string" || value.trim() === "") {
      errors.push(`${locale}.${key}: empty translation`);
      continue;
    }
    if (/\b[a-z][a-z0-9]*_[a-z0-9_]+\b/i.test(value)) errors.push(`${locale}.${key}: raw snake_case value`);
    const expectedPlaceholders = (base[key].match(placeholderPattern) ?? []).sort().join("|");
    const actualPlaceholders = (value.match(placeholderPattern) ?? []).sort().join("|");
    if (expectedPlaceholders !== actualPlaceholders) errors.push(`${locale}.${key}: placeholder mismatch`);
    const expectedTags = (base[key].match(tagPattern) ?? []).sort().join("|");
    const actualTags = (value.match(tagPattern) ?? []).sort().join("|");
    if (expectedTags !== actualTags) errors.push(`${locale}.${key}: HTML tag mismatch`);
  }
}

if (errors.length) {
  process.stderr.write(`Localization quality check failed:\n${errors.map((error) => `- ${error}`).join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Localization quality check passed for ${locales.length} locales and ${baseKeys.length} keys.\n`);
}
