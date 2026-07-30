import type { GameMode } from "../../types/domain";

/**
 * Product-level game modes are deliberately separate from the database room
 * enum.  A mode must declare its core interaction before the lobby can make
 * it playable; colour alone is never a gameplay contract.
 */
export type ExperienceModeId =
  | "classic"
  | "initial_quiz"
  | "korean_learning"
  | "korean_challenge"
  | "solo_practice"
  | "atlas_relay"
  | "bluff_sketch"
  | "team_relay"
  | "initial_rush"
  | "memory_draw";
export type GameplayKind =
  | "drawing_guess"
  | "initial_race"
  | "lesson_session"
  | "quiz_gauntlet"
  | "canvas_practice"
  | "relay"
  | "bluff"
  | "team_relay"
  | "memory_draw";
export type ModeAvailability = "available" | "alpha" | "coming_soon" | "disabled";

export type ExperienceModeDefinition = {
  id: ExperienceModeId;
  titleKey: string;
  descriptionKey: string;
  gameplayKind: GameplayKind;
  route: string;
  roomRequired: boolean;
  canvasRequired: boolean;
  multiplayer: boolean;
  availability: ModeAvailability;
  minPlayers: number;
  maxPlayers: number;
  accent: "indigo" | "orange" | "green" | "sky" | "coral" | "purple";
  icon: "palette" | "zap" | "book" | "trophy" | "pencil" | "users" | "sparkles";
  /** Only modes that still use the validated room protocol have this value. */
  roomGameMode?: GameMode;
};

export const MODE_REGISTRY: Record<ExperienceModeId, ExperienceModeDefinition> = {
  classic: {
    id: "classic",
    titleKey: "atlasModeClassic",
    descriptionKey: "atlasModeClassicDescription",
    gameplayKind: "drawing_guess",
    route: "/lobby",
    roomRequired: true,
    canvasRequired: true,
    multiplayer: true,
    availability: "available",
    minPlayers: 2,
    maxPlayers: 8,
    accent: "indigo",
    icon: "palette",
    roomGameMode: "classic",
  },
  initial_quiz: {
    id: "initial_quiz",
    titleKey: "atlasModeInitialQuiz",
    descriptionKey: "atlasModeInitialQuizDescription",
    gameplayKind: "initial_race",
    route: "/lobby",
    roomRequired: true,
    canvasRequired: false,
    multiplayer: true,
    availability: "available",
    minPlayers: 2,
    maxPlayers: 8,
    accent: "coral",
    icon: "zap",
    roomGameMode: "initial_quiz",
  },
  korean_learning: {
    id: "korean_learning",
    titleKey: "atlasModeLearning",
    descriptionKey: "atlasModeLearningDescription",
    gameplayKind: "lesson_session",
    route: "/learning",
    roomRequired: false,
    canvasRequired: false,
    multiplayer: false,
    // Reviewed content, server-bound scoring, and durable review scheduling
    // are released as a clearly labelled independent alpha experience.
    availability: "alpha",
    minPlayers: 1,
    maxPlayers: 1,
    accent: "orange",
    icon: "book",
  },
  korean_challenge: {
    id: "korean_challenge",
    titleKey: "atlasModeChallenge",
    descriptionKey: "atlasModeChallengeDescription",
    gameplayKind: "quiz_gauntlet",
    route: "/challenge",
    roomRequired: false,
    canvasRequired: false,
    multiplayer: false,
    // Challenge is an independent, clearly labelled alpha; it never opens a
    // Classic room or Canvas fallback.
    availability: "alpha",
    minPlayers: 1,
    maxPlayers: 1,
    accent: "green",
    icon: "trophy",
  },
  solo_practice: {
    id: "solo_practice",
    titleKey: "atlasModeSolo",
    descriptionKey: "atlasModeSoloDescription",
    gameplayKind: "canvas_practice",
    route: "/practice",
    roomRequired: false,
    canvasRequired: true,
    multiplayer: false,
    availability: "available",
    minPlayers: 1,
    maxPlayers: 1,
    accent: "sky",
    icon: "pencil",
  },
  atlas_relay: {
    id: "atlas_relay",
    titleKey: "atlasModeRelay",
    descriptionKey: "atlasModeRelayDescription",
    gameplayKind: "relay",
    route: "/play",
    roomRequired: true,
    canvasRequired: true,
    multiplayer: true,
    availability: "coming_soon",
    minPlayers: 3,
    maxPlayers: 8,
    accent: "purple",
    icon: "sparkles",
  },
  bluff_sketch: {
    id: "bluff_sketch",
    titleKey: "atlasModeBluff",
    descriptionKey: "atlasModeBluffDescription",
    gameplayKind: "bluff",
    route: "/play",
    roomRequired: true,
    canvasRequired: true,
    multiplayer: true,
    availability: "coming_soon",
    minPlayers: 3,
    maxPlayers: 8,
    accent: "coral",
    icon: "users",
  },
  team_relay: {
    id: "team_relay",
    titleKey: "atlasModeTeamRelay",
    descriptionKey: "atlasModeTeamRelayDescription",
    gameplayKind: "team_relay",
    route: "/team",
    roomRequired: true,
    canvasRequired: true,
    multiplayer: true,
    availability: "coming_soon",
    minPlayers: 4,
    maxPlayers: 8,
    accent: "green",
    icon: "users",
  },
  initial_rush: {
    id: "initial_rush",
    titleKey: "atlasModeInitialRush",
    descriptionKey: "atlasModeInitialRushDescription",
    gameplayKind: "initial_race",
    route: "/play",
    roomRequired: false,
    canvasRequired: false,
    multiplayer: false,
    availability: "coming_soon",
    minPlayers: 1,
    maxPlayers: 1,
    accent: "coral",
    icon: "zap",
  },
  memory_draw: {
    id: "memory_draw",
    titleKey: "atlasModeMemoryDraw",
    descriptionKey: "atlasModeMemoryDrawDescription",
    gameplayKind: "memory_draw",
    route: "/play",
    roomRequired: false,
    canvasRequired: true,
    multiplayer: false,
    availability: "coming_soon",
    minPlayers: 1,
    maxPlayers: 4,
    accent: "sky",
    icon: "sparkles",
  },
};

export function isIndependentMode(mode: ExperienceModeId) {
  return !MODE_REGISTRY[mode].roomRequired;
}
