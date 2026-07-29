import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LearningSessionWord } from "../../../types/domain";
import { KoreanRecallQuestion, MeaningChoiceQuestion, SyllableArrangeQuestion, WordIntroductionCard } from "../LearningActivities";
import { getLearningCopy } from "../learningCopy";

const word: LearningSessionWord = {
  word_id: 5, word_ko: "도자기", support_locale: "ja", support_meaning: "陶磁器", support_definition: "土を形作って焼いた器。", localized_example: "博物館で古い陶磁器を見ました。", korean_romanization: "dojagi", localized_reading: "とうじき", category: "사물", part_of_speech: "noun", syllable_count: 3, initial_consonants: "ㄷㅈㄱ", example_ko: "박물관에서 오래된 도자기를 봤어요.", is_review: false, next_review_at: null,
};

describe("reviewed learning components", () => {
  afterEach(() => cleanup());

  it("renders only localized meaning choices for a Japanese support learner", () => {
    const view = render(<MeaningChoiceQuestion word={word} choices={["陶磁器", "麺", "習慣", "その日"]} copy={getLearningCopy("ja")} onAnswer={() => undefined} />);
    expect(Array.from(view.container.querySelectorAll(".lesson-choice")).map((node) => node.textContent)).toEqual(["陶磁器", "麺", "習慣", "その日"]);
    expect(view.container.querySelectorAll(".lesson-choice")).toHaveLength(4);
  });

  it("uses truly empty syllable slots and lets the learner choose a syllable", () => {
    const onAdd = vi.fn();
    const view = render(<SyllableArrangeQuestion word={word} available={["기", "도", "자"]} selected={[]} usedSources={[]} copy={getLearningCopy("ko")} onAdd={onAdd} onRemove={() => undefined} onCheck={() => undefined} />);
    expect(view.container.querySelectorAll(".syllable-empty")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "도" }));
    expect(onAdd).toHaveBeenCalledWith("도", 1);
  });

  it("provides typing context without rendering the Korean answer in the prompt", () => {
    const view = render(<KoreanRecallQuestion type="typing" word={word} value="" copy={getLearningCopy("ja")} onChange={() => undefined} onSubmit={(event) => event.preventDefault()} />);
    expect(view.container.textContent).toContain("___를 봤어요.");
    expect(view.container.querySelector(".lesson-recall-clues")?.textContent).not.toContain("도자기");
    expect(view.container.textContent).toContain("陶磁器");
  });

  it("shows a reviewed word introduction before assessment", () => {
    const view = render(<WordIntroductionCard word={word} copy={getLearningCopy("ja")} />);
    expect(view.container.textContent).toContain("陶磁器");
    expect(view.container.textContent).toContain("博物館で古い陶磁器を見ました。");
  });
});
