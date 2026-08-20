import type {
  ChatMessage,
  CreateGuessResult,
  DrawerWordContext,
  GameMode,
  HintMode,
  InitialQuizState,
  LearningHint,
  LearningAttempt,
  LearningReviewWord,
  LearningSessionCompletion,
  LearningSessionStartWord,
  LearningSessionWord,
  AtlasMissionProgress,
  DailyGoalProgress,
  LearningLevel,
  LearningRoundSummary,
  PublicRoom,
  PracticeWord,
  LocalizedLearningHint,
  LocalizedRoundSummary,
  RoomLanguage,
  RoomMember,
  RoomProfile,
  RoomState,
  RoundState,
} from "../../types/domain";
import type { AppLanguage } from "../../utils/language";
import { supabase } from "./client";

export type ApiError = { message?: string };
export type ApiResponse<T> = { data: T; error: ApiError | null };
export type ApiResult<T> = PromiseLike<ApiResponse<T>>;

export async function createProfile(
  nickname: string,
  avatarSeed: string | null,
  meta: {
    countryCode?: string | null;
    preferredLanguage: AppLanguage;
    timeZone?: string | null;
    nativeLanguage?: string | null;
    learningLanguage?: string | null;
    koreanLevel?: string | null;
  },
) : Promise<ApiResponse<RoomProfile>> {
  const result = await supabase.rpc("sketchfy_create_profile", {
    p_nickname: nickname,
    p_avatar_seed: avatarSeed,
    p_country_code: meta.countryCode ?? null,
    p_preferred_language: meta.preferredLanguage,
    p_timezone: meta.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    p_native_language: meta.nativeLanguage ?? meta.preferredLanguage,
    p_learning_language: meta.learningLanguage ?? null,
    p_korean_level: meta.koreanLevel ?? null,
  });
  if (result.error) return { data: null as unknown as RoomProfile, error: result.error };
  const profileResult = await getMyProfile();
  return {
    data: profileResult.data as RoomProfile,
    error: profileResult.error ?? (profileResult.data ? null : { message: "PROFILE_NOT_VISIBLE_AFTER_SAVE" }),
  };
}

export async function getMyProfile(): Promise<ApiResponse<RoomProfile | null>> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) return { data: null, error: authError };
  if (!authData.user) return { data: null, error: null };
  return supabase
    .from("sketchfy_profiles")
    .select("id,nickname,avatar_seed,country_code,preferred_language,timezone,native_language,learning_language,korean_level,daily_learning_goal,show_romanization,show_english_translation,games_played,wins,total_score")
    .eq("id", authData.user.id)
    .maybeSingle() as unknown as ApiResult<RoomProfile | null>;
}

export async function updateProfile(
  nickname: string,
  avatarSeed: string | null,
  meta: {
    countryCode?: string | null;
    preferredLanguage: AppLanguage;
    timeZone?: string | null;
    nativeLanguage?: string | null;
    learningLanguage?: string | null;
    koreanLevel?: string | null;
  },
): Promise<ApiResponse<RoomProfile>> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { data: null as unknown as RoomProfile, error: { message: "AUTH_REQUIRED" } };
  const result = await supabase
    .from("sketchfy_profiles")
    .update({
      nickname,
      avatar_seed: avatarSeed,
      country_code: meta.countryCode ?? null,
      preferred_language: meta.preferredLanguage,
      timezone: meta.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
      native_language: meta.nativeLanguage ?? meta.preferredLanguage,
      learning_language: meta.learningLanguage ?? null,
      korean_level: meta.koreanLevel ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", data.user.id);
  if (result.error) return { data: null as unknown as RoomProfile, error: result.error };
  const profileResult = await getMyProfile();
  return {
    data: profileResult.data as RoomProfile,
    error: profileResult.error ?? (profileResult.data ? null : { message: "PROFILE_NOT_VISIBLE_AFTER_SAVE" }),
  };
}

export async function updatePreferredLanguage(language: AppLanguage): Promise<ApiResponse<null>> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { data: null, error: { message: "AUTH_REQUIRED" } };
  const result = await supabase
    .from("sketchfy_profiles")
    .update({ preferred_language: language, updated_at: new Date().toISOString() })
    .eq("id", data.user.id);
  return { data: null, error: result.error };
}

export async function listPublicRooms(): Promise<ApiResponse<PublicRoom[]>> {
  const result = await supabase.rpc("sketchfy_list_public_rooms", { p_limit: 50 });
  return {
    data: Array.isArray(result.data)
      ? result.data.map((row: Record<string, unknown>) => ({
          ...row,
          max_players: Number(row.max_players),
          rounds_total: Number(row.rounds_total),
          round_seconds: Number(row.round_seconds),
          current_round: Number(row.current_round),
          participant_count: Number(row.participant_count),
          game_mode: (row.game_mode ?? "classic") as GameMode,
        })) as PublicRoom[]
      : [],
    error: result.error,
  };
}

export function createRoom(payload: {
  name: string;
  visibility: "public" | "private";
  password?: string;
  maxPlayers: number;
  roundsTotal: number;
  roundSeconds: number;
  category: string;
  language: RoomLanguage;
  region: "asia" | "america" | "europe" | "global";
  quickMatch: boolean;
  gameMode: GameMode;
  learningLevel?: LearningLevel | null;
  allowTranslationAnswer?: boolean;
  hintMode?: HintMode;
}) {
  return supabase.rpc("sketchfy_create_room", {
    p_name: payload.name,
    p_visibility: payload.visibility,
    p_password: payload.password ?? null,
    p_max_players: payload.maxPlayers,
    p_rounds_total: payload.roundsTotal,
    p_round_seconds: payload.roundSeconds,
    p_category: payload.category,
    p_language: payload.language,
    p_region: payload.region,
    p_quick_match: payload.quickMatch,
    p_game_mode: payload.gameMode,
    p_learning_level: payload.learningLevel ?? null,
    p_allow_translation_answer: payload.allowTranslationAnswer ?? false,
    p_hint_mode: payload.hintMode ?? "progressive",
  }) as ApiResult<string>;
}

export function joinRoomByCode(code: string, password?: string, language?: RoomLanguage) {
  return supabase.rpc("sketchfy_join_room", {
    p_code: normalizeRoomCode(code),
    p_password: password || null,
    p_language: language ?? null,
  }) as ApiResult<string>;
}

/**
 * Resolves the signed-in player's current room after an ACTIVE_ROOM_EXISTS
 * response. This is deliberately a read-only recovery path: room creation,
 * membership and database rules remain owned by the existing RPCs.
 */
export async function getMyActiveRoom(): Promise<ApiResponse<RoomState | null>> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) return { data: null, error: authError };
  if (!authData.user) return { data: null, error: null };

  const membership = await supabase
    .from("sketchfy_room_members")
    .select("room_id,joined_at")
    .eq("user_id", authData.user.id)
    .is("left_at", null)
    .order("joined_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (membership.error) return { data: null, error: membership.error };
  if (!membership.data?.room_id) return { data: null, error: null };
  const room = await getRoom(membership.data.room_id);
  if (room.error || !room.data) return room;
  return room.data.status === "waiting" || room.data.status === "playing"
    ? room
    : { data: null, error: null };
}

export function getRoom(roomId: string) {
  return supabase
    .from("sketchfy_rooms")
    .select("id,code,name,host_id,status,visibility,max_players,rounds_total,round_seconds,category,current_round,current_drawer_id,current_round_id,current_game_session_id,started_at,finished_at,created_at,language,region,quick_match,game_mode,learning_level,allow_translation_answer,hint_mode")
    .eq("id", roomId)
    .single() as unknown as ApiResult<RoomState>;
}

export function getRoomMembers(roomId: string) {
  return supabase
    .from("sketchfy_room_members")
    .select("room_id,user_id,is_bot,bot_key,seat_order,score,is_ready,team_key,joined_at,last_seen_at,last_guess_at,left_at")
    .eq("room_id", roomId)
    .is("left_at", null)
    .order("seat_order") as unknown as ApiResult<RoomMember[]>;
}

export function getTeamResult(roomId: string) {
  return supabase.rpc("sketchfy_get_team_result", { p_room_id: roomId }) as ApiResult<Array<{
    team_key: "red" | "blue";
    total_score: number;
    member_count: number;
  }>>;
}

export function getProfiles(ids: string[]) {
  if (ids.length === 0) return Promise.resolve({ data: [], error: null });
  return supabase
    .from("sketchfy_profiles")
    .select("id,nickname,avatar_seed,country_code,preferred_language")
    .in("id", ids) as unknown as ApiResult<RoomProfile[]>;
}

export function leaveRoom(roomId: string) {
  return supabase.rpc("sketchfy_leave_room", { p_room_id: roomId }) as ApiResult<null>;
}

export function setReady(roomId: string, ready: boolean) {
  return supabase.rpc("sketchfy_set_ready", { p_room_id: roomId, p_ready: ready }) as ApiResult<null>;
}

export function addBot(roomId: string, botKey = "atlas") {
  return supabase.rpc("sketchfy_add_bot", { p_room_id: roomId, p_bot_key: botKey }) as ApiResult<string>;
}

export function removeBot(roomId: string, botUserId: string) {
  return supabase.rpc("sketchfy_remove_bot", { p_room_id: roomId, p_bot_user_id: botUserId }) as ApiResult<null>;
}

export function requestBotGuess(roomId: string, roundId: string) {
  return supabase.rpc("sketchfy_request_bot_guess", {
    p_room_id: roomId,
    p_round_id: roundId,
  }) as ApiResult<Array<{ did_guess: boolean; bot_user_id: string | null; score_delta: number; answer: string | null }>>;
}

export function startGame(roomId: string) {
  return supabase.rpc("sketchfy_start_game", { p_room_id: roomId }) as ApiResult<string>;
}

export function startNextRound(roomId: string) {
  return supabase.rpc("sketchfy_start_next_round", { p_room_id: roomId }) as ApiResult<string>;
}

export function getCurrentRound(roomId: string) {
  return supabase
    .from("sketchfy_rounds")
    .select("id,room_id,round_no,drawer_id,status,started_at,ends_at,ended_at")
    .eq("room_id", roomId)
    .order("round_no", { ascending: false })
    .limit(1)
    .maybeSingle() as unknown as ApiResult<RoundState | null>;
}

export function getCurrentWord(roomId: string, language: AppLanguage) {
  return supabase.rpc("sketchfy_get_current_word", {
    p_room_id: roomId,
    p_language: language,
  }) as ApiResult<CreateGuessResult[]>;
}

export function getDrawerWordContext(roomId: string, uiLocale: AppLanguage) {
  return supabase.rpc("sketchfy_get_drawer_word_context", {
    p_room_id: roomId,
    p_locale: uiLocale,
  }) as ApiResult<DrawerWordContext[]>;
}

export function submitGuess(roomId: string, roundId: string, guess: string, language: AppLanguage) {
  return supabase.rpc("sketchfy_submit_guess", {
    p_room_id: roomId,
    p_round_id: roundId,
    p_guess: guess,
    p_language: language,
    p_hint_stage: 0,
  }) as ApiResult<{ is_correct: boolean; score_delta: number; message: string }[]>;
}

export function finishRound(roomId: string) {
  return supabase.rpc("sketchfy_finish_round", { p_room_id: roomId }) as ApiResult<null>;
}

export function finishGame(roomId: string) {
  return supabase.rpc("sketchfy_finish_game", { p_room_id: roomId }) as ApiResult<string>;
}

export function reopenRoom(roomId: string) {
  return supabase.rpc("sketchfy_reopen_room", { p_room_id: roomId }) as ApiResult<string>;
}

export function updateRoomSettings(roomId: string, settings: { name: string; maxPlayers: number; roundsTotal: number; roundSeconds: number; category: string; gameMode?: GameMode }) {
  return supabase.rpc("sketchfy_update_room_settings", {
    p_room_id: roomId,
    p_name: settings.name,
    p_max_players: settings.maxPlayers,
    p_rounds_total: settings.roundsTotal,
    p_round_seconds: settings.roundSeconds,
    p_category: settings.category,
    p_game_mode: settings.gameMode ?? null,
  }) as ApiResult<null>;
}

export function getInitialQuizState(roomId: string) {
  return supabase.rpc("sketchfy_get_initial_quiz", { p_room_id: roomId }) as ApiResult<InitialQuizState[]>;
}

export function startInitialQuiz(roomId: string) {
  return supabase.rpc("sketchfy_start_initial_quiz", { p_room_id: roomId }) as ApiResult<string>;
}

export function submitInitialQuizAnswer(roomId: string, quizId: string, answer: string) {
  return supabase.rpc("sketchfy_submit_initial_quiz_answer", {
    p_room_id: roomId,
    p_quiz_id: quizId,
    p_answer: answer,
  }) as ApiResult<Array<{ accepted: boolean; rank: number | null; score_delta: number; message: string }>>;
}

export function sendMessage(roomId: string, content: string) {
  return supabase.rpc("sketchfy_send_message", { p_room_id: roomId, p_content: content }) as ApiResult<number>;
}

export function getMessages(roomId: string, gameSessionId: string | null) {
  const query = supabase
    .from("sketchfy_messages")
    .select("id,room_id,game_session_id,round_id,user_id,type,content,is_correct,score_delta,created_at")
    .eq("room_id", roomId);
  const scopedQuery = gameSessionId
    ? query.eq("game_session_id", gameSessionId)
    : query.is("game_session_id", null);
  return scopedQuery.order("created_at") as unknown as ApiResult<ChatMessage[]>;
}

export function getGameResult(roomId: string) {
  return supabase.rpc("sketchfy_get_game_result", { p_room_id: roomId }) as ApiResult<GameResultRow[]>;
}

/** Server returns data only after verifying the caller finished this room. */
export function getGameAlbum(roomId: string) {
  return supabase.rpc("sketchfy_get_game_album", { p_room_id: roomId }) as ApiResult<Array<Record<string, unknown>>>;
}

/** The drawer-only, server-validated final replay submission. */
export function submitRoundReplay(roomId: string, roundId: string, payload: Record<string, unknown>) {
  return supabase.rpc("sketchfy_submit_round_replay", { p_room_id: roomId, p_round_id: roundId, p_payload: payload }) as ApiResult<null>;
}

export type GameResultRow = {
  user_id: string;
  nickname: string;
  avatar_seed: string | null;
  score: number;
  rank: number;
  correct_guesses: number;
  successful_drawings: number;
  is_winner: boolean;
};

export function getLearningHint(roomId: string, roundId: string | null) {
  return supabase.rpc("sketchfy_get_learning_hint", { p_room_id: roomId, p_round_id: roundId }) as ApiResult<LearningHint[]>;
}

export function getLearningSummary(roomId: string, roundId?: string | null) {
  return supabase.rpc("sketchfy_get_round_learning_summary", {
    p_room_id: roomId,
    p_round_id: roundId ?? null,
  }) as ApiResult<LearningRoundSummary[]>;
}

export function saveVocabulary(roomId: string, roundId: string, wordId: number) {
  return supabase.rpc("sketchfy_save_vocabulary", { p_room_id: roomId, p_round_id: roundId, p_word_id: wordId }) as ApiResult<string>;
}

export function markWordDifficulty(roomId: string, roundId: string, wordId: number, mark: "easy" | "hard") {
  return supabase.rpc("sketchfy_mark_word_difficulty", {
    p_room_id: roomId,
    p_round_id: roundId,
    p_word_id: wordId,
    p_mark: mark,
  }) as ApiResult<string>;
}

export function getLearningProgress() {
  return supabase.rpc("sketchfy_get_my_learning_progress") as ApiResult<{
    learned_count: number;
    mastered_count: number;
    review_due_count: number;
    recent_accuracy: number;
    current_streak: number;
    total_sessions: number;
  }[]>;
}

export function getPracticeWord(uiLocale: AppLanguage, level?: string | null) {
  return supabase.rpc("sketchfy_get_practice_word", {
    p_ui_locale: uiLocale,
    p_level: level ?? null,
  }) as unknown as ApiResult<PracticeWord[]>;
}

export function getLearningSessionWords(supportLocale: AppLanguage, limit = 5) {
  return supabase.rpc("sketchfy_get_learning_session_words", {
    p_support_locale: supportLocale,
    p_limit: limit,
  }) as unknown as ApiResult<LearningSessionWord[]>;
}

export function startLearningSession(supportLocale: AppLanguage) {
  return supabase.rpc("sketchfy_start_learning_session", {
    p_support_locale: supportLocale,
  }) as unknown as ApiResult<LearningSessionStartWord[]>;
}

export function getLearningReviewQueue(supportLocale: AppLanguage, limit = 10) {
  return supabase.rpc("sketchfy_get_learning_review_queue", {
    p_support_locale: supportLocale,
    p_limit: limit,
  }) as unknown as ApiResult<LearningReviewWord[]>;
}

export function getAtlasProgress() {
  return supabase.rpc("sketchfy_get_atlas_progress") as unknown as ApiResult<AtlasMissionProgress[]>;
}

export function startAtlasMission(missionId: string) {
  return supabase.rpc("sketchfy_start_atlas_mission", { p_mission_id: missionId }) as unknown as ApiResult<AtlasMissionProgress[]>;
}

export function completeAtlasMission(missionId: string) {
  return supabase.rpc("sketchfy_complete_atlas_mission", { p_mission_id: missionId, p_metadata: {} }) as unknown as ApiResult<AtlasMissionProgress[]>;
}

export function recordProductEvent(eventName: string, metadata: Record<string, string | number | boolean> = {}) {
  return supabase.rpc("sketchfy_record_product_event", { p_event_name: eventName, p_metadata: metadata }) as unknown as ApiResult<null>;
}

export function getDailyGoalProgress(timezone: string | null | undefined) {
  return supabase.rpc("sketchfy_get_daily_goal_progress", { p_timezone: timezone || "Asia/Seoul" }) as unknown as ApiResult<DailyGoalProgress[]>;
}

export type AtlasPackWord = {
  id: number;
  word_ko: string;
  translation: string | null;
  reading: string | null;
  romanization: string | null;
};

export function getAtlasPackWords(packId: string, supportLocale: AppLanguage) {
  return supabase.rpc("sketchfy_get_atlas_pack_words", {
    p_pack_id: packId,
    p_support_locale: supportLocale,
  }) as unknown as ApiResult<AtlasPackWord[]>;
}

export function completeLearningSession(sessionId: string, supportLocale: AppLanguage, attempts: LearningAttempt[]) {
  return supabase.rpc("sketchfy_complete_learning_session", {
    p_session_id: sessionId,
    p_support_locale: supportLocale,
    p_attempts: attempts,
  }) as unknown as ApiResult<LearningSessionCompletion[]>;
}

export function getLocalizedLearningHint(roomId: string, roundId: string, uiLocale: AppLanguage) {
  return supabase.rpc("sketchfy_get_localized_learning_hint", {
    p_room_id: roomId,
    p_round_id: roundId,
    p_locale: uiLocale,
  }) as unknown as ApiResult<LocalizedLearningHint[]>;
}

export function getLocalizedRoundSummary(roomId: string, roundId: string, uiLocale: AppLanguage) {
  return supabase.rpc("sketchfy_get_localized_round_summary", {
    p_room_id: roomId,
    p_round_id: roundId,
    p_locale: uiLocale,
  }) as unknown as ApiResult<LocalizedRoundSummary[]>;
}

export function normalizeRoomCode(code: string) {
  return code.trim().toUpperCase();
}
