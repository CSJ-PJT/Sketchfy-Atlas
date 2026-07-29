import { describe, expect, it } from "vitest";
import type { LearningSessionWord } from "../../../types/domain";
import { blankKoreanExample, buildLessonPlan, meaningChoices, shuffleSyllables, summarizeScoredLessonActivities } from "../lessonSession";

const words: LearningSessionWord[] = [
  { word_id: 1, word_ko: "거리", support_locale: "ja", support_meaning: "距離", support_definition: "二つの地点の間の隔たり。", localized_example: "家から学校までの距離は遠いです。", korean_romanization: "geori", localized_reading: "きょり", category: "장소", part_of_speech: "noun", syllable_count: 2, initial_consonants: "ㄱㄹ", example_ko: "집에서 학교까지 거리가 멀어요.", is_review: false, next_review_at: null },
  { word_id: 2, word_ko: "국수", support_locale: "ja", support_meaning: "麺", support_definition: "小麦粉などで作る細長い食べ物。", localized_example: "昼ごはんに麺を食べました。", korean_romanization: "guksu", localized_reading: "めん", category: "음식", part_of_speech: "noun", syllable_count: 2, initial_consonants: "ㄱㅅ", example_ko: "점심으로 국수를 먹었어요.", is_review: false, next_review_at: null },
  { word_id: 3, word_ko: "관습", support_locale: "ja", support_meaning: "習慣", support_definition: "長い間受け継がれてきた生活のしかた。", localized_example: "旧正月には伝統的な習慣があります。", korean_romanization: "gwanseup", localized_reading: "しゅうかん", category: "사물", part_of_speech: "noun", syllable_count: 2, initial_consonants: "ㄱㅅ", example_ko: "설날에는 전통 관습이 있어요.", is_review: false, next_review_at: null },
  { word_id: 4, word_ko: "그날", support_locale: "ja", support_meaning: "その日", support_definition: "特に指している日。", localized_example: "その日は雨が降りました。", korean_romanization: "geunal", localized_reading: "そのひ", category: "시간", part_of_speech: "noun", syllable_count: 2, initial_consonants: "ㄱㄴ", example_ko: "그날은 비가 왔어요.", is_review: false, next_review_at: null },
  { word_id: 5, word_ko: "도자기", support_locale: "ja", support_meaning: "陶磁器", support_definition: "土を形作って焼いた器。", localized_example: "博物館で古い陶磁器を見ました。", korean_romanization: "dojagi", localized_reading: "とうじき", category: "사물", part_of_speech: "noun", syllable_count: 3, initial_consonants: "ㄷㅈㄱ", example_ko: "박물관에서 오래된 도자기를 봤어요.", is_review: false, next_review_at: null },
];

describe("reviewed lesson generation", () => {
  it("keeps Japanese meaning options localized, unique, and free of Korean answer echoes", () => {
    const options = meaningChoices(words[0], words);
    expect(options).toHaveLength(4);
    expect(new Set(options).size).toBe(4);
    expect(options).toContain("距離");
    expect(options).not.toContain("거리");
  });

  it("creates a seven-activity plan with core recall for every one of five unique words", () => {
    const plan = buildLessonPlan(words);
    expect(plan).toHaveLength(7);
    expect(new Set(plan.map((item) => item.word.word_id)).size).toBe(5);
    for (const word of words) {
      expect(plan.some((item) => item.word.word_id === word.word_id && (item.type === "typing" || item.type === "sentence"))).toBe(true);
    }
  });

  it("never starts syllable arrangement in the correct order and keeps slots blank", () => {
    const shuffled = shuffleSyllables("도자기");
    expect(shuffled.join("")).not.toBe("도자기");
    expect(shuffleSyllables("눈")).toEqual([]);
  });

  it("uses a curated example blank instead of a generic sentence template", () => {
    const blank = blankKoreanExample("그날은 비가 왔어요.", "그날");
    expect(blank).toBe("___은 비가 왔어요.");
    expect(blank).not.toContain("이것은");
    expect(blank).not.toContain("그날");
  });

  it("separates completed work, correct work, remembered words, and review words", () => {
    const summary = summarizeScoredLessonActivities([
      { word_id: 1, activity_type: "meaning", correct: true, hint_stage: 0, revealed: false },
      { word_id: 1, activity_type: "sentence", correct: true, hint_stage: 0, revealed: false },
      { word_id: 2, activity_type: "syllables", correct: false, hint_stage: 1, revealed: false },
      { word_id: 2, activity_type: "typing", correct: true, hint_stage: 1, revealed: false },
      { word_id: 3, activity_type: "typing", correct: true, hint_stage: 0, revealed: false },
      { word_id: 4, activity_type: "sentence", correct: false, hint_stage: 0, revealed: true },
    ]);
    expect(summary.completedActivities).toBe(6);
    expect(summary.correctActivities).toBe(4);
    expect(summary.incorrectActivities).toBe(2);
    expect(summary.rememberedWordIds).toEqual([1, 3]);
    expect(summary.reviewWordIds).toEqual([2, 4]);
    expect(new Set([...summary.rememberedWordIds, ...summary.reviewWordIds]).size).toBe(4);
  });
});
