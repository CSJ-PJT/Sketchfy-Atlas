import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LoginPage } from "../../features/auth/LoginPage";

vi.mock("../../lib/supabase/client", () => ({
  supabase: {
    auth: {
      signInWithPassword: vi.fn(),
    },
  },
}));

describe("로그인 페이지", () => {
  it("폼 렌더링", () => {
    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(container.querySelector("section.card.centered h1")).not.toBeNull();
    expect(container.querySelectorAll("input").length).toBeGreaterThanOrEqual(2);
    expect(container.querySelectorAll("button").length).toBeGreaterThan(1);
  });
});
