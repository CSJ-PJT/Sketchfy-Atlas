import { getPracticeWord } from "../../lib/supabase/api";
import type { PracticeWord } from "../../types/domain";
import type { AppLanguage } from "../../utils/language";

export function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const nextIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[nextIndex]] = [result[nextIndex], result[index]];
  }
  return result;
}

export function koreanSyllables(word: string) {
  return Array.from(word.replaceAll(/\s+/g, ""));
}

export function categoryGlyph(category: string | null | undefined) {
  const value = (category ?? "").toLowerCase();
  if (/(food|음식|식사)/.test(value)) return "🍚";
  if (/(animal|동물)/.test(value)) return "🐯";
  if (/(place|location|장소|city|building)/.test(value)) return "🏯";
  if (/(nature|자연|weather|날씨)/.test(value)) return "🌿";
  if (/(vehicle|transport|교통)/.test(value)) return "🚌";
  if (/(home|house|생활|object|사물)/.test(value)) return "🏠";
  return "✨";
}

export function subjectParticle(word: string) {
  const last = word.charCodeAt(word.length - 1);
  if (last < 0xac00 || last > 0xd7a3) return "는";
  return (last - 0xac00) % 28 === 0 ? "는" : "은";
}

export async function loadLessonWords(language: AppLanguage, count = 5): Promise<PracticeWord[]> {
  const words: PracticeWord[] = [];
  const seen = new Set<number>();
  const attempts = count * 5;
  for (let attempt = 0; attempt < attempts && words.length < count; attempt += 1) {
    const result = await getPracticeWord(language, "beginner");
    const word = result.data?.[0];
    if (!word || seen.has(word.word_id)) continue;
    seen.add(word.word_id);
    words.push(word);
  }
  if (words.length < count) throw new Error("LESSON_WORDS_UNAVAILABLE");
  return words;
}
