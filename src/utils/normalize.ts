export const normalizeText = (value: string): string =>
  value.trim().replace(/\s+/g, " ").toLowerCase();

export const normalizeNickname = (value: string): string =>
  value
    .trim()
    .replace(/\s{2,}/g, " ")
    .normalize("NFKC");

export const normalizeGuess = (value: string): string =>
  value
    .trim()
    .replace(/[\s]+/g, " ")
    .toLowerCase()
    .replace(/[.,!?():;"'`~!@#$%^&*+=<>?|\\[\]{}]/g, "");

export const normalizeKoreanGuess = (value: string): string =>
  value
    .trim()
    .replace(/\s+/g, "")
    .normalize("NFKC")
    .replace(/[^a-z0-9가-힣]/gi, "")
    .toLowerCase();

export const normalizeForComparison = (value: string): string =>
  normalizeKoreanGuess(value);

export const getDisplayLanguage = (value: string | null | undefined): "ko" | "en" | "global" => {
  if (value === "ko") return "ko";
  if (value === "en") return "en";
  if (value === "global") return "global";
  return "global";
};

export const getSyllableCount = (value: string): number => {
  const filtered = value.trim().replace(/\s+/g, "");
  if (!filtered) return 0;
  return Array.from(filtered).filter((c) => /[\uac00-\ud7a3]/.test(c)).length;
};

export const getInitialConsonants = (value: string): string => {
  const leadConsonants = [
    "ㄱ",
    "ㄲ",
    "ㄴ",
    "ㄷ",
    "ㄸ",
    "ㄹ",
    "ㅁ",
    "ㅂ",
    "ㅃ",
    "ㅅ",
    "ㅆ",
    "ㅇ",
    "ㅈ",
    "ㅉ",
    "ㅊ",
    "ㅋ",
    "ㅌ",
    "ㅍ",
    "ㅎ",
  ];

  const text = value.trim().replace(/\s+/g, "");
  if (!text) return "";

  return Array.from(text)
    .map((char) => {
      const code = char.codePointAt(0);
      if (!code || code < 0xac00 || code > 0xd7a3) return "";
      const idx = Math.floor((code - 0xac00) / (28 * 21));
      return idx < 0 || idx >= leadConsonants.length ? "" : leadConsonants[idx];
    })
    .join("");
};

export function makeWordSlug(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]/gu, "");
}
