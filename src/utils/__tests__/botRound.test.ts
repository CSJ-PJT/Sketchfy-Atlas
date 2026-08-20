import { describe, expect, it } from "vitest";
import { getBotCorrectReaction, getBotGuessScheduleKey } from "../botRound";

describe("bot round scheduling", () => {
  const active = {
    hasBot: true,
    isHost: true,
    roomId: "room-1",
    roomStatus: "playing",
    roundId: "round-1",
    roundStatus: "drawing",
    userId: "host-1",
  };

  it("keeps one stable timer key while refreshed room objects describe the same round", () => {
    expect(getBotGuessScheduleKey({ ...active })).toBe(getBotGuessScheduleKey({ ...active }));
    expect(JSON.parse(getBotGuessScheduleKey(active) ?? "[]")).toEqual(["room-1", "round-1", "host-1"]);
  });

  it("does not schedule outside an active host-controlled bot round", () => {
    expect(getBotGuessScheduleKey({ ...active, hasBot: false })).toBeNull();
    expect(getBotGuessScheduleKey({ ...active, isHost: false })).toBeNull();
    expect(getBotGuessScheduleKey({ ...active, roundStatus: "finished" })).toBeNull();
  });

  it("maps a completed bot RPC into the same winner overlay contract", () => {
    expect(getBotCorrectReaction("round-1", {
      answer: "가스통",
      bot_user_id: "atlas",
      did_guess: true,
      score_delta: 38,
    })).toEqual({ answer: "가스통", roundId: "round-1", scoreDelta: 38, userId: "atlas" });
    expect(getBotCorrectReaction("round-1", {
      answer: null,
      bot_user_id: "atlas",
      did_guess: true,
      score_delta: 38,
    })).toBeNull();
  });
});
