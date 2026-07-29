import { describe, expect, it } from "vitest";
import { createLessonOutcome } from "../lessonModel";

const word = {
  word_id: 1,
  answer_ko: "시장",
  translation_text: "market",
  reading: null,
  romanization: null,
  definition: null,
  example: null,
  localized_category: "place",
  korean_syllable_count: 2,
  initial_consonants: "ㅅㅈ",
  translation_length: 6,
  translation_word_count: 1,
  ui_locale: "ko",
};

describe("lesson outcome model", () => {
  it("keeps learning progression separate from Classic scores", () => {
    const outcome = createLessonOutcome({ word, correct: true, hinted: false, directInput: true, responseMs: 900, lessonType: "typing", previousState: "new", now: new Date("2026-07-29T00:00:00.000Z") });
    expect(outcome.nextState).toBe("learning");
    expect(outcome.hintCount).toBe(0);
    expect(outcome.nextReviewAt).toBe("2026-07-30T00:00:00.000Z");
  });

  it("puts incorrect or hinted work back into the review queue", () => {
    const outcome = createLessonOutcome({ word, correct: false, hinted: true, directInput: false, responseMs: 1_000, lessonType: "sentence", previousState: "review", now: new Date("2026-07-29T00:00:00.000Z") });
    expect(outcome.nextState).toBe("lapsed");
    expect(outcome.hintCount).toBe(1);
    expect(outcome.nextReviewAt).toBe("2026-07-29T00:10:00.000Z");
  });
});
