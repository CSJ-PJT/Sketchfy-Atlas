import { describe, expect, it } from "vitest";
import { MODE_REGISTRY } from "../modeRegistry";

describe("mode registry", () => {
  it("keeps Classic on the validated drawing room protocol only", () => {
    expect(MODE_REGISTRY.classic.roomRequired).toBe(true);
    expect(MODE_REGISTRY.classic.gameplayKind).toBe("drawing_guess");
    expect(MODE_REGISTRY.classic.roomGameMode).toBe("classic");
  });

  it("keeps learning and challenge out of rooms, with only reviewed learning released as alpha", () => {
    expect(MODE_REGISTRY.korean_learning).toMatchObject({ route: "/learning", roomRequired: false, canvasRequired: false, gameplayKind: "lesson_session" });
    expect(MODE_REGISTRY.korean_challenge).toMatchObject({ route: "/challenge", roomRequired: false, canvasRequired: false, gameplayKind: "quiz_gauntlet" });
    expect(MODE_REGISTRY.korean_learning.availability).toBe("alpha");
    expect(MODE_REGISTRY.korean_challenge.availability).toBe("coming_soon");
    expect(MODE_REGISTRY.team_relay).toMatchObject({ availability: "coming_soon", gameplayKind: "team_relay" });
  });
});
