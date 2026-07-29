import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LobbyPage } from "../../features/lobby/LobbyPage";
import { MemoryRouter, useLocation } from "react-router-dom";

const authState: { user: { id: string } | null; profile: { nickname: string; avatar_seed: string | null; preferred_language: string } | null; state: "anonymous" | "ready" } = {
  user: null,
  profile: null,
  state: "anonymous",
};

vi.mock("../../hooks/authContext", () => ({ useAuth: () => authState }));

vi.mock("../../lib/realtime", () => ({
  createLobbyPresenceChannel: () => ({ connect: vi.fn(), close: vi.fn() }),
}));

vi.mock("../../lib/supabase/api", () => ({
  listPublicRooms: vi.fn(async () => ({ data: [], error: null })),
  getMyActiveRoom: vi.fn(async () => ({ data: null, error: null })),
  createRoom: vi.fn(),
  joinRoomByCode: vi.fn(),
}));

describe("로비 페이지", () => {
  function LocationProbe() {
    const location = useLocation();
    return <output data-testid="location">{location.pathname}</output>;
  }
  it("빈 상태 메시지", async () => {
    render(
      <MemoryRouter>
        <LobbyPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("현재 참여 가능한 방이 없습니다.")).toBeInTheDocument();
    });
  });

  it("Classic은 방 만들기를 열고, 학습은 독립 세션으로, 도전은 개편 중으로 연결한다", async () => {
    authState.user = { id: "user-a" };
    authState.profile = { nickname: "민준", avatar_seed: null, preferred_language: "ko" };
    authState.state = "ready";
    const view = render(<MemoryRouter><LobbyPage /><LocationProbe /></MemoryRouter>);

    await waitFor(() => expect(view.container.querySelector(".mode-classic")).toBeInTheDocument());
    fireEvent.click(view.container.querySelector(".mode-classic") as HTMLElement);
    expect(screen.getByTestId("create-room-modal")).toBeVisible();
    expect(view.container.querySelector(".create-room-form select")).not.toBeInTheDocument();

    fireEvent.click(view.container.querySelector(".create-room-form .section-heading button") as HTMLButtonElement);
    fireEvent.click(view.container.querySelector(".mode-learning button") as HTMLButtonElement);
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/learning"));

    fireEvent.click(view.container.querySelector(".mode-challenge button") as HTMLButtonElement);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible());
    expect(screen.getByTestId("location")).toHaveTextContent("/");
    fireEvent.click(view.container.querySelector(".mode-maintenance-modal .btn.btn-primary") as HTMLButtonElement);

    fireEvent.click(view.container.querySelector(".mode-team button") as HTMLButtonElement);
    expect(screen.getByRole("dialog")).toBeVisible();

    view.unmount();
    authState.user = null;
    authState.profile = null;
    authState.state = "anonymous";
  });
});
