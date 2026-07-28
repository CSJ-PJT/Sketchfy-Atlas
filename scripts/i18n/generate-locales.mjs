import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../../src/lib/i18n/", import.meta.url);
const source = JSON.parse(await readFile(new URL("en.json", root), "utf8"));
const targets = [
  ["ko", "ko.json"],
  ["ja", "ja.json"],
  ["zh-CN", "zh-CN.json"],
  ["es", "es.json"],
];
const fixed = new Set(["Sketchfy Atlas", "한국어", "English", "日本語", "简体中文", "Español"]);

function protect(value) {
  const tokens = [];
  const text = value.replace(/\{[^}]+\}/g, (match) => {
    const token = `__SKETCHFY_TOKEN_${tokens.length}__`;
    tokens.push(match);
    return token;
  });
  return { text, tokens };
}

function restore(value, tokens) {
  return tokens.reduce(
    (result, token, index) => result.replaceAll(`__SKETCHFY_TOKEN_${index}__`, token),
    value,
  );
}

async function translate(value, locale) {
  if (!value || fixed.has(value)) return value;
  const { text, tokens } = protect(value);
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", "en");
  url.searchParams.set("tl", locale);
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", text);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(url);
    if (response.ok) {
      const payload = await response.json();
      return restore(payload[0].map((part) => part[0]).join(""), tokens);
    }
    await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
  }
  throw new Error(`Translation failed for locale ${locale}`);
}

for (const [locale, filename] of targets) {
  const entries = Object.entries(source);
  const output = {};
  let cursor = 0;
  const workers = Array.from({ length: 8 }, async () => {
    while (cursor < entries.length) {
      const index = cursor++;
      const [key, value] = entries[index];
      output[key] = await translate(value, locale);
    }
  });
  await Promise.all(workers);
  const ordered = Object.fromEntries(entries.map(([key]) => [key, output[key]]));
  await writeFile(new URL(filename, root), `${JSON.stringify(ordered, null, 2)}\n`, "utf8");
  process.stdout.write(`${locale}: ${entries.length} keys generated\n`);
}
