import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LobbyPage } from "../../features/lobby/LobbyPage";
import { MemoryRouter } from "react-router-dom";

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

  it("각 플레이 카드에서 선택한 모드의 실제 방 만들기 양식을 연다", async () => {
    authState.user = { id: "user-a" };
    authState.profile = { nickname: "민준", avatar_seed: null, preferred_language: "ko" };
    authState.state = "ready";
    const view = render(<MemoryRouter><LobbyPage /></MemoryRouter>);

    await waitFor(() => expect(view.container.querySelector(".mode-classic")).toBeInTheDocument());
    fireEvent.click(view.container.querySelector(".mode-classic") as HTMLElement);
    expect(screen.getByTestId("create-room-modal")).toBeVisible();
    expect((view.container.querySelector(".create-room-form select") as HTMLSelectElement).value).toBe("classic");

    fireEvent.click(view.container.querySelector(".create-room-form .section-heading button") as HTMLButtonElement);
    fireEvent.click(view.container.querySelector(".mode-learning button") as HTMLButtonElement);
    expect(screen.getByTestId("create-room-modal")).toBeVisible();
    expect((view.container.querySelector(".create-room-form select") as HTMLSelectElement).value).toBe("korean_learning");

    fireEvent.click(view.container.querySelector(".create-room-form .section-heading button") as HTMLButtonElement);
    fireEvent.click(view.container.querySelector(".mode-challenge button") as HTMLButtonElement);
    expect(screen.getByTestId("create-room-modal")).toBeVisible();
    expect((view.container.querySelector(".create-room-form select") as HTMLSelectElement).value).toBe("korean_challenge");

    view.unmount();
    authState.user = null;
    authState.profile = null;
    authState.state = "anonymous";
  });
});
