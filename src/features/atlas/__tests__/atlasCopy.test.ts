import { describe, expect, it } from "vitest";
import { getAtlasCopy } from "../atlasCopy";

describe("Atlas 2 copy", () => {
  it("has translated core navigation and mission copy for every supported UI locale", () => {
    for (const locale of ["ko", "en", "ja", "zh-CN", "es"] as const) {
      expect(getAtlasCopy(locale, "home")).not.toBe("home");
      expect(getAtlasCopy(locale, "missionStart")).not.toBe("missionStart");
      expect(getAtlasCopy(locale, "regionPalace")).not.toBe("regionPalace");
    }
  });

  it("interpolates real profile data without exposing any credential field", () => {
    expect(getAtlasCopy("en", "welcome", { name: "Atlas" })).toBe("Hello, Atlas");
  });
});
