import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LessonChoiceQuestion } from "../LessonQuestions";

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

describe("lesson questions", () => {
  it("does not render the answer as the initial-consonant prompt heading", () => {
    const view = render(<LessonChoiceQuestion displayWord={false} prompt="초성 퀴즈: ㅅㅈ" word={word} choices={["시장", "학교"]} selected={null} onChoose={() => undefined} />);
    expect(view.container.querySelector(".lesson-question-word")).toBeNull();
  });
});
