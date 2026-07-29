import type { PracticeWord } from "../../types/domain";

/** Client-side MVP model. Persistence is intentionally deferred until a
 * dedicated learning-progress contract exists; this never writes Classic
 * scores or room results. */
export type LearningWordState = "new" | "learning" | "review" | "mastered" | "lapsed";
export type LessonType = "introduce" | "picture" | "meaning" | "syllables" | "typing" | "sentence";

export type LessonOutcome = {
  word: PracticeWord;
  correct: boolean;
  hinted: boolean;
  hintCount: number;
  directInput: boolean;
  responseMs: number;
  lessonType: LessonType;
  previousState: LearningWordState;
  nextState: LearningWordState;
  nextReviewAt: string;
};

export function createLessonOutcome({ word, correct, hinted, directInput, responseMs, lessonType, previousState, now = new Date() }: Omit<LessonOutcome, "hintCount" | "nextState" | "nextReviewAt"> & { now?: Date }): LessonOutcome {
  const nextState: LearningWordState = !correct
    ? "lapsed"
    : hinted
      ? "review"
      : previousState === "new"
        ? "learning"
        : "mastered";
  const delayMs = nextState === "mastered" ? 7 * 24 * 60 * 60 * 1_000 : nextState === "learning" ? 24 * 60 * 60 * 1_000 : 10 * 60 * 1_000;
  return {
    word,
    correct,
    hinted,
    hintCount: hinted ? 1 : 0,
    directInput,
    responseMs: Math.max(0, responseMs),
    lessonType,
    previousState,
    nextState,
    nextReviewAt: new Date(now.getTime() + delayMs).toISOString(),
  };
}
