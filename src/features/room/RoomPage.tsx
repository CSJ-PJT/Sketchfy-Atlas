import { Bolt, Bot, Check, Clipboard, Crown, DoorOpen, Globe2, Send, Settings2, ShieldCheck, Timer, UserRoundPlus, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Avatar } from "../../components/game/Avatar";
import { useAuth } from "../../hooks/authContext";
import { useI18n } from "../../lib/i18n";
import { createLobbyPresenceChannel, createRoomRealtimeChannel, type CanvasEvent, type LobbyPerson } from "../../lib/realtime";
import {
  addBot,
  finishGame,
  finishRound,
  getCurrentRound,
  getCurrentWord,
  getInitialQuizState,
  getDrawerWordContext,
  getMessages,
  getLocalizedLearningHint,
  getProfiles,
  getRoom,
  getRoomMembers,
  leaveRoom,
  removeBot,
  requestBotGuess,
  sendMessage,
  setReady,
  startGame,
  startInitialQuiz,
  startNextRound,
  submitRoundReplay,
  submitGuess,
  submitInitialQuizAnswer,
  updateRoomSettings,
} from "../../lib/supabase/api";
import { supabase } from "../../lib/supabase/client";
import type { ChatMessage, CreateGuessResult, DrawerWordContext, GameMode, InitialQuizState, LocalizedLearningHint as LocalizedHint, PointerEventData, RoomMember, RoomProfile, RoomState, RoundState } from "../../types/domain";
import { SketchCanvas, type SketchCanvasHandle } from "../canvas/SketchCanvas";
import { getBotCorrectReaction, getBotGuessScheduleKey } from "../../utils/botRound";
import { canHostStartGame } from "../../utils/game";
import type { AppLanguage } from "../../utils/language";
import { LocalizedLearningHint } from "../../components/LocalizedLearningHint";
import { LanguageSelector } from "../../components/LanguageSelector";
import { useGameMusic } from "../../components/GameMusicProvider";
import { ChatPanel } from "../../components/chat/ChatPanel";
import { InitialQuizPanel } from "../../components/game/InitialQuizPanel";
import { RoomSettingsDialog } from "../../components/room/RoomSettingsDialog";
import { replayPayloadFromHistory } from "../album/replayProtocol";
import { ReplayOutbox } from "../album/replayOutbox";
import { isCurrentGameSessionMessage, isEphemeralPlayerMessage } from "./gameSessionChat";

function roomError(message: string, t: (key: string) => string) {
  const value = message.toUpperCase();
  if (value.includes("NOT_HOST")) return t("hostOnly");
  if (value.includes("MIN_PLAYERS") || value.includes("NEED_2_PLAYERS")) {
    return t("minimumTwoPlayers");
  }
  if (value.includes("PLAYERS_NOT_READY")) return t("playersNotReady");
  if (value.includes("DRAWER_CANNOT_GUESS")) return t("drawerCannotGuess");
  if (value.includes("ROUND_ENDED") || value.includes("ROUND_NOT_ACTIVE") || value.includes("GAME_NOT_PLAYING")) return t("roundEnded");
  if (value.includes("NOT_MEMBER")) return t("notRoomMember");
  if (value.includes("EMPTY")) return t("emptyGuess");
  if (value.includes("INITIAL_QUIZ_INVALID_ANSWER")) return t("initialQuizInvalidAnswer");
  if (value.includes("INITIAL_QUIZ_WORD_USED")) return t("initialQuizWordUsed");
  if (value.includes("INITIAL_QUIZ_ALREADY_ANSWERED")) return t("initialQuizAlreadyAnswered");
  if (value.includes("INITIAL_QUIZ_ENDED")) return t("initialQuizEnded");
  if (value.includes("INITIAL_QUIZ_CONTENT_UNAVAILABLE")) return t("initialQuizContentUnavailable");
  return t("roomActionFailed");
}

const ANSWER_REVEAL_PREFIX = "ANSWER_REVEAL:";
const TIMEOUT_REVEAL_MS = 4_000;

function getRevealedAnswer(message: ChatMessage | undefined) {
  if (!message || message.type !== "system" || !message.content.startsWith(ANSWER_REVEAL_PREFIX)) return null;
  const answer = message.content.slice(ANSWER_REVEAL_PREFIX.length).trim();
  return answer || null;
}

function displayMessage(message: ChatMessage, t: (key: string) => string) {
  const { content } = message;
  const answer = getRevealedAnswer(message);
  if (answer) return `${t("roundAnswer")}: ${answer}`;
  if (content === "PLAYER_JOINED") return t("joinRoom");
  if (content === "PLAYER_LEFT") return t("leave");
  if (content === "GAME_STARTED") return t("gameStart");
  if (content === "ROUND_STARTED") return t("nextRound");
  if (content === "CORRECT") return t("correct");
  if (content === "BOT_JOINED") return t("botJoined");
  if (content === "BOT_LEFT") return t("botLeft");
  if (content === "BOT_CORRECT") return t("botCorrect");
  if (content === "ROOM_REOPENED") return t("roomReopened");
  if (content === "ROOM_SETTINGS_UPDATED") return t("roomSettingsUpdated");
  if (content === "INITIAL_QUIZ_STARTED") return t("initialQuizStarted");
  if (content === "INITIAL_QUIZ_FINISHED") return t("initialQuizFinished");
  return content;
}

export function RoomPage() {
  const { roomId = "" } = useParams();
  const { user, profile } = useAuth();
  const { t, language } = useI18n();
  const { setGameplayActive } = useGameMusic();
  const navigate = useNavigate();
  const [room, setRoom] = useState<RoomState | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [profiles, setProfiles] = useState<Record<string, RoomProfile>>({});
  const [round, setRound] = useState<RoundState | null>(null);
  const [word, setWord] = useState<CreateGuessResult | null>(null);
  const [drawerWord, setDrawerWord] = useState<DrawerWordContext | null>(null);
  const [localizedHint, setLocalizedHint] = useState<LocalizedHint | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [initialQuiz, setInitialQuiz] = useState<InitialQuizState | null>(null);
  const [initialQuizLoadFailed, setInitialQuizLoadFailed] = useState(false);
  const [correctScore, setCorrectScore] = useState<{ roundId: string; userId: string; scoreDelta: number } | null>(null);
  const [answerFeedback, setAnswerFeedback] = useState<{ id: number; roundId: string; kind: "correct" | "wrong"; text: string } | null>(null);
  const [playerChatBubbles, setPlayerChatBubbles] = useState<Record<string, string>>({});
  const [correctReaction, setCorrectReaction] = useState<{ roundId: string; userId: string; answer: string; scoreDelta: number } | null>(null);
  const [correctDwellCompleteRoundId, setCorrectDwellCompleteRoundId] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [timeoutRevealCompleteRoundId, setTimeoutRevealCompleteRoundId] = useState<string | null>(null);
  const [lobbyPeople, setLobbyPeople] = useState<LobbyPerson[]>([]);
  const [timerRoundId, setTimerRoundId] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState(0);
  const [channelStatus, setChannelStatus] = useState("CLOSED");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const canvasRef = useRef<SketchCanvasHandle>(null);
  const canvasBroadcastTailRef = useRef<Promise<void>>(Promise.resolve());
  const canvasReceivedLiveEventRef = useRef(false);
  const sendCanvasEvent = useCallback((payload: CanvasEvent) => {
    const send = () => realtimeRef.current?.send(payload).then(() => undefined) ?? Promise.resolve();
    const next = canvasBroadcastTailRef.current.then(send, send);
    canvasBroadcastTailRef.current = next.catch(() => undefined);
    return next;
  }, []);
  const realtimeRef = useRef<ReturnType<typeof createRoomRealtimeChannel> | null>(null);
  const lobbyRealtimeRef = useRef<ReturnType<typeof createLobbyPresenceChannel> | null>(null);
  const roundIdRef = useRef<string | null>(null);
  const canvasRoundIdRef = useRef<string | null>(null);
  const drawerIdRef = useRef<string | null>(null);
  const advancedRoundRef = useRef<string | null>(null);
  const loadVersionRef = useRef(0);
  const wordRequestVersionRef = useRef(0);
  const resultNavigationRef = useRef(false);
  const botGuessRoundRef = useRef<string | null>(null);
  const gameSessionIdRef = useRef<string | null>(null);
  const bubbleTimersRef = useRef<Map<string, number>>(new Map());
  const answerFeedbackTimerRef = useRef<number | null>(null);
  const answerFeedbackSequenceRef = useRef(0);
  const correctReactionRoundRef = useRef<string | null>(null);

  const clearPlayerBubbles = useCallback(() => {
    for (const timer of bubbleTimersRef.current.values()) window.clearTimeout(timer);
    bubbleTimersRef.current.clear();
    setPlayerChatBubbles({});
  }, []);

  const showPlayerBubble = useCallback((userId: string, content: string) => {
    const previousTimer = bubbleTimersRef.current.get(userId);
    if (previousTimer !== undefined) window.clearTimeout(previousTimer);
    setPlayerChatBubbles((current) => ({ ...current, [userId]: content }));
    const timer = window.setTimeout(() => {
      bubbleTimersRef.current.delete(userId);
      setPlayerChatBubbles((current) => {
        const remaining = { ...current };
        delete remaining[userId];
        return remaining;
      });
    }, 1800);
    bubbleTimersRef.current.set(userId, timer);
  }, []);

  const showAnswerFeedback = useCallback((feedback: { roundId: string; kind: "correct" | "wrong"; text: string }) => {
    if (answerFeedbackTimerRef.current !== null) window.clearTimeout(answerFeedbackTimerRef.current);
    answerFeedbackSequenceRef.current += 1;
    const nextFeedback = { ...feedback, id: answerFeedbackSequenceRef.current };
    setAnswerFeedback(nextFeedback);
    answerFeedbackTimerRef.current = window.setTimeout(() => {
      answerFeedbackTimerRef.current = null;
      setAnswerFeedback((current) => current?.id === nextFeedback.id ? null : current);
    }, feedback.kind === "wrong" ? 2400 : 1900);
  }, []);

  const showCorrectReaction = useCallback((result: { roundId: string; userId: string; answer: string; scoreDelta: number }) => {
    if (correctReactionRoundRef.current === result.roundId) return;
    correctReactionRoundRef.current = result.roundId;
    setCorrectDwellCompleteRoundId(null);
    setCorrectReaction(result);
    window.setTimeout(() => {
      setCorrectReaction((current) => current?.roundId === result.roundId ? null : current);
      setCorrectDwellCompleteRoundId(result.roundId);
    }, 1900);
  }, []);

  const navigateToResultOnce = useCallback((finishedRoomId: string, reason: string) => {
    if (resultNavigationRef.current) return;
    resultNavigationRef.current = true;
    if (!import.meta.env.PROD || globalThis.location.hostname === "127.0.0.1") {
      const globalWithResultTestState = globalThis as typeof globalThis & { __SKETCHFY_RESULT_TEST__?: Record<string, unknown> };
      const state = globalWithResultTestState.__SKETCHFY_RESULT_TEST__ ?? { events: [] as string[] };
      const events = Array.isArray(state.events) ? state.events as string[] : [];
      state.events = [...events, `navigate:${reason}`].slice(-30);
      state.navigationReason = reason;
      state.navigationRoomId = finishedRoomId;
      state.navigationAt = Date.now();
      globalWithResultTestState.__SKETCHFY_RESULT_TEST__ = state;
    }
    navigate(`/result/${finishedRoomId}`, { replace: true });
  }, [navigate]);

  useEffect(() => {
    resultNavigationRef.current = false;
  }, [roomId]);

  useEffect(() => {
    setGameplayActive(room?.status === "playing");
    return () => setGameplayActive(false);
  }, [room?.status, setGameplayActive]);

  const load = useCallback(async () => {
    if (!roomId) return;
    const loadVersion = ++loadVersionRef.current;
    const [roomResult, memberResult, roundResult, initialQuizResult] = await Promise.all([
      getRoom(roomId),
      getRoomMembers(roomId),
      getCurrentRound(roomId),
      getInitialQuizState(roomId),
    ]);
    if (loadVersion !== loadVersionRef.current) return;
    if (roomResult.error || !roomResult.data || memberResult.error) {
      setError(t("notRoomMember"));
      setLoading(false);
      return;
    }
    const nextMembers = memberResult.data;
    if (!nextMembers.some((member) => member.user_id === user?.id)) {
      setError(t("notRoomMember"));
      setLoading(false);
      return;
    }
    // Expiring an initials-only match moves the room back to waiting inside
    // sketchfy_get_initial_quiz. Refresh the room once so a client without a
    // realtime tick never remains on the finished match screen.
    let nextRoom = roomResult.data;
    if (nextRoom.game_mode === "initial_quiz" && nextRoom.status === "playing" && initialQuizResult.data?.[0]?.status === "finished") {
      const refreshedRoom = await getRoom(roomId);
      if (!refreshedRoom.error && refreshedRoom.data) nextRoom = refreshedRoom.data;
    }
    const messageResult = await getMessages(roomId, nextRoom.current_game_session_id);
    setRoom(nextRoom);
    setMembers(nextMembers);
    setOnlineCount(nextMembers.length);
    setRound(roundResult.data ?? null);
    setMessages(messageResult.data ?? []);
    const initialQuizFailed = Boolean(initialQuizResult.error);
    setInitialQuizLoadFailed(nextRoom.game_mode === "initial_quiz" && nextRoom.status === "playing" && initialQuizFailed);
    setInitialQuiz(initialQuizFailed ? null : initialQuizResult.data?.[0] ?? null);
    const profileResult = await getProfiles(nextMembers.map((member) => member.user_id));
    if (loadVersion !== loadVersionRef.current) return;
    if (!profileResult.error) {
      setProfiles(Object.fromEntries(profileResult.data.map((item) => [item.id, item])));
    }
    setLoading(false);
  }, [roomId, t, user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    gameSessionIdRef.current = room?.current_game_session_id ?? null;
    clearPlayerBubbles();
    correctReactionRoundRef.current = null;
    setCorrectReaction(null);
    setCorrectDwellCompleteRoundId(null);
    if (answerFeedbackTimerRef.current !== null) window.clearTimeout(answerFeedbackTimerRef.current);
    answerFeedbackTimerRef.current = null;
    setAnswerFeedback(null);
  }, [clearPlayerBubbles, room?.current_game_session_id, round?.id]);

  useEffect(() => () => {
    clearPlayerBubbles();
    if (answerFeedbackTimerRef.current !== null) window.clearTimeout(answerFeedbackTimerRef.current);
  }, [clearPlayerBubbles]);

  useEffect(() => {
    if (!initialQuiz || initialQuiz.status !== "active") return;
    const delay = Math.max(0, new Date(initialQuiz.ends_at).getTime() - Date.now()) + 150;
    const timer = window.setTimeout(() => void load(), delay);
    return () => window.clearTimeout(timer);
  }, [initialQuiz?.ends_at, initialQuiz?.status, load]);

  useEffect(() => {
    if (!roomId || !user) return;
    const dataChannelId = globalThis.crypto.randomUUID();
    const dbChannel = supabase
      .channel(`sketchfy:data:${roomId}:${user.id}:${dataChannelId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "sketchfy_rooms", filter: `id=eq.${roomId}` }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "sketchfy_room_members", filter: `room_id=eq.${roomId}` }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "sketchfy_rounds", filter: `room_id=eq.${roomId}` }, () => void load())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "sketchfy_messages", filter: `room_id=eq.${roomId}` }, (payload) => {
        const message = payload.new as Partial<ChatMessage>;
        if (!isCurrentGameSessionMessage({ game_session_id: message.game_session_id ?? null }, gameSessionIdRef.current)) return;
        if (message.user_id && isEphemeralPlayerMessage({ user_id: message.user_id, type: message.type as ChatMessage["type"] })) {
          showPlayerBubble(message.user_id, String(message.content ?? ""));
        }
        if (message.type === "correct" && message.user_id && message.round_id) {
          showCorrectReaction({ roundId: message.round_id, userId: message.user_id, answer: String(message.content ?? ""), scoreDelta: Number(message.score_delta ?? 0) });
        }
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "sketchfy_initial_quiz_rounds", filter: `room_id=eq.${roomId}` }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "sketchfy_initial_quiz_answers" }, () => void load())
      .subscribe();
    return () => {
      void supabase.removeChannel(dbChannel);
    };
  }, [load, roomId, showCorrectReaction, showPlayerBubble, user]);

  useEffect(() => {
    if (!room || room.status !== "waiting" || !profile || !user || room.host_id !== user.id) {
      setLobbyPeople([]);
      return;
    }
    const lobbyRealtime = createLobbyPresenceChannel({
      userId: user.id,
      nickname: profile.nickname,
      avatarSeed: profile.avatar_seed ?? null,
      language: (profile.preferred_language ?? "ko") as AppLanguage,
    }, {
      onPeople: setLobbyPeople,
    });
    lobbyRealtime.connect();
    lobbyRealtimeRef.current = lobbyRealtime;
    return () => {
      lobbyRealtimeRef.current = null;
      void lobbyRealtime.close();
    };
  }, [profile?.avatar_seed, profile?.nickname, profile?.preferred_language, room?.host_id, room?.status, user?.id]);

  useEffect(() => {
    if (!roomId || !user) return;
    const realtime = createRoomRealtimeChannel(roomId, {
      onPresence: setOnlineCount,
      onSubscribed() {
        void realtime.send({ event: "state_changed", userId: user.id });
      },
      onStatus: setChannelStatus,
      onCanvasEvent(payload: CanvasEvent) {
        if (!import.meta.env.PROD || globalThis.location.hostname === "127.0.0.1") {
          const state = (globalThis as typeof globalThis & { __SKETCHFY_CANVAS_TEST__?: Record<string, unknown> }).__SKETCHFY_CANVAS_TEST__ ?? {};
          const events = Array.isArray(state.canvasEvents) ? state.canvasEvents as string[] : [];
          events.push(payload.event);
          state.canvasEvents = events.slice(-20);
          (globalThis as typeof globalThis & { __SKETCHFY_CANVAS_TEST__?: Record<string, unknown> }).__SKETCHFY_CANVAS_TEST__ = state;
        }
        if (payload.userId === user.id) return;
        if (payload.event === "state_changed") {
          void load();
          return;
        }
        if (payload.event === "correct_result") {
          showCorrectReaction({ roundId: payload.roundId, userId: payload.userId, answer: payload.answer, scoreDelta: payload.scoreDelta });
          return;
        }
        if (payload.event === "stroke_points") { canvasReceivedLiveEventRef.current = true; canvasRef.current?.drawPoints(payload.points); }
        if (payload.event === "stroke_end") { canvasReceivedLiveEventRef.current = true; canvasRef.current?.commitStroke(payload.points); }
        if (payload.event === "undo") { canvasReceivedLiveEventRef.current = true; canvasRef.current?.undoStroke(); }
        if (payload.event === "clear") { canvasReceivedLiveEventRef.current = true; canvasRef.current?.clearCanvas(); }
        if (payload.event === "sync_request" && drawerIdRef.current === user.id) {
          void realtime.send({ event: "sync_snapshot", userId: user.id, targetId: payload.userId, history: canvasRef.current?.getHistory() ?? [], roundId: roundIdRef.current });
        }
        if (payload.event === "sync_snapshot" && payload.targetId === user.id && payload.roundId === roundIdRef.current && !canvasReceivedLiveEventRef.current) {
          canvasRef.current?.setHistory(payload.history);
        }
      },
    });
    realtime.connect();
    realtimeRef.current = realtime;
    return () => {
      realtimeRef.current = null;
      void realtime.close();
    };
  }, [load, roomId, showCorrectReaction, user]);

  useEffect(() => {
    if (import.meta.env.PROD && globalThis.location.hostname !== "127.0.0.1") return;
    const testState = (globalThis as typeof globalThis & { __SKETCHFY_CANVAS_TEST__?: Record<string, unknown> }).__SKETCHFY_CANVAS_TEST__ ?? {};
    testState.channelStatus = channelStatus;
    testState.roomId = room?.id ?? null;
    testState.roundId = round?.id ?? null;
    testState.canvasReady = Boolean(canvasRef.current);
    testState.canvasInitializedRoundId = canvasRoundIdRef.current;
    (globalThis as typeof globalThis & { __SKETCHFY_CANVAS_TEST__?: Record<string, unknown> }).__SKETCHFY_CANVAS_TEST__ = testState;
    return () => { delete (globalThis as typeof globalThis & { __SKETCHFY_CANVAS_TEST__?: Record<string, unknown> }).__SKETCHFY_CANVAS_TEST__; };
  }, [channelStatus, room?.id, round?.id]);

  useEffect(() => {
    drawerIdRef.current = room?.current_drawer_id ?? null;
  }, [room?.current_drawer_id]);

  useEffect(() => {
    if (!round || !room) {
      canvasRoundIdRef.current = null;
      return;
    }
    roundIdRef.current = round.id;
    if (canvasRoundIdRef.current !== round.id) {
      canvasRoundIdRef.current = round.id;
      canvasReceivedLiveEventRef.current = false;
      if (!import.meta.env.PROD || globalThis.location.hostname === "127.0.0.1") {
        const globalWithCanvasTestState = globalThis as typeof globalThis & { __SKETCHFY_CANVAS_TEST__?: Record<string, unknown> };
        const state = globalWithCanvasTestState.__SKETCHFY_CANVAS_TEST__ ?? {};
        state.canvasInitializedRoundId = round.id;
        globalWithCanvasTestState.__SKETCHFY_CANVAS_TEST__ = state;
      }
      canvasRef.current?.clearCanvas();
      if (room.current_drawer_id !== user?.id) {
        window.setTimeout(() => {
          if (user) void realtimeRef.current?.send({ event: "sync_request", userId: user.id });
        }, 350);
      }
    }
  }, [round?.id, room?.id, room?.current_drawer_id, user?.id]);

  // Capture locally when a round ends. No database write happens until the
  // entire game is finished, so current-game answers remain unavailable.
  useEffect(() => {
    if (!room || !round || !user || round.status !== "finished" || round.drawer_id !== user.id) return;
    const history = canvasRef.current?.getHistory() ?? [];
    if (!history.length) return;
    const startedAt = Date.parse(round.started_at);
    void ReplayOutbox.enqueue({ roomId: room.id, roundId: round.id, payload: replayPayloadFromHistory(history, 1024, 768, Number.isFinite(startedAt) ? Math.max(0, Date.now() - startedAt) : 0) });
  }, [room?.id, round?.id, round?.status, round?.drawer_id, round?.started_at, user?.id]);

  // Separate post-game persistence. It never changes Classic score, answers,
  // broadcast events, canvas coordinates, or round transitions.
  useEffect(() => {
    if (!room || room.status !== "finished") return;
    void ReplayOutbox.flushForFinishedRoom(room.id, async (roundId, payload) => !(await submitRoundReplay(room.id, roundId, payload as unknown as Record<string, unknown>)).error);
  }, [room?.id, room?.status]);

  useEffect(() => {
    const requestVersion = ++wordRequestVersionRef.current;
    if (!round || !room) {
      setWord(null);
      setDrawerWord(null);
      return;
    }
    setWord(null);
    setDrawerWord(null);
    void getCurrentWord(room.id, language).then((result) => {
      if (requestVersion !== wordRequestVersionRef.current || result.error) return;
      setWord(result.data?.[0] ?? null);
    });
    // The server authoritatively returns a drawer context only to the current
    // drawer. Do not wait for a possibly-late room realtime update before
    // asking for it; otherwise the newly selected Drawer can see neither the
    // prompt nor the drawing controls on mobile.
    void getDrawerWordContext(room.id, language).then((result) => {
      if (requestVersion !== wordRequestVersionRef.current || result.error) return;
      setDrawerWord(result.data?.[0] ?? null);
    });
  }, [language, round?.id, room?.id, user?.id]);

  useEffect(() => {
    if (!round || round.status !== "drawing") {
      setSecondsLeft(0);
      setTimerRoundId(null);
      return;
    }
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((new Date(round.ends_at).getTime() - Date.now()) / 1000)));
    tick();
    setTimerRoundId(round.id);
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [round]);

  const isHost = room?.host_id === user?.id;
  // drawerWord is returned only after the server validates the current Drawer.
  // It bridges the short interval before room-status realtime reaches a mobile
  // client, without revealing the prompt to Guessers.
  const isDrawer = room?.current_drawer_id === user?.id || Boolean(drawerWord?.word_ko);
  const drawerPrompt = drawerWord?.localized_word
    ?? drawerWord?.word_ko
    ?? word?.word
    ?? word?.word_ko
    ?? word?.word_en
    ?? "…";
  const drawerKoreanSource = drawerWord?.ui_locale && drawerWord.ui_locale !== "ko"
    && drawerWord.word_ko !== drawerPrompt
    ? drawerWord.word_ko
    : null;
  const self = members.find((member) => member.user_id === user?.id);
  const canStart = room && user ? canHostStartGame(room.host_id, user.id, members, room.game_mode) : false;
  const revealedAnswer = useMemo(
    () => messages
      .filter((message) => message.round_id === round?.id)
      .reverse()
      .map(getRevealedAnswer)
      .find((answer): answer is string => Boolean(answer)),
    [messages, round?.id],
  );
  const timedOutRound = Boolean(
    round?.status === "finished"
    && round.ended_at
    && new Date(round.ended_at).getTime() >= new Date(round.ends_at).getTime(),
  );
  const botGuessScheduleKey = getBotGuessScheduleKey({
    hasBot: members.some((member) => member.is_bot),
    isHost,
    roomId: room?.id,
    roomStatus: room?.status,
    roundId: round?.id,
    roundStatus: round?.status,
    userId: user?.id,
  });

  useEffect(() => {
    if (!round || !timedOutRound || !round.ended_at) {
      setTimeoutRevealCompleteRoundId(null);
      return;
    }
    setTimeoutRevealCompleteRoundId(null);
    const remaining = Math.max(0, new Date(round.ended_at).getTime() + TIMEOUT_REVEAL_MS - Date.now());
    const timer = window.setTimeout(() => setTimeoutRevealCompleteRoundId(round.id), remaining);
    return () => window.clearTimeout(timer);
  }, [round?.ended_at, round?.id, timedOutRound]);

  useEffect(() => {
    if (!botGuessScheduleKey) return;
    const [roomId, roundId, userId] = JSON.parse(botGuessScheduleKey) as [string, string, string];
    if (botGuessRoundRef.current === roundId) return;
    botGuessRoundRef.current = roundId;
    const timer = window.setTimeout(() => {
      void requestBotGuess(roomId, roundId).then((result) => {
        const response = result.data?.[0];
        if (!result.error && response?.did_guess) {
          const reaction = getBotCorrectReaction(roundId, response);
          if (reaction) showCorrectReaction(reaction);
          void load();
          void realtimeRef.current?.send({ event: "state_changed", userId });
        }
      });
    }, 5_700);
    return () => window.clearTimeout(timer);
  }, [botGuessScheduleKey, load, showCorrectReaction]);
  const isKoreanMode = room?.game_mode === "korean_learning" || room?.game_mode === "korean_challenge";
  const hintStageBucket = room && round
    ? Math.min(3, Math.max(0, Math.floor((room.round_seconds - secondsLeft) / Math.max(room.round_seconds / 4, 1))))
    : 0;

  useEffect(() => {
    if (!room || !round || !isKoreanMode || isDrawer || round.status !== "drawing") {
      setLocalizedHint(null);
      return;
    }
    void getLocalizedLearningHint(room.id, round.id, language).then((result) => {
      if (!result.error) setLocalizedHint(result.data[0] ?? null);
    });
  }, [hintStageBucket, isDrawer, isKoreanMode, language, room?.id, round?.id, round?.status]);

  const advanceRound = useCallback(async () => {
    if (!room || !round || !isHost || round.status !== "finished" || advancedRoundRef.current === round.id) return;
    // A finished round always keeps the result visible briefly on every client.
    if (timedOutRound && timeoutRevealCompleteRoundId !== round.id) return;
    // A persisted correct message can be loaded after a host reconnect.  It
    // must not recreate a dwell gate whose overlay was never mounted in this
    // client; only an actively displayed reaction delays this transition.
    if (correctReaction?.roundId === round.id && correctDwellCompleteRoundId !== round.id) return;
    advancedRoundRef.current = round.id;
    // Realtime can deliver the finished round before the accompanying room
    // update. Re-read the authoritative state before issuing a transition so
    // a stale host render never submits a duplicate start-next RPC.
    const [latestRoomResult, latestRoundResult] = await Promise.all([getRoom(room.id), getCurrentRound(room.id)]);
    const latestRoom = latestRoomResult.data;
    const latestRound = latestRoundResult.data;
    if (
      latestRoomResult.error || latestRoundResult.error || !latestRoom || !latestRound ||
      latestRoom.status !== "playing" || latestRound.id !== round.id || latestRound.status !== "finished"
    ) {
      return;
    }
    const isLastRound = latestRoom.current_round >= latestRoom.rounds_total;
    const result = isLastRound ? await finishGame(room.id) : await startNextRound(room.id);
    if (result.error) {
      advancedRoundRef.current = null;
      setError(roomError(result.error.message ?? "", t));
      return;
    }
    if (isLastRound) navigateToResultOnce(room.id, "finish-game-success");
  }, [room, round, isHost, navigateToResultOnce, t, timedOutRound, timeoutRevealCompleteRoundId, correctReaction, correctDwellCompleteRoundId]);

  useEffect(() => {
    void advanceRound();
  }, [advanceRound]);

  useEffect(() => {
    if (!room || !round || !isHost || round.status !== "drawing" || timerRoundId !== round.id || secondsLeft > 0) return;
    if (advancedRoundRef.current === `finish:${round.id}`) return;
    advancedRoundRef.current = `finish:${round.id}`;
    void finishRound(room.id).then((result) => {
      if (result.error) {
        advancedRoundRef.current = null;
        setError(roomError(result.error.message ?? "", t));
      }
    });
  }, [room, round, isHost, secondsLeft, timerRoundId, t]);

  useEffect(() => {
    if (room?.status === "finished") navigateToResultOnce(room.id, "room-finished-observed");
  }, [room?.id, room?.status, navigateToResultOnce]);

  useEffect(() => {
    if (!room || room.status !== "playing" || round?.status !== "finished") return;
    let cancelled = false;
    let attempts = 0;
    let retryTimer: number | undefined;
    const verifyFinished = async () => {
      const roomResult = await getRoom(room.id);
      if (cancelled) return;
      if (!roomResult.error && roomResult.data?.status === "finished") {
        navigateToResultOnce(room.id, "finished-refetch");
        return;
      }
      attempts += 1;
      if (attempts < 8) retryTimer = window.setTimeout(() => void verifyFinished(), 250);
    };
    void verifyFinished();
    return () => {
      cancelled = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    };
  }, [navigateToResultOnce, room?.id, room?.status, round?.status]);

  const act = async (action: () => PromiseLike<{ error: { message?: string } | null }>) => {
    setBusy(true);
    setError("");
    const result = await action();
    setBusy(false);
    if (result.error) {
      setError(roomError(result.error.message ?? "", t));
    } else if (user) {
      await load();
      await realtimeRef.current?.send({ event: "state_changed", userId: user.id });
    }
  };

  const onLeave = async () => {
    setBusy(true);
    setError("");
    const result = await leaveRoom(roomId);
    setBusy(false);
    if (result.error) {
      setError(roomError(result.error.message ?? "", t));
      return;
    }
    setLeaveConfirmOpen(false);
    if (user) await realtimeRef.current?.send({ event: "state_changed", userId: user.id });
    navigate("/lobby", { replace: true });
  };

  const saveRoomSettings = async (settings: { name: string; maxPlayers: number; roundsTotal: number; roundSeconds: number; category: string; gameMode: GameMode }) => {
    if (!room) return;
    setBusy(true);
    setError("");
    const result = await updateRoomSettings(room.id, settings);
    setBusy(false);
    if (result.error) {
      setError(roomError(result.error.message ?? "", t));
      return;
    }
    setSettingsOpen(false);
    await load();
    if (user) await realtimeRef.current?.send({ event: "state_changed", userId: user.id });
  };

  const submitInitialQuiz = async (answer: string) => {
    if (!room || !initialQuiz) return;
    setBusy(true);
    setError("");
    const result = await submitInitialQuizAnswer(room.id, initialQuiz.id, answer);
    setBusy(false);
    const response = result.data?.[0];
    if (result.error) {
      setError(roomError(result.error.message ?? "", t));
      return;
    }
    if (!response?.accepted) {
      setError(roomError(response?.message ?? "", t));
      return;
    }
    await load();
    if (user) await realtimeRef.current?.send({ event: "state_changed", userId: user.id });
  };

  const leaveDialog = leaveConfirmOpen ? (
    <div className="modal-backdrop" role="presentation" onClick={() => !busy && setLeaveConfirmOpen(false)}>
      <section className="modal card leave-room-modal" role="dialog" aria-modal="true" aria-labelledby="leave-room-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="leave-room-title">{t("leaveRoomConfirmTitle")}</h2>
        <p>{t("leaveRoomConfirmBody")}</p>
        <div className="row leave-room-modal__actions">
          <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setLeaveConfirmOpen(false)}>{t("cancel")}</button>
          <button className="btn btn-danger" type="button" disabled={busy} onClick={() => void onLeave()}>{t("leave")}</button>
        </div>
      </section>
    </div>
  ) : null;

  const submitGuessContent = async (content: string) => {
    if (!content || !room) return;
    if (room.status === "playing" && round && !isDrawer) {
      setBusy(true);
      const result = await submitGuess(room.id, round.id, content, language);
      setBusy(false);
      const response = result.data?.[0];
      if (result.error) {
        setError(roomError(result.error.message ?? "", t));
      } else if (response && !["WRONG", "CORRECT"].includes(response.message)) {
        setError(roomError(response.message, t));
      } else {
        if (response?.is_correct && user) {
          setCorrectScore({ roundId: round.id, userId: user.id, scoreDelta: response.score_delta });
          showAnswerFeedback({ roundId: round.id, kind: "correct", text: `${t("correct")} +${response.score_delta}` });
          showCorrectReaction({ roundId: round.id, userId: user.id, answer: content, scoreDelta: response.score_delta });
          await realtimeRef.current?.send({ event: "correct_result", userId: user.id, roundId: round.id, answer: content, scoreDelta: response.score_delta });
        } else {
          showAnswerFeedback({ roundId: round.id, kind: "wrong", text: t("notCorrect") });
        }
        await load();
        if (user) await realtimeRef.current?.send({ event: "state_changed", userId: user.id });
      }
    }
  };

  const sendChatContent = async (content: string) => {
    if (!content || !room || !user) return;
    setBusy(true);
    const result = await sendMessage(room.id, content);
    setBusy(false);
    if (result.error) {
      setError(roomError(result.error.message ?? "", t));
      return;
    }
    showPlayerBubble(user.id, content);
    await load();
    await realtimeRef.current?.send({ event: "state_changed", userId: user.id });
  };

  const playerRows = useMemo(() => members.map((member) => ({
    ...member,
    profile: profiles[member.user_id],
  })), [members, profiles]);
  const inviteCandidates = useMemo(
    () => lobbyPeople.filter((person) => !members.some((member) => member.user_id === person.userId)),
    [lobbyPeople, members],
  );

  const copyRoomCode = async () => {
    if (!room?.code) return;
    await globalThis.navigator.clipboard.writeText(room.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const inviteToRoom = async () => {
    if (!room?.code) return;
    const shareText = `${room.name} · ${t("roomCode")} ${room.code}`;
    if (typeof globalThis.navigator.share === "function") {
      try {
        await globalThis.navigator.share({ title: room.name, text: shareText, url: globalThis.location.href });
        return;
      } catch {
        // The native chooser may be dismissed; retain a reliable copy fallback.
      }
    }
    await copyRoomCode();
  };

  const inviteLobbyPerson = async (person: LobbyPerson) => {
    if (!room || !profile || !isHost) return;
    const result = await lobbyRealtimeRef.current?.invite({
      recipientId: person.userId,
      roomId: room.id,
      roomCode: room.code,
      roomName: room.name,
      senderName: profile.nickname,
    });
    if (result !== "ok") {
      setError(t("roomActionFailed"));
      return;
    }
    setInviteOpen(false);
  };

  const addPracticeBot = async (botKey: "atlas" | "momo") => {
    if (!room) return;
    await act(() => addBot(room.id, botKey));
    setInviteOpen(false);
  };

  const removePracticeBot = async (botUserId: string) => {
    if (!room) return;
    await act(() => removeBot(room.id, botUserId));
  };

  if (loading) return <div className="status-card">{t("loading")}</div>;
  if (!room || error === t("notRoomMember")) return <section className="card centered"><p className="error">{error}</p><button className="btn" onClick={() => navigate("/lobby")}>{t("goLobby")}</button></section>;

  if (room.status === "waiting") {
    return (
      <section className="waiting-room" data-testid="waiting-room">
        <header className="room-hud">
          <div className="room-title-block"><span className="status-pill">{t("waiting")}</span><h1>{room.name}</h1><div className="room-title-actions"><button className="room-code" type="button" onClick={() => void copyRoomCode()}><span>{t("roomCode")}</span><strong>{room.code}</strong>{copied ? <Check size={16} /> : <Clipboard size={16} />}</button>{isHost ? <button className="room-settings-trigger" type="button" disabled={busy} onClick={() => setSettingsOpen(true)}><Settings2 size={17} /><span>{t("roomSettings")}</span></button> : null}</div></div>
          <div className="room-facts"><span><Users size={17} />{members.length}/{room.max_players}</span><span><Globe2 size={17} />{t("languageGlobal")}</span><span>{room.rounds_total} {t("rounds")}</span><span><Timer size={17} />{room.round_seconds}{t("secondsShort")}</span></div>
        </header>
        <div className="waiting-grid">
          <section className="player-slots">
            <div className="section-heading"><h2><Users size={19} />{t("participants")}</h2><span>{members.length}/{room.max_players}</span></div>
            <div className="slot-grid">
              {playerRows.map((member) => (
                <article className={`player-slot ${member.is_ready ? "ready" : ""} ${member.team_key ? `team-${member.team_key}` : ""}`} data-testid="player-slot" data-player-name={member.profile?.nickname ?? ""} data-ready={member.is_ready ? "true" : "false"} key={member.user_id}>
                  <span className="player-avatar-wrap"><Avatar seed={member.profile?.avatar_seed ?? member.user_id} size={64} label={member.profile?.nickname?.slice(0, 2) ?? "?"} /><i className="online-dot" />{member.user_id === room.host_id ? <Crown className="host-crown" size={23} /> : null}</span>
                  <div><strong>{member.profile?.nickname ?? (member.is_bot ? t("practiceBot") : t("unknown"))}</strong><small>{member.is_bot ? <><Bot size={13} />{t("practiceBot")}</> : member.team_key ? t(member.team_key === "red" ? "teamRed" : "teamBlue") : t(member.profile?.preferred_language ?? "ko")}</small><span>{member.user_id === room.host_id ? t("host") : member.is_ready ? <><Check size={14} />{t("ready")}</> : <><Timer size={14} />{t("notReady")}</>}</span></div>
                  {isHost && member.is_bot ? <button className="bot-remove" type="button" aria-label={t("removePracticeBot")} title={t("removePracticeBot")} onClick={() => void removePracticeBot(member.user_id)}><X size={16} /></button> : null}
                </article>
              ))}
              {Array.from({ length: Math.max(0, room.max_players - members.length) }).map((_, index) => <button className="player-slot empty invite-slot" type="button" key={index} onClick={() => setInviteOpen(true)}><UserRoundPlus size={28} /><strong>{t("emptySlot")}</strong><span>{t("roomCode")}</span></button>)}
            </div>
          </section>
          <ChatPanel
            answerPlaceholder={t("answerInputKoreanPlaceholder")}
            busy={busy}
            currentDrawerId={room.current_drawer_id}
            currentUserId={user?.id}
            correctScore={correctScore}
            formatMessage={(message) => displayMessage(message, t)}
            hostId={room.host_id}
            language={language}
            members={members}
            messageTestId="waiting-messages"
            messages={messages}
            onSendChat={sendChatContent}
            profiles={profiles}
            t={t}
            variant="waiting"
          />
        </div>
        {error ? <p className="error" role="alert">{error}</p> : null}
        {inviteOpen ? (
          <div className="modal-backdrop invite-backdrop" role="presentation" onClick={() => setInviteOpen(false)}>
            <section className="modal card room-invite-modal" role="dialog" aria-modal="true" aria-label={t("emptySlot")} onClick={(event) => event.stopPropagation()}>
              <UserRoundPlus size={30} />
              <h2>{t("emptySlot")}</h2>
              <p className="muted">{t("onlinePlayers")}</p>
              {isHost && members.length < room.max_players ? (
                <div className="bot-choice-row" aria-label={t("addPracticeBot")}>
                  {!members.some((member) => member.is_bot && member.bot_key === "atlas") ? <button className="bot-choice" type="button" disabled={busy} onClick={() => void addPracticeBot("atlas")}><Avatar seed="atlas-bot" size={38} label="A" /><span><strong>Atlas Bot</strong><small>{t("practiceBot")}</small></span><Bot size={17} /></button> : null}
                  {!members.some((member) => member.is_bot && member.bot_key === "momo") ? <button className="bot-choice" type="button" disabled={busy} onClick={() => void addPracticeBot("momo")}><Avatar seed="momo-bot" size={38} label="M" /><span><strong>Momo Bot</strong><small>{t("practiceBot")}</small></span><Bot size={17} /></button> : null}
                </div>
              ) : null}
              {isHost && inviteCandidates.length > 0 ? (
                <div className="lobby-invite-list">
                  {inviteCandidates.map((person) => (
                    <button className="lobby-invite-person" type="button" key={person.userId} onClick={() => void inviteLobbyPerson(person)}>
                      <Avatar seed={person.avatarSeed ?? person.userId} size={38} label={person.nickname.slice(0, 2)} />
                      <span><strong>{person.nickname}</strong><small>{t(person.language)}</small></span>
                      <Send size={16} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              ) : <p className="muted">{t("noPublicRooms")}</p>}
              <p className="muted">{t("roomCode")}</p>
              <strong className="invite-code">{room.code}</strong>
              <button className="btn btn-primary" type="button" onClick={() => void inviteToRoom()}><Clipboard size={17} />{copied ? t("copyDone") : t("copy")}</button>
              <button className="btn btn-ghost" type="button" onClick={() => setInviteOpen(false)}>{t("close")}</button>
            </section>
          </div>
        ) : null}
        {settingsOpen && isHost ? <RoomSettingsDialog busy={busy} currentMembers={members.length} onClose={() => setSettingsOpen(false)} onSave={saveRoomSettings} room={room} t={t} /> : null}
        <footer className={`waiting-actions ${isHost ? "waiting-actions--host" : "waiting-actions--guest"}`}>
          <button className="btn btn-ghost waiting-leave-button" data-testid="leave-room-button" type="button" disabled={busy} onClick={() => setLeaveConfirmOpen(true)} aria-label={t("leave")}><DoorOpen size={17} /><span>{t("leave")}</span></button>
          {isHost ? <button className="btn btn-ghost waiting-settings-button" type="button" disabled={busy} onClick={() => setSettingsOpen(true)} aria-label={t("roomSettings")} title={t("roomSettings")}><Settings2 size={18} /><span>{t("roomSettings")}</span></button> : null}
          {!isHost ? <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void act(() => setReady(room.id, !self?.is_ready))}><ShieldCheck size={17} />{self?.is_ready ? t("cancelReady") : t("ready")}</button> : null}
          {isHost ? <button className="btn btn-primary" type="button" disabled={busy || !canStart} title={!canStart ? t("startDisabledReason") : undefined} onClick={() => void act(() => startGame(room.id))}>{t("startGame")}</button> : null}
        </footer>
      {leaveDialog}
      </section>
    );
  }

  if (room.status === "playing" && room.game_mode === "initial_quiz") {
    return (
      <section className="initial-quiz-game" data-testid="initial-quiz-game">
        <header className="initial-quiz-game__hud">
          <div><strong title={room.name}>{room.name}</strong><span>{t("initialQuiz")}</span></div>
          <div className="initial-quiz-game__actions"><LanguageSelector compact /><button className="game-leave" type="button" aria-label={t("leave")} title={t("leave")} onClick={() => setLeaveConfirmOpen(true)}><DoorOpen size={18} /></button></div>
        </header>
        <div className="initial-quiz-game__layout">
          <aside className="initial-quiz-game__scores" aria-label={t("score")}>
            <h2>{t("score")}</h2>
            {playerRows.map((member) => <div data-testid="score-row" data-player-name={member.profile?.nickname ?? ""} key={member.user_id}><Avatar seed={member.profile?.avatar_seed ?? member.user_id} size={34} label={member.profile?.nickname?.slice(0, 2) ?? "?"} /><span>{member.profile?.nickname ?? (member.is_bot ? t("practiceBot") : t("unknown"))}</span><strong>{member.score}</strong></div>)}
          </aside>
          <main className="initial-quiz-game__board">
            <h1>{t("initialQuiz")}</h1>
            {initialQuizLoadFailed ? <section className="initial-quiz-load-error" role="alert"><p>{t("roomActionFailed")}</p><div><button className="btn btn-primary" type="button" onClick={() => void load()}>{t("retry")}</button><button className="btn btn-ghost" type="button" onClick={() => setLeaveConfirmOpen(true)}>{t("leave")}</button></div></section> : initialQuiz ? <InitialQuizPanel currentUserId={user?.id} onSubmit={submitInitialQuiz} quiz={initialQuiz} submitting={busy} t={t} /> : <p className="muted">{t("loading")}</p>}
          </main>
          <ChatPanel
            answerDisabled
            answerPlaceholder={t("guessPlaceholder")}
            busy={busy}
            currentDrawerId={null}
            currentUserId={user?.id}
            formatMessage={(message) => displayMessage(message, t)}
            hostId={room.host_id}
            language={language}
            members={members}
            messageTestId="initial-quiz-messages"
            messages={messages}
            onSendChat={sendChatContent}
            profiles={profiles}
            showAnswerTab={false}
            t={t}
            variant="game"
          />
        </div>
        {error ? <p className="error game-error" role="alert">{error}</p> : null}
        {leaveDialog}
      </section>
    );
  }

  return (
      <section className="live-game" data-testid="live-game" data-game-role={isDrawer ? "drawer" : "guesser"}>
      <header className="game-hud">
        <div className="game-room-summary"><strong title={room.name}>{room.name}</strong><span>{t("round")} {room.current_round}/{room.rounds_total}</span></div>
        <div className="word-panel" data-testid="word-panel" data-role={isDrawer ? "drawer" : "guesser"}>{revealedAnswer ? <><small>{t("roundAnswer")}</small><strong data-testid="round-answer-reveal">{revealedAnswer}</strong><span className="word-meta">{t("timeOver")}</span></> : isDrawer ? <><small>{t("drawWord")}</small><strong data-testid="drawer-prompt">{drawerPrompt}</strong>{drawerKoreanSource ? <span className="drawer-korean-source" data-testid="drawer-korean-source">{drawerKoreanSource}</span> : null}{drawerWord?.localized_reading && drawerWord.ui_locale !== "ko" ? <span className="drawer-localized-word" data-testid="drawer-localized-word">{drawerWord.localized_reading}</span> : null}{drawerWord?.localized_definition && drawerWord.ui_locale !== "ko" ? <small className="drawer-localized-definition" data-testid="drawer-localized-definition">{drawerWord.localized_definition}</small> : null}</> : <><small>{t("guessWord")}</small><strong>{"_ ".repeat(word?.hidden_length ?? word?.display_length ?? 0) || "…"}</strong><span className="word-meta">{word?.category ? `${t("category")}: ${word.category === "all" ? t("category_all") : word.category}` : null}{word?.hidden_length ? ` · ${t("wordHint")} ${word.hidden_length}` : ""}</span></>}</div>
        <div className="game-hud-actions">
          <div className={`timer ${secondsLeft <= 10 ? "urgent" : ""}`} aria-label={`${t("timer")}: ${secondsLeft}`}><Timer size={18} /><strong>{secondsLeft}</strong></div>
          {isHost && round?.status === "drawing" && !initialQuiz ? <button className="game-initial-quiz-button" type="button" disabled={busy} title={t("initialQuizStart")} onClick={() => void act(() => startInitialQuiz(room.id))}><Bolt size={17} /><span>{t("initialQuiz")}</span></button> : null}
          <LanguageSelector compact />
          <button className="game-leave" type="button" aria-label={t("leave")} title={t("leave")} onClick={() => setLeaveConfirmOpen(true)}><DoorOpen size={18} /></button>
        </div>
      </header>
      <div className={`game-layout ${localizedHint ? "has-learning-hint" : ""}`}>
        <aside className="score-panel">
          <h2>{t("score")}</h2>
          {room.game_mode === "team" ? <div className="team-score-summary"><strong className="team-red-score">{t("teamRed")} {playerRows.filter((member) => member.team_key === "red").reduce((total, member) => total + member.score, 0)}</strong><strong className="team-blue-score">{t("teamBlue")} {playerRows.filter((member) => member.team_key === "blue").reduce((total, member) => total + member.score, 0)}</strong></div> : null}
          {playerRows.map((member) => {
            const nickname = member.profile?.nickname ?? (member.is_bot ? t("practiceBot") : t("unknown"));
            const bubble = playerChatBubbles[member.user_id];
            return <div className={`score-row ${bubble ? "has-chat-bubble" : ""} ${member.user_id === room.current_drawer_id ? "drawer" : ""} ${correctReaction?.userId === member.user_id ? "just-correct" : ""} ${member.team_key ? `team-${member.team_key}` : ""}`} data-testid="score-row" data-player-name={member.profile?.nickname ?? ""} data-player-id={member.user_id} key={member.user_id}><Avatar seed={member.profile?.avatar_seed ?? member.user_id} size={34} label={member.profile?.nickname?.slice(0, 2) ?? "?"} /><span>{nickname}{member.user_id === room.current_drawer_id ? <small className="drawer-badge">{t("drawer")}</small> : null}{member.team_key ? <small className={`team-badge ${member.team_key}`}>{t(member.team_key === "red" ? "teamRed" : "teamBlue")}</small> : member.is_bot ? <small className="bot-tag">BOT</small> : null}</span><strong>{correctReaction?.userId === member.user_id ? `✓ +${correctReaction.scoreDelta}` : member.score}</strong>{bubble ? <span className="player-chat-bubble" data-testid="player-chat-bubble" title={`${nickname}: ${bubble}`}><b>{nickname}</b><span>{bubble}</span></span> : null}</div>;
          })}
          <small>{onlineCount} {t("online")}</small>
        </aside>
        <main className="game-canvas-area">
          <SketchCanvas
            ref={canvasRef}
            readonly={!isDrawer || round?.status !== "drawing"}
            brushColor="#111827"
            brushSize={5}
            toolLabels={{ pen: t("pen"), brush: t("brush"), eraser: t("eraser"), clear: t("clear"), undo: t("undo"), sizeLabel: t("size"), colorLabel: t("color"), colorNames: t("colorNames").split("|") }}
            onStrokeStart={(point: PointerEventData) => user && void sendCanvasEvent({ event: "stroke_start", userId: user.id, point })}
            onStrokePoints={(points: PointerEventData[]) => user && void sendCanvasEvent({ event: "stroke_points", userId: user.id, points })}
            onStrokeEnd={(points: PointerEventData[]) => user && void sendCanvasEvent({ event: "stroke_end", userId: user.id, points })}
            onUndo={() => user && void sendCanvasEvent({ event: "undo", userId: user.id })}
            onClear={() => user && void sendCanvasEvent({ event: "clear", userId: user.id })}
          />
        </main>
        <ChatPanel
          answerFeedback={answerFeedback && answerFeedback.roundId === round?.id ? answerFeedback : null}
          answerContextId={round?.id}
          answerDisabled={!round || round.status !== "drawing" || (timerRoundId === round.id && secondsLeft <= 0)}
          answerPlaceholder={isKoreanMode ? t("answerInputKoreanPlaceholder") : t("guessPlaceholder")}
          busy={busy}
          currentDrawerId={room.current_drawer_id}
          currentUserId={user?.id}
          correctScore={correctScore}
          formatMessage={(message) => displayMessage(message, t)}
          hostId={room.host_id}
          language={language}
          members={members}
          messageTestId="game-messages"
          messages={messages}
          onSendChat={sendChatContent}
          onSubmitAnswer={submitGuessContent}
          preferAnswerTab={!isDrawer}
          profiles={profiles}
          showAnswerTab={!isDrawer}
          t={t}
          variant="game"
        />
        {localizedHint ? <LocalizedLearningHint hint={localizedHint} /> : null}
      </div>
      {correctReaction ? <div className="correct-reaction" role="status" aria-live="assertive" aria-atomic="true" aria-label={`${profiles[correctReaction.userId]?.nickname ?? t("guesser")} ${t("correct")}: ${correctReaction.answer}, +${correctReaction.scoreDelta}`} data-testid="correct-reaction"><strong>🎉 {profiles[correctReaction.userId]?.nickname ?? t("guesser")} {t("correct")}</strong><span>{correctReaction.answer}</span><small>+{correctReaction.scoreDelta}</small></div> : null}
      {initialQuiz && initialQuiz.status === "active" ? <InitialQuizPanel currentUserId={user?.id} onSubmit={submitInitialQuiz} quiz={initialQuiz} submitting={busy} t={t} /> : null}
      {error ? <p className="error game-error" role="alert">{error}</p> : null}
      {leaveDialog}
    </section>
  );
}
