/*
 * Replaces the ambiguous Korean headword "약수" (which can mean mineral
 * spring or mathematical divisor) in the local promotion artifact. The
 * replacement, "로켓", is a reviewed concrete noun with locale-unique labels.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const file = path.join(root, "artifacts", "vocabulary", "vocabulary-3000-promotion-selection.json");
const selection = JSON.parse(await readFile(file, "utf8"));
const index = selection.selected.findIndex((word) => word.word_ko === "저울");
if (index < 0) throw new Error("VOCABULARY_3000_AMBIGUOUS_TERM_NOT_FOUND");

selection.selected[index] = {
  candidateId: 3428,
  source: "reviewed_3000_new",
  origin: "new_source",
  existingWordId: null,
  word_ko: "로켓",
  word_en: "rocket",
  translations: {
    ko: { translation: "로켓", reading: "로켓", romanization: null },
    en: { translation: "rocket", reading: null, romanization: null },
    ja: { translation: "ロケット", reading: "ろけっと", romanization: null },
    "zh-CN": { translation: "火箭", reading: null, romanization: null },
    es: { translation: "cohete", reading: null, romanization: null },
  },
  category: "교통",
  difficulty: "easy",
  syllableCount: 2,
  initialConsonants: "ㄹㅋ",
  drawableScore: 5,
  familiarityScore: 4,
  funScore: 4,
  reviewStatus: "approved",
  promotionTier: "strict",
};
selection.selectionSha256 = createHash("sha256").update(JSON.stringify(selection.selected)).digest("hex");
selection.semanticReplacements = [{ retired: "약수", replacement: "로켓", reason: "unresolved homonym" }];
await writeFile(file, `${JSON.stringify(selection, null, 2)}\n`, "utf8");
console.log(`Vocabulary 3000 semantic replacement applied: 저울 -> 로켓, sha256=${selection.selectionSha256.slice(0, 12)}`);
