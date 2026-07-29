import type { LearningSessionWord } from "../../types/domain";

export type LessonActivityType = "meaning" | "syllables" | "typing" | "sentence";

export type LessonPlanItem = {
  id: string;
  type: LessonActivityType;
  word: LearningSessionWord;
};

export function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const nextIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[nextIndex]] = [result[nextIndex], result[index]];
  }
  return result;
}

export function koreanSyllables(value: string) {
  return Array.from(value.replace(/\s+/g, ""));
}

export function shuffleSyllables(word: string) {
  const syllables = koreanSyllables(word);
  if (syllables.length < 2) return [];
  const original = syllables.join("");
  const shuffled = shuffle(syllables);
  if (shuffled.join("") === original) {
    return [...shuffled.slice(1), shuffled[0]];
  }
  return shuffled;
}

export function buildLessonPlan(words: LearningSessionWord[]): LessonPlanItem[] {
  if (words.length !== 5) return [];
  const [first, second, third, fourth, fifth] = words;
  const syllableWord = words.find((word) => koreanSyllables(word.word_ko).length >= 2) ?? second;
  return [
    { id: `meaning-${first.word_id}`, type: "meaning", word: first },
    { id: `syllables-${syllableWord.word_id}`, type: "syllables", word: syllableWord },
    { id: `typing-${second.word_id}`, type: "typing", word: second },
    { id: `sentence-${third.word_id}`, type: "sentence", word: third },
    { id: `typing-${fourth.word_id}`, type: "typing", word: fourth },
    { id: `sentence-${fifth.word_id}`, type: "sentence", word: fifth },
    { id: `typing-final-${first.word_id}`, type: "typing", word: first },
  ];
}

export function meaningChoices(word: LearningSessionWord, candidates: LearningSessionWord[]) {
  const ordered = candidates
    .filter((candidate) => candidate.word_id !== word.word_id)
    .sort((left, right) => {
      const leftPriority = Number(left.category === word.category) * 2 + Number(left.part_of_speech === word.part_of_speech);
      const rightPriority = Number(right.category === word.category) * 2 + Number(right.part_of_speech === word.part_of_speech);
      return rightPriority - leftPriority;
    });
  const seen = new Set<string>([word.support_meaning.trim().toLocaleLowerCase()]);
  const distractors: string[] = [];
  for (const candidate of ordered) {
    const value = candidate.support_meaning.trim();
    const normalized = value.toLocaleLowerCase();
    if (!value || value === word.word_ko || seen.has(normalized)) continue;
    seen.add(normalized);
    distractors.push(value);
    if (distractors.length === 3) break;
  }
  return distractors.length === 3 ? shuffle([word.support_meaning, ...distractors]) : [];
}

export function blankKoreanExample(example: string, answer: string) {
  const at = example.indexOf(answer);
  if (at < 0) return null;
  return `${example.slice(0, at)}___${example.slice(at + answer.length)}`;
}

export function lessonHint(word: LearningSessionWord, stage: number) {
  const syllables = koreanSyllables(word.word_ko);
  if (stage === 1) return { kind: "category", value: word.category };
  if (stage === 2) return { kind: "syllable_count", value: String(syllables.length) };
  if (stage === 3) return { kind: "initials", value: word.initial_consonants ?? "" };
  if (stage === 4) return { kind: "first_syllable", value: syllables[0] ?? "" };
  return null;
}

export function makeLessonSessionId() {
  if (typeof window !== "undefined" && "crypto" in window && "randomUUID" in window.crypto) return window.crypto.randomUUID();
  return `lesson-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export type ScoredLessonActivity = {
  word_id: number;
  activity_type: LessonActivityType;
  correct: boolean;
  hint_stage: number;
  revealed: boolean;
};

/** Mirrors the server result contract for deterministic UI/test assertions. */
export function summarizeScoredLessonActivities(activities: ScoredLessonActivity[]) {
  const byWord = new Map<number, ScoredLessonActivity[]>();
  for (const activity of activities) {
    byWord.set(activity.word_id, [...(byWord.get(activity.word_id) ?? []), activity]);
  }
  const rememberedWordIds: number[] = [];
  const reviewWordIds: number[] = [];
  for (const [wordId, wordActivities] of byWord) {
    const core = [...wordActivities].reverse().find((activity) => activity.activity_type === "typing" || activity.activity_type === "sentence");
    const shouldReview = !core?.correct
      || wordActivities.some((activity) => !activity.correct || activity.revealed)
      || wordActivities.filter((activity) => activity.hint_stage > 0).length >= 2;
    if (shouldReview) reviewWordIds.push(wordId);
    else rememberedWordIds.push(wordId);
  }
  return {
    completedActivities: activities.length,
    correctActivities: activities.filter((activity) => activity.correct).length,
    incorrectActivities: activities.filter((activity) => !activity.correct).length,
    hintedActivities: activities.filter((activity) => activity.hint_stage > 0).length,
    uniqueWords: byWord.size,
    rememberedWordIds,
    reviewWordIds,
  };
}
