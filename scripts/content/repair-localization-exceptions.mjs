import { readFile } from "node:fs/promises";

const keyFile = process.env.SKETCHFY_SUPABASE_INFO_PATH ?? "C:/Users/dan18/OneDrive/바탕 화면/Keys/Supabase Info.txt";
const raw = await readFile(keyFile, "utf8");
const pick = (names) => names.map((name) => raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"))?.[1]?.trim()).find(Boolean) ?? null;
const url = pick(["SUPABASE_URL"]);
const key = pick(["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "service_role", "Service role key", "Secret key"]);
if (!url || !key) throw new Error("LOCALIZATION_REPAIR_CONFIGURATION_UNAVAILABLE");
const repairs = {
  "돌멩이": { en: "pebble", ja: "小石", jaReading: "こいし", "zh-CN": "小石子", es: "guijarro" },
  "고속버스": { jaReading: "こうそくばす" },
  "금메달": { jaReading: "きんめだる" },
  "동남아": { jaReading: "とうなんあじあ" },
};
async function rest(endpoint, init = {}) {
  const response = await fetch(`${url}/rest/v1/${endpoint}`, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", ...init.headers } });
  if (!response.ok) throw new Error(`LOCALIZATION_REPAIR_${response.status}`);
  const text = await response.text();
  return text.trim() ? JSON.parse(text) : null;
}
for (const [word, values] of Object.entries(repairs)) {
  const rows = await rest(`sketchfy_words?select=id&word_ko=eq.${encodeURIComponent(word)}`);
  if (rows.length !== 1) throw new Error("LOCALIZATION_REPAIR_WORD_NOT_UNIQUE");
  const id = rows[0].id;
  for (const locale of ["en", "ja", "zh-CN", "es"]) {
    if (!values[locale]) continue;
    await rest(`sketchfy_word_translations?word_id=eq.${id}&locale=eq.${encodeURIComponent(locale)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ translation_text: values[locale], character_count: [...values[locale]].length, ...(locale === "ja" ? { reading: values.jaReading } : {}) }) });
  }
  if (values.en) await rest(`sketchfy_words?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ word_en: values.en }) });
  if (values.jaReading && !values.ja) await rest(`sketchfy_word_translations?word_id=eq.${id}&locale=eq.ja`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ reading: values.jaReading }) });
}
process.stdout.write("Localization exception repairs applied: 4 terms.\n");
