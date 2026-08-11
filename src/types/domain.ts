export type RoomVisibility = "public" | "private";
export type RoomStatus = "waiting" | "playing" | "finished" | "closed";
export type RoundStatus = "ready" | "drawing" | "finished" | "skipped";
export type MessageType = "chat" | "guess" | "system" | "correct" | "join" | "leave";
export type GameMode =
  | "classic"
  | "speed"
  | "team"
  | "relay"
  | "limited_draw"
  | "reverse_canvas"
  | "phrase"
  | "korean_learning"
  | "korean_challenge"
  | "initial_quiz"
  | "cooperative"
  | "daily_challenge";
export type LearningLevel = "beginner" | "elementary" | "intermediate" | "advanced";
export type HintMode = "progressive" | "immediate" | "minimal";
export type TeamKey = "red" | "blue";

export type RoomLanguage = "ko" | "en" | "global";
export type AnswerLanguage = "ko" | "en" | "global";
export type RoomRegion = "asia" | "america" | "europe" | "global";

export type ChatMessage = {
  id: number;
  room_id: string;
  game_session_id?: string | null;
  round_id: string | null;
  user_id: string | null;
  type: MessageType;
  content: string;
  is_correct: boolean;
  score_delta?: number | null;
  created_at: string;
};

export type InitialQuizAnswer = {
  user_id: string;
  nickname: string;
  answer: string;
  rank: number;
  score_delta: number;
  created_at: string;
};

export type InitialQuizState = {
  id: string;
  initials: string;
  status: "active" | "finished";
  ends_at: string;
  participant_count: number;
  answers: InitialQuizAnswer[];
};

export type RoomMember = {
  room_id: string;
  user_id: string;
  is_bot?: boolean;
  bot_key?: string | null;
  seat_order: number;
  score: number;
  is_ready: boolean;
  team_key?: TeamKey | null;
  joined_at: string;
  last_seen_at: string | null;
  last_guess_at?: string | null;
  left_at: string | null;
};

export type RoomProfile = {
  id: string;
  nickname: string;
  avatar_seed: string | null;
  country_code?: string | null;
  preferred_language?: string | null;
  timezone?: string | null;
  native_language?: string | null;
  learning_language?: string | null;
  korean_level?: string | null;
  games_played?: number;
  wins?: number;
  total_score?: number;
  daily_learning_goal?: number;
  show_romanization?: boolean;
  show_english_translation?: boolean;
};

export type RoomState = {
  id: string;
  code: string;
  name: string;
  host_id: string;
  status: RoomStatus;
  visibility: RoomVisibility;
  max_players: number;
  rounds_total: number;
  round_seconds: number;
  category: string;
  current_round: number;
  current_drawer_id: string | null;
  current_round_id: string | null;
  current_game_session_id: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  game_mode: GameMode;
  learning_level: LearningLevel | null;
  allow_translation_answer: boolean;
  hint_mode: HintMode;
  language: RoomLanguage;
  region: RoomRegion;
  quick_match: boolean;
};

export type PublicRoom = {
  id: string;
  code: string;
  name: string;
  status: RoomStatus;
  visibility: RoomVisibility;
  max_players: number;
  rounds_total: number;
  round_seconds: number;
  category: string;
  current_round: number;
  host_nickname: string | null;
  participant_count: number;
  created_at: string;
  language?: RoomLanguage;
  region?: RoomRegion;
  quick_match?: boolean;
  game_mode?: GameMode;
  learning_level?: LearningLevel | null;
  allow_translation_answer?: boolean;
  hint_mode?: HintMode;
};

export type RoundState = {
  id: string;
  room_id: string;
  round_no: number;
  drawer_id: string;
  status: RoundStatus;
  started_at: string;
  ends_at: string;
  ended_at: string | null;
  hint: string | null;
  difficulty: string | null;
  category: string | null;
};

export type CreateGuessResult = {
  word?: string | null;
  word_ko?: string | null;
  word_en?: string | null;
  hidden_length?: number;
  display_length?: number;
  hint?: string | null;
  category?: string;
  remaining?: number;
  total?: number;
  game_mode?: GameMode;
  learning_level?: LearningLevel | null;
  allow_translation_answer?: boolean;
  is_correct?: boolean;
  score_delta?: number;
  message?: string | null;
};

export type DrawerWordContext = {
  word_ko: string;
  word_en: string | null;
  localized_word: string;
  localized_reading: string | null;
  localized_definition: string | null;
  ui_locale: string;
};

export type LearningRoundSummary = {
  word_id: number;
  word_ko: string;
  word_en: string;
  romanization: string | null;
  part_of_speech: string | null;
  definition_ko: string | null;
  definition_en: string | null;
  example_ko: string | null;
  example_en: string | null;
  learning_level: LearningLevel | null;
  hint_mode: HintMode;
};

export type LearningHint = {
  stage: number;
  category: string | null;
  part_of_speech: string | null;
  syllable_count: number | null;
  initial_consonants: string | null;
  definition: string | null;
  example: string | null;
  romanization: string | null;
  display_text: string;
};

export type PracticeWord = {
  word_id: number;
  answer_ko: string;
  translation_text: string;
  reading: string | null;
  romanization: string | null;
  definition: string | null;
  example: string | null;
  localized_category: string | null;
  korean_syllable_count: number;
  initial_consonants: string | null;
  translation_length: number;
  translation_word_count: number;
  ui_locale: string;
};

/** A reviewed, sense-specific word returned only by the independent lesson RPC. */
export type LearningSessionWord = {
  word_id: number;
  word_ko: string;
  support_locale: string;
  support_meaning: string;
  support_definition: string;
  localized_example: string;
  korean_romanization: string;
  localized_reading: string | null;
  category: string;
  part_of_speech: string;
  syllable_count: number;
  initial_consonants: string | null;
  example_ko: string;
  is_review: boolean;
  next_review_at: string | null;
};

/** Each row is bound to the same server-issued, expiring lesson session. */
export type LearningSessionStartWord = LearningSessionWord & {
  session_id: string;
};

export type LearningAttempt = {
  word_id: number;
  activity_type: "meaning" | "syllables" | "typing" | "sentence";
  answer: string;
  hint_stage: number;
  response_ms: number;
  revealed: boolean;
};

export type LearningSessionCompletion = {
  completed_activities: number;
  correct_activities: number;
  incorrect_activities: number;
  hinted_activities: number;
  unique_words: number;
  remembered_word_ids: number[];
  review_word_ids: number[];
};

export type LearningReviewWord = {
  word_id: number;
  word_ko: string;
  support_meaning: string;
  support_definition: string;
  localized_example: string;
  korean_romanization: string;
  next_review_at: string;
  category: string;
  is_due: boolean;
};

export type AtlasMissionProgress = {
  mission_id: string;
  status: "started" | "completed";
  completed_at: string | null;
  stamp_id: string | null;
  unlocked_at: string | null;
};

export type DailyGoalProgress = {
  goal_key: "learning" | "play" | "atlas";
  completed: number;
  target: number;
};

export type LocalizedLearningHint = {
  stage: number;
  ui_locale: string;
  localized_category: string | null;
  localized_definition: string | null;
  localized_example: string | null;
  translation_mask: string;
  translation_length: number;
  translation_length_label: string;
  korean_mask: string;
  korean_syllable_count: number;
  initial_consonants: string | null;
  romanization_hint: string | null;
  can_show_translation: boolean;
  can_show_korean_answer: boolean;
};

export type LocalizedRoundSummary = {
  word_id: number;
  word_ko: string;
  translation_text: string;
  reading: string | null;
  romanization: string | null;
  definition: string | null;
  example: string | null;
  ui_locale: string;
};

export type RealtimeSketchEvent =
  | "stroke"
  | "erase"
  | "undo"
  | "clear"
  | "sync_request"
  | "sync_snapshot"
  | "round_start"
  | "round_end"
  | "stroke_points";

export type RealtimeParticipant = {
  id: string;
  nickname: string;
  online: boolean;
};

export type ToolType = "pen" | "brush" | "eraser";

export type PointerEventData = {
  x: number;
  y: number;
  pressure: number;
  color: string;
  size: number;
  tool: ToolType;
};

export type CanvasStroke = {
  strokeId: string;
  roomId: string;
  roundId: string | null;
  senderId: string;
  tool: ToolType;
  color: string;
  width: number;
  points: PointerEventData[];
  completed: boolean;
  undone: boolean;
  sequence: number;
};

export const DEFAULT_CANVAS_TOOLS = {
  color: "#222222",
  size: 4,
};
