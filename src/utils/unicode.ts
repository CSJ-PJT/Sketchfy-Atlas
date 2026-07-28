const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;
const HANGUL_SYLLABLE = /[\uAC00-\uD7A3]/u;
const CJK_IDEOGRAPH = /\p{Script=Han}/u;

function codePoints(value: string): string[] {
  return Array.from(value.normalize("NFC"));
}

export function countHangulSyllables(value: string): number {
  return codePoints(value).filter((character) => HANGUL_SYLLABLE.test(character)).length;
}

export function countJapaneseCharacters(value: string): number {
  return codePoints(value).filter((character) => LETTER_OR_NUMBER.test(character)).length;
}

export function countChineseCharacters(value: string): number {
  return codePoints(value).filter((character) => CJK_IDEOGRAPH.test(character)).length;
}

export function countLatinCharacters(value: string): number {
  return codePoints(value).filter((character) => /\p{Script=Latin}/u.test(character)).length;
}

export function countWords(value: string): number {
  const normalized = value.normalize("NFC").trim();
  if (!normalized) return 0;
  if (typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
    return Array.from(segmenter.segment(normalized)).filter((segment) => segment.isWordLike).length;
  }
  return normalized.split(/\s+/u).filter(Boolean).length;
}

export function maskByCodePoints(value: string, mask = "○"): string {
  return codePoints(value)
    .map((character) => (LETTER_OR_NUMBER.test(character) ? mask : character))
    .join("");
}
