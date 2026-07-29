/*
 * Applies narrowly reviewed Japanese corrections to the local 3,000-word
 * promotion artifact, then recalculates the selection fingerprint used by
 * the generated migration. It has no network or database side effects.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const file = path.join(root, "artifacts", "vocabulary", "vocabulary-3000-promotion-selection.json");
const selection = JSON.parse(await readFile(file, "utf8"));
const overrides = new Map([
  ["기러기", { translation: "雁", reading: "がん" }],
  ["애완동물목욕용품", { translation: "ペット用入浴用品", reading: "ぺっとようにゅうよくようひん" }],
  ["아기용목욕장난감", { translation: "赤ちゃん用バストイ", reading: "あかちゃんようばすとい" }],
  ["적외선카메라", { translation: "赤外線カメラ", reading: "せきがいせんかめら" }],
  ["발코니의자", { translation: "バルコニーの椅子", reading: "ばるこにーのいす" }],
  ["욕실용품", { translation: "浴室用品", reading: "よくしつようひん" }],
  ["실감기", { translation: "糸巻き器", reading: "いとまきき" }],
]);

let applied = 0;
for (const word of selection.selected) {
  const override = overrides.get(word.word_ko);
  if (!override) continue;
  word.translations.ja.translation = override.translation;
  word.translations.ja.reading = override.reading;
  if (word.word_ko === "실감기") {
    word.word_en = "yarn winder";
    word.translations.en.translation = "yarn winder";
    word.translations["zh-CN"].translation = "绕线器";
    word.translations.es.translation = "devanadora";
  }
  applied += 1;
}
if (applied !== overrides.size) throw new Error(`VOCABULARY_3000_OVERRIDE_TARGET_MISSING:${applied}/${overrides.size}`);
selection.selectionSha256 = createHash("sha256").update(JSON.stringify(selection.selected)).digest("hex");
selection.localizationOverrides = [...overrides.keys()];
await writeFile(file, `${JSON.stringify(selection, null, 2)}\n`, "utf8");
console.log(`Vocabulary 3000 localization overrides applied: ${applied}, sha256=${selection.selectionSha256.slice(0, 12)}`);
