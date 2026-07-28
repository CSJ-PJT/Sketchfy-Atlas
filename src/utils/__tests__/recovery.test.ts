import { describe, expect, it } from "vitest";
import ko from "../../lib/i18n/ko.json";
import en from "../../lib/i18n/en.json";
import { deriveUserState } from "../authState";
import { canHostStartGame } from "../game";

describe("recovery contracts", () => {
  it("distinguishes every authentication and profile state", () => {
    expect(deriveUserState({ authLoading: true, profileLoading: false, hasUser: false, hasProfile: false })).toBe("authLoading");
    expect(deriveUserState({ authLoading: false, profileLoading: true, hasUser: true, hasProfile: false })).toBe("profileLoading");
    expect(deriveUserState({ authLoading: false, profileLoading: false, hasUser: false, hasProfile: false })).toBe("anonymous");
    expect(deriveUserState({ authLoading: false, profileLoading: false, hasUser: true, hasProfile: false })).toBe("authenticatedWithoutProfile");
    expect(deriveUserState({ authLoading: false, profileLoading: false, hasUser: true, hasProfile: true })).toBe("ready");
  });

  it("requires two players and every non-host player to be ready", () => {
    const waiting = [{ user_id: "host", is_ready: false }, { user_id: "guest", is_ready: false }];
    expect(canHostStartGame("host", "host", waiting)).toBe(false);
    expect(canHostStartGame("host", "guest", waiting.map((member) => ({ ...member, is_ready: true })))).toBe(false);
    expect(canHostStartGame("host", "host", waiting.map((member) => member.user_id === "guest" ? { ...member, is_ready: true } : member))).toBe(true);
  });

  it("has complete recovery translations in both languages", () => {
    const keys = [
      "browseAsVisitor", "classicOnlyNotice", "noPublicRooms", "roomListLoadError",
      "completeProfile", "ready", "startGame", "drawWord", "guessWord", "finalResult",
      "correctGuesses", "successfulDrawings",
    ] as const;
    for (const key of keys) {
      expect(ko[key]).toBeTruthy();
      expect(en[key]).toBeTruthy();
    }
  });
});
