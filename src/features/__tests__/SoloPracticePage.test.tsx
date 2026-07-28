import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { SoloPracticePage } from "../practice/SoloPracticePage";

vi.mock("../canvas/SketchCanvas", () => ({
  SketchCanvas: () => <div data-testid="practice-canvas" />,
}));

vi.mock("../../lib/supabase/api", () => ({
  getPracticeWord: vi.fn(async () => ({
    data: [{ answer_ko: "고추", korean_syllable_count: 2, initial_consonants: "ㄱㅊ", translation_text: "chili pepper", reading: null, romanization: "gochu" }],
    error: null,
  })),
}));

describe("solo practice", () => {
  afterEach(cleanup);

  it("provides a dedicated exit action back to the lobby", async () => {
    const view = render(
      <MemoryRouter initialEntries={["/practice"]}>
        <Routes>
          <Route path="/practice" element={<SoloPracticePage />} />
          <Route path="/lobby" element={<div>LOBBY_READY</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId("solo-practice")).toBeVisible());
    const exit = view.container.querySelector(".practice-exit");
    expect(exit).toBeInstanceOf(HTMLButtonElement);
    fireEvent.click(exit as HTMLButtonElement);
    expect(await screen.findByText("LOBBY_READY")).toBeVisible();
  });
});
