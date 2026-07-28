import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { SignupPage } from "../../features/auth/SignupPage";

vi.mock("../../lib/supabase/client", () => ({
  supabase: {
    auth: {
      signUp: vi.fn(),
    },
  },
}));

vi.mock("../../lib/supabase/api", () => ({
  createProfile: vi.fn(async () => ({ data: "", error: null })),
}));

vi.mock("../../hooks/authContext", () => ({
  useAuth: () => ({ adoptProfile: vi.fn() }),
}));

describe("SignupPage", () => {
  it("renders heading", async () => {
    const view = render(
      <MemoryRouter>
        <SignupPage />
      </MemoryRouter>,
    );

    const heading = screen.getByRole("heading");
    expect(heading).toBeInTheDocument();
    expect(view.container.querySelectorAll(".character-choice")).toHaveLength(12);
  });

  it("lets a new player choose a character before signing up", () => {
    const view = render(<MemoryRouter><SignupPage /></MemoryRouter>);
    const momo = view.container.querySelector('[aria-label$="Momo"]') as HTMLButtonElement;
    expect(momo).toBeTruthy();
    fireEvent.click(momo);
    expect(momo).toHaveAttribute("aria-pressed", "true");
  });
});
