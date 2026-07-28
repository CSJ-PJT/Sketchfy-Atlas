export function normalizeKoreanAnswer(value: string): string {
  return value
    .normalize("NFC")
    .toLocaleLowerCase("ko-KR")
    .replace(/\s+/gu, "")
    .replace(/[^\uAC00-\uD7A3\u3131-\u318E]/gu, "");
}

export function isKoreanAnswer(input: string, answer: string): boolean {
  const normalizedInput = normalizeKoreanAnswer(input);
  const normalizedAnswer = normalizeKoreanAnswer(answer);
  return normalizedInput.length > 0 && normalizedInput === normalizedAnswer;
}

/**
 * Normalizes a localized answer without discarding Japanese, Chinese, Spanish,
 * or other Unicode letters. Korean learning still accepts the Korean answer,
 * but a learner may also answer with the approved translation shown in their
 * own UI language.
 */
export function normalizeLocalizedAnswer(value: string): string {
  return value
    .normalize("NFC")
    .toLocaleLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

export function isLocalizedAnswer(input: string, translation: string | null | undefined): boolean {
  if (!translation) return false;
  const normalizedInput = normalizeLocalizedAnswer(input);
  const normalizedTranslation = normalizeLocalizedAnswer(translation);
  return normalizedInput.length > 0 && normalizedInput === normalizedTranslation;
}
