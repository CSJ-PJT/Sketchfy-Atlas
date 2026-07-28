import { describe, expect, it } from "vitest";
import { computeRemainingSeconds } from "../timing";

describe("computeRemainingSeconds", () => {
  it("��� ���� �ð��� ���", () => {
    const now = Date.parse("2026-07-23T00:00:00.000Z");
    expect(computeRemainingSeconds("2026-07-23T00:01:00.000Z", now)).toBe(60);
  });

  it("���� �ð��� 0", () => {
    const now = Date.parse("2026-07-23T01:00:00.000Z");
    expect(computeRemainingSeconds("2026-07-23T00:59:00.000Z", now)).toBe(0);
  });
});
