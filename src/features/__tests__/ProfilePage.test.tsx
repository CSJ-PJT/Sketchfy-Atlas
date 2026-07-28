import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfilePage } from "../profile/ProfilePage";

const adoptProfile = vi.fn();
const createProfile = vi.fn();

vi.mock("../../hooks/authContext", () => ({
  useAuth: () => ({ profile: null, adoptProfile }),
}));

vi.mock("../../lib/supabase/api", () => ({
  createProfile: (...args: unknown[]) => createProfile(...args),
  updateProfile: vi.fn(),
  getLearningProgress: vi.fn(),
}));

describe("profile completion", () => {
  afterEach(cleanup);
  beforeEach(() => {
    adoptProfile.mockClear();
    createProfile.mockReset();
  });
  it("adopts the returned profile and navigates without a reload", async () => {
    const saved = { id: "user-a", nickname: "테스터", preferred_language: "ja" };
    createProfile.mockResolvedValueOnce({ data: saved, error: null });
    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Routes>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/lobby" element={<div>LOBBY_READY</div>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText(/닉네임/), { target: { value: "테스터" } });
    fireEvent.change(screen.getByLabelText(/선호.*언어/), { target: { value: "ja" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(adoptProfile).toHaveBeenCalledWith(saved));
    expect(await screen.findByText("LOBBY_READY")).toBeInTheDocument();
    expect(createProfile).toHaveBeenCalledWith("테스터", "atlas", expect.objectContaining({
      preferredLanguage: "ja",
      countryCode: null,
      learningLanguage: null,
      koreanLevel: null,
    }));
  });

  it("does not enter ready state when profile creation fails", async () => {
    createProfile.mockResolvedValueOnce({ data: null, error: { message: "DUPLICATE" } });
    render(<MemoryRouter><ProfilePage /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText(/닉네임/), { target: { value: "테스터" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("해당 닉네임은 이미 사용 중입니다.");
    expect(adoptProfile).not.toHaveBeenCalled();
  });
});
