import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { LearningSessionPage } from "../LearningPage";

const startLearningSession = vi.fn();
const getLearningProgress = vi.fn();
const getLearningReviewQueue = vi.fn();
const updateProfile = vi.fn();
const refreshProfile = vi.fn();
const setGameplayActive = vi.fn();
const profile: {
  nickname: string;
  avatar_seed: string | null;
  country_code: string | null;
  preferred_language: string;
  native_language: string | null;
  learning_language: string | null;
  korean_level: string | null;
} = {
  nickname: "학습자",
  avatar_seed: null,
  country_code: null,
  preferred_language: "ko",
  native_language: "ja",
  learning_language: "ko",
  korean_level: null,
};

vi.mock("../../../hooks/authContext", () => ({
  useAuth: () => ({ profile, state: "ready", refreshProfile }),
}));
vi.mock("../../../components/GameMusicProvider", () => ({ useGameMusic: () => ({ setGameplayActive }) }));
vi.mock("../../../lib/i18n", () => ({ useI18n: () => ({ language: "ko" }) }));
vi.mock("../../../lib/supabase/api", () => ({
  completeLearningSession: vi.fn(),
  getLearningProgress: (...args: unknown[]) => getLearningProgress(...args),
  getLearningReviewQueue: (...args: unknown[]) => getLearningReviewQueue(...args),
  startLearningSession: (...args: unknown[]) => startLearningSession(...args),
  updateProfile: (...args: unknown[]) => updateProfile(...args),
}));

const wordRows: Array<[number, string, string, string, string]> = [
  [1, "거리", "距離", "きょり", "집에서 학교까지 거리가 멀어요."],
  [2, "국수", "麺", "めん", "점심으로 국수를 먹었어요."],
  [3, "관습", "習慣", "しゅうかん", "설날에는 여러 전통 관습이 있어요."],
  [4, "그날", "その日", "そのひ", "그날은 비가 왔어요."],
  [5, "도자기", "陶磁器", "とうじき", "박물관에서 오래된 도자기를 봤어요."],
];

const words = wordRows.map(([word_id, word_ko, support_meaning, localized_reading, example_ko]) => ({
  session_id: "6a700000-0000-4000-8000-000000000001",
  word_id,
  word_ko,
  support_locale: "ja",
  support_meaning,
  support_definition: `${support_meaning}の説明`,
  localized_example: `${support_meaning}を使う例文です。`,
  korean_romanization: "romanized",
  localized_reading,
  category: "명사",
  part_of_speech: "noun",
  syllable_count: word_ko.length,
  initial_consonants: "ㄱ",
  example_ko,
  is_review: false,
  next_review_at: null,
}));

describe("LearningSessionPage", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("uses native language for lesson content even when the UI is Korean", async () => {
    getLearningProgress.mockResolvedValue({ data: [{ learned_count: 0, mastered_count: 0, review_due_count: 0, recent_accuracy: 0, current_streak: 0, total_sessions: 0 }], error: null });
    getLearningReviewQueue.mockResolvedValue({ data: [], error: null });
    startLearningSession.mockResolvedValue({ data: words, error: null });

    render(<MemoryRouter><LearningSessionPage /></MemoryRouter>);
    await screen.findByTestId("learning-home");
    fireEvent.click(screen.getByRole("button", { name: "5분 학습 시작" }));
    await screen.findByTestId("learning-introduction");
    expect(startLearningSession).toHaveBeenCalledWith("ja");
    expect(screen.getByText("距離")).toBeInTheDocument();
  });

  it("does not start content before a support language has been chosen", async () => {
    profile.native_language = null;
    render(<MemoryRouter><LearningSessionPage /></MemoryRouter>);
    await screen.findByTestId("native-language-setup");
    expect(startLearningSession).not.toHaveBeenCalled();
    profile.native_language = "ja";
  });
});
