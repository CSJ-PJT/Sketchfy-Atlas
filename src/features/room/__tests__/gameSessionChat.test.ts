import { describe, expect, it } from "vitest";
import { isCurrentGameSessionMessage, isEphemeralPlayerMessage, messagesForGameSession, playerGridColumns } from "../gameSessionChat";
import type { ChatMessage } from "../../../types/domain";

const message = (id: number, session: string | null, type: ChatMessage["type"] = "chat"): ChatMessage => ({
  id, room_id: "room", game_session_id: session, round_id: "round", user_id: "player", type, content: "hello", is_correct: false, created_at: "2026-08-12T00:00:00.000Z",
});

describe("game session chat boundary", () => {
  it("shows only the active session after a new game starts", () => {
    expect(messagesForGameSession([message(1, "A"), message(2, "A"), message(3, "B")], "B").map((item) => item.id)).toEqual([3]);
  });

  it("rejects a late realtime message from the previous session", () => {
    expect(isCurrentGameSessionMessage(message(1, "A"), "B")).toBe(false);
  });

  it("keeps an active session transcript available after reload or rejoin", () => {
    expect(messagesForGameSession([message(1, "B"), message(2, "B")], "B")).toHaveLength(2);
  });
});

describe("ephemeral player chips", () => {
  it("accepts only fresh chat or guess events for a player bubble", () => {
    expect(isEphemeralPlayerMessage(message(1, "B", "chat"))).toBe(true);
    expect(isEphemeralPlayerMessage(message(2, "B", "correct"))).toBe(false);
    expect(isEphemeralPlayerMessage({ ...message(3, "B"), user_id: null })).toBe(false);
  });

  it("uses one row for up to three players and a compact two-row grid for four to six", () => {
    expect([2, 3].map(playerGridColumns)).toEqual([2, 3]);
    expect([4, 5, 6].map(playerGridColumns)).toEqual([3, 3, 3]);
  });
});
