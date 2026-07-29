import type { GameMode } from "../../types/domain";

/**
 * Product-level game modes are deliberately separate from the database room
 * enum.  A mode must declare its core interaction before the lobby can make
 * it playable; colour alone is never a gameplay contract.
 */
export type ExperienceModeId = "classic" | "korean_learning" | "korean_challenge" | "solo_practice" | "team_relay";
export type GameplayKind = "drawing_guess" | "lesson_session" | "quiz_gauntlet" | "canvas_practice" | "team_relay";
export type ModeAvailability = "available" | "alpha" | "coming_soon" | "disabled";

export type ExperienceModeDefinition = {
  id: ExperienceModeId;
  gameplayKind: GameplayKind;
  route: string;
  roomRequired: boolean;
  canvasRequired: boolean;
  multiplayer: boolean;
  availability: ModeAvailability;
  /** Only modes that still use the validated room protocol have this value. */
  roomGameMode?: GameMode;
};

export const MODE_REGISTRY: Record<ExperienceModeId, ExperienceModeDefinition> = {
  classic: {
    id: "classic",
    gameplayKind: "drawing_guess",
    route: "/lobby",
    roomRequired: true,
    canvasRequired: true,
    multiplayer: true,
    availability: "available",
    roomGameMode: "classic",
  },
  korean_learning: {
    id: "korean_learning",
    gameplayKind: "lesson_session",
    route: "/learning",
    roomRequired: false,
    canvasRequired: false,
    multiplayer: false,
    // Reviewed content, server-bound scoring, and durable review scheduling
    // are released as a clearly labelled independent alpha experience.
    availability: "alpha",
  },
  korean_challenge: {
    id: "korean_challenge",
    gameplayKind: "quiz_gauntlet",
    route: "/challenge",
    roomRequired: false,
    canvasRequired: false,
    multiplayer: false,
    // Challenge shares the learning-content pipeline, so it stays private
    // while that pipeline is being rebuilt as well.
    availability: "coming_soon",
  },
  solo_practice: {
    id: "solo_practice",
    gameplayKind: "canvas_practice",
    route: "/practice",
    roomRequired: false,
    canvasRequired: true,
    multiplayer: false,
    availability: "available",
  },
  team_relay: {
    id: "team_relay",
    gameplayKind: "team_relay",
    route: "/team",
    roomRequired: true,
    canvasRequired: true,
    multiplayer: true,
    availability: "coming_soon",
  },
};

export function isIndependentMode(mode: ExperienceModeId) {
  return !MODE_REGISTRY[mode].roomRequired;
}
