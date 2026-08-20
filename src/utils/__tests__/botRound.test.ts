import { describe, expect, it } from "vitest";
import { getBotGuessScheduleKey } from "../botRound";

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
});
