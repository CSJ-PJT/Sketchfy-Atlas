import { describe, expect, it } from "vitest";
import { dailyPackForDate, SEOUL_CONTENT_PACKS } from "../contentPacks";

describe("Seoul content packs", () => {
  it("keeps Seoul missions deterministic for the same Seoul date", () => {
    expect(dailyPackForDate(new Date("2026-07-30T01:00:00+09:00")).id)
      .toBe(dailyPackForDate(new Date("2026-07-30T22:00:00+09:00")).id);
  });

  it("only exposes the six reviewed Seoul mission identifiers", () => {
    expect(SEOUL_CONTENT_PACKS).toHaveLength(6);
    expect(new Set(SEOUL_CONTENT_PACKS.map((pack) => pack.missionId)).size).toBe(6);
    expect(SEOUL_CONTENT_PACKS.every((pack) => pack.status === "active")).toBe(true);
    expect(SEOUL_CONTENT_PACKS.every((pack) => pack.drawingWordIds.length === 5)).toBe(true);
    expect(SEOUL_CONTENT_PACKS.every((pack) => new Set(pack.drawingWordIds).size === 5)).toBe(true);
  });
});
