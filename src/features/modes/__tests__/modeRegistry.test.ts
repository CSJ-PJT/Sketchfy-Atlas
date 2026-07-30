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
    expect(MODE_REGISTRY.korean_challenge.availability).toBe("alpha");
    expect(MODE_REGISTRY.team_relay).toMatchObject({ availability: "coming_soon", gameplayKind: "team_relay" });
  });

  it("does not fall back unbuilt future modes into a Classic room", () => {
    for (const mode of [MODE_REGISTRY.atlas_relay, MODE_REGISTRY.bluff_sketch, MODE_REGISTRY.team_relay, MODE_REGISTRY.initial_rush, MODE_REGISTRY.memory_draw]) {
      expect(mode.availability).toBe("coming_soon");
      expect(mode.roomGameMode).toBeUndefined();
    }
    expect(MODE_REGISTRY.initial_quiz).toMatchObject({ gameplayKind: "initial_race", roomRequired: true, canvasRequired: false, roomGameMode: "initial_quiz" });
  });
});
