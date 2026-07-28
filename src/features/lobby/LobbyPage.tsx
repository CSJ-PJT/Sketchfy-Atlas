import { Clock3, Gamepad2, Globe2, Languages, Lock, Paintbrush, Plus, RefreshCw, Sparkles, Users } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/authContext";
import { AtlasGameArt } from "../../components/game/AtlasGameArt";
import { Avatar } from "../../components/game/Avatar";
import { ModePreviewArt } from "../../components/game/ModePreviewArt";
import { createLobbyPresenceChannel, type LobbyInvite } from "../../lib/realtime";
import { createRoom, getMyActiveRoom, joinRoomByCode, listPublicRooms } from "../../lib/supabase/api";
import { useI18n } from "../../lib/i18n";
import type { GameMode, PublicRoom, RoomState } from "../../types/domain";
import type { AppLanguage } from "../../utils/language";
import { NumericField } from "../../components/NumericField";
import { numericRangeError } from "../../utils/numericInput";
import { EmptyState } from "../../components/EmptyState";

function actionError(message: string, t: (key: string) => string) {
  const value = message.toUpperCase();
  if (value.includes("AUTH_REQUIRED") || value.includes("JWT")) return t("loginRequiredForRoomAction");
  if (value.includes("PROFILE_REQUIRED")) return t("profileRequired");
  if (value.includes("ACTIVE_ROOM_EXISTS")) return t("activeRoomExists");
  if (value.includes("ROOM_FULL")) return t("roomFull");
  if (value.includes("INVALID_PASSWORD")) return t("invalidPassword");
  if (value.includes("ROOM_NOT_WAITING")) return t("roomNotWaiting");
  if (value.includes("INVALID_ROOM")) return t("roomNotFound");
  if (value.includes("FETCH") || value.includes("NETWORK")) return t("networkErrorTryAgain");
  return t("roomActionFailed");
}

export function LobbyPage() {
  const { state, profile, user } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [listState, setListState] = useState<"loading" | "success" | "empty" | "error">("loading");
  const [showCreate, setShowCreate] = useState(false);
  const [roomName, setRoomName] = useState("");
  const [maxPlayersInput, setMaxPlayersInput] = useState("2");
  const [roundsTotalInput, setRoundsTotalInput] = useState("2");
  const [roundSecondsInput, setRoundSecondsInput] = useState("60");
  const [gameMode, setGameMode] = useState<GameMode>("classic");
  const [joinCode, setJoinCode] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [incomingInvite, setIncomingInvite] = useState<LobbyInvite | null>(null);
  const [activeRoom, setActiveRoom] = useState<RoomState | null>(null);
  const maxPlayersRef = useRef<HTMLInputElement>(null);
  const roundsRef = useRef<HTMLInputElement>(null);
  const roundSecondsRef = useRef<HTMLInputElement>(null);
  const roomNumbersInvalid =
    numericRangeError(maxPlayersInput, 2, 8)
    || numericRangeError(roundsTotalInput, 1, 20)
    || numericRangeError(roundSecondsInput, 30, 600);

  const loadRooms = useCallback(async () => {
    setListState("loading");
    const result = await listPublicRooms();
    if (result.error) {
      setRooms([]);
      setListState("error");
      return;
    }
    setRooms(result.data);
    setListState(result.data.length === 0 ? "empty" : "success");
  }, []);

  useEffect(() => {
    void loadRooms();
    const timer = window.setInterval(() => void loadRooms(), 15_000);
    return () => window.clearInterval(timer);
  }, [loadRooms]);

  useEffect(() => {
    let cancelled = false;
    if (state !== "ready" || !user) {
      setActiveRoom(null);
      return;
    }
    void getMyActiveRoom().then((result) => {
      if (!cancelled) setActiveRoom(result.data ?? null);
    });
    return () => { cancelled = true; };
  }, [state, user?.id]);

  useEffect(() => {
    if (state !== "ready" || !profile || !user) {
      setIncomingInvite(null);
      return;
    }
    const presence = createLobbyPresenceChannel({
      userId: user.id,
      nickname: profile.nickname,
      avatarSeed: profile.avatar_seed ?? null,
      language: (profile.preferred_language ?? "ko") as AppLanguage,
    }, {
      onPeople: () => undefined,
      onInvite: setIncomingInvite,
    });
    presence.connect();
    return () => { void presence.close(); };
  }, [profile?.avatar_seed, profile?.nickname, profile?.preferred_language, state, user?.id]);

  const requireReady = () => {
    if (state === "anonymous") {
      navigate("/login");
      return false;
    }
    if (state === "authenticatedWithoutProfile") {
      navigate("/profile");
      return false;
    }
    return state === "ready";
  };

  const openCreateFor = (mode: GameMode) => {
    if (!requireReady()) return;
    setGameMode(mode);
    if (mode === "team") setMaxPlayersInput("4");
    setShowCreate(true);
  };

  const resumeActiveRoom = async () => {
    const activeRoom = await getMyActiveRoom();
    if (activeRoom.data) {
      setActiveRoom(activeRoom.data);
      navigate(`/room/${activeRoom.data.id}`);
      return true;
    }
    return false;
  };

  const onCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!requireReady()) return;
    const invalidFields = [
      { invalid: gameMode === "team" ? maxPlayersInput !== "4" : numericRangeError(maxPlayersInput, 2, 8), ref: maxPlayersRef },
      { invalid: numericRangeError(roundsTotalInput, 1, 20), ref: roundsRef },
      { invalid: numericRangeError(roundSecondsInput, 30, 600), ref: roundSecondsRef },
    ];
    const firstInvalid = invalidFields.find((field) => field.invalid);
    if (firstInvalid) {
      setError(t("invalidRoomNumbers"));
      firstInvalid.ref.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    const result = await createRoom({
      name: roomName.trim(),
      visibility: "public",
      maxPlayers: gameMode === "team" ? 4 : Number(maxPlayersInput),
      roundsTotal: Number(roundsTotalInput),
      roundSeconds: Number(roundSecondsInput),
      category: "all",
      language: gameMode === "classic" || gameMode === "team" ? "global" : "ko",
      region: "global",
      quickMatch: false,
      gameMode,
      learningLevel: gameMode === "classic" || gameMode === "team" ? null : "beginner",
      allowTranslationAnswer: gameMode !== "classic" && gameMode !== "team",
      hintMode: gameMode === "korean_challenge" ? "minimal" : "progressive",
    });
    setBusy(false);
    if (result.error || !result.data) {
      if ((result.error?.message ?? "").toUpperCase().includes("ACTIVE_ROOM_EXISTS") && await resumeActiveRoom()) return;
      setError(actionError(result.error?.message ?? "", t));
      return;
    }
    navigate(`/room/${result.data}`);
  };

  const join = async (code: string, password = "") => {
    if (!requireReady()) return;
    setBusy(true);
    setError("");
    const result = await joinRoomByCode(code, password, "global");
    setBusy(false);
    if (result.error || !result.data) {
      if ((result.error?.message ?? "").toUpperCase().includes("ACTIVE_ROOM_EXISTS") && await resumeActiveRoom()) return;
      setError(actionError(result.error?.message ?? "", t));
      return;
    }
    navigate(`/room/${result.data}`);
  };

  const acceptInvite = async () => {
    if (!incomingInvite) return;
    const invite = incomingInvite;
    setIncomingInvite(null);
    if (!requireReady()) return;
    setBusy(true);
    setError("");
    const result = await joinRoomByCode(invite.roomCode);
    setBusy(false);
    if (result.error || !result.data) {
      if ((result.error?.message ?? "").toUpperCase().includes("ACTIVE_ROOM_EXISTS") && await resumeActiveRoom()) return;
      setError(actionError(result.error?.message ?? "", t));
      return;
    }
    navigate(`/room/${result.data}`);
  };

  return (
    <section className="phase-a-lobby" data-testid="lobby-page" data-user-state={state}>
      <header className="lobby-status lobby-welcome">
        <div className="lobby-welcome-copy">
          {profile ? <Avatar seed={profile.avatar_seed ?? profile.id} size={88} label={profile.nickname.slice(0, 2)} /> : <span className="lobby-welcome-mark"><Sparkles /></span>}
          <div>
          <span className="eyebrow">{t("lobby")}</span>
          <h1>{profile ? t("welcomePlayer").replace("{name}", profile.nickname) : t("visitorLobby")}</h1>
          <p className="muted">{state === "ready" ? t("classicOnlyNotice") : t("visitorRestriction")}</p>
          </div>
        </div>
        {profile ? <div className="lobby-real-stats" aria-label={t("profile")}><span><small>{t("gamesPlayed")}</small><strong>{profile.games_played ?? 0}</strong></span><span><small>{t("wins")}</small><strong>{profile.wins ?? 0}</strong></span><span><small>{t("totalScore")}</small><strong>{(profile.total_score ?? 0).toLocaleString()}</strong></span></div> : null}
        <div className="lobby-actions">
          {state === "authenticatedWithoutProfile" ? <Link className="btn btn-primary" to="/profile">{t("completeProfile")}</Link> : null}
          {state === "anonymous" ? <Link className="btn btn-primary" to="/login">{t("login")}</Link> : null}
          <button className="btn btn-primary" type="button" disabled={state !== "ready"} onClick={() => openCreateFor("classic")}>
            <Plus size={17} />{t("createRoom")}
          </button>
          {state === "ready" ? <Link className="btn btn-coral" to="/practice"><Paintbrush size={17} />{t("startSoloPractice")}</Link> : null}
        </div>
      </header>
      {activeRoom ? (
        <section className="active-room-resume" aria-label={t("returnToActiveRoom")}>
          <div>
            <strong>{activeRoom.name}</strong>
            <span>{t("activeRoomResumeHint")}</span>
          </div>
          <button className="btn btn-primary" type="button" onClick={() => navigate(`/room/${activeRoom.id}`)}>{t("returnToActiveRoom")}</button>
        </section>
      ) : null}

      <section className="lobby-quick-hero">
        <div className="lobby-quick-copy">
          <span className="quick-kicker"><Sparkles size={16} />{t("recommendedMode")}</span>
          <h2>{t("quickStart")}</h2>
          <p>{t("quickStartDescription")}</p>
          <div className="quick-hero-actions">
            <button className="btn btn-coral" type="button" disabled={state !== "ready"} onClick={() => openCreateFor("classic")}>
              <Gamepad2 size={19} />{t("quickStart")}
            </button>
            <a className="btn btn-glass" href="#room-browser"><Users size={18} />{t("findYourRoom")}</a>
          </div>
          <div className="quick-facts">
            <span><Gamepad2 size={15} />{t("classicMode")}</span>
            <span><Clock3 size={15} />{t("expectedWaitShort")}</span>
            <span><Globe2 size={15} />{t("languageGlobal")}</span>
          </div>
        </div>
        <AtlasGameArt compact />
      </section>

      <section className="upcoming-mode-strip" aria-label={t("showUpcomingModes")}>
        {[t("speedMode"), t("cooperativeMode"), t("relayMode"), t("dailyChallengeMode")].map((label) => <span key={label}><Sparkles size={14} />{label}<small>{t("comingSoon")}</small></span>)}
      </section>

      <section className="lobby-mode-section">
        <div className="section-heading"><div><span className="eyebrow">{t("playMode")}</span><h2>{t("chooseMode")}</h2></div></div>
        <article className="mode-card mode-classic mode-card-interactive" role="button" tabIndex={0} onClick={() => openCreateFor("classic")} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openCreateFor("classic"); } }}>
          <ModePreviewArt variant="classic" />
          <div><span className="status-pill">{t("available")}</span><h3>{t("modeClassic")}</h3><p>{t("simpleDrawAndGuess")}</p></div>
          <div className="mode-facts"><span><Users size={14} />2–8</span><span><Languages size={14} />{t("global")}</span></div>
          <span className="btn mode-play-button" aria-hidden="true">{t("playNow")}</span>
        </article>
        <article className="mode-card mode-learning">
          <ModePreviewArt variant="learning" />
          <div><span className="status-pill">{t("available")}</span><h3>{t("koreanLearningMode")}</h3><p>{t("koreanLearningModeHint")}</p></div>
          <button className="btn" type="button" disabled={state !== "ready"} onClick={() => openCreateFor("korean_learning")}>{t("playNow")}</button>
        </article>
        <article className="mode-card mode-challenge">
          <ModePreviewArt variant="challenge" />
          <div><span className="status-pill">{t("available")}</span><h3>{t("koreanChallengeMode")}</h3><p>{t("koreanChallengeModeHint")}</p></div>
          <button className="btn" type="button" disabled={state !== "ready"} onClick={() => openCreateFor("korean_challenge")}>{t("playNow")}</button>
        </article>
        <article className="mode-card mode-team mode-card-interactive" role="button" tabIndex={0} onClick={() => openCreateFor("team")} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openCreateFor("team"); } }}>
          <ModePreviewArt variant="classic" />
          <div><span className="status-pill">2v2</span><h3>{t("modeTeam")}</h3><p>{t("teamMode2v2Hint")}</p></div>
          <div className="mode-facts"><span><Users size={14} />4</span><span><Languages size={14} />{t("global")}</span></div>
          <span className="btn mode-play-button" aria-hidden="true">{t("playNow")}</span>
        </article>
        {state === "ready" ? (
          <article className="mode-card mode-practice">
            <ModePreviewArt variant="practice" />
            <div><span className="status-pill">{t("available")}</span><h3>{t("soloPractice")}</h3><p>{t("soloPracticeDescription")}</p></div>
            <Link className="btn" to="/practice">{t("startSoloPractice")}</Link>
          </article>
        ) : null}
      </section>

      <section className="join-code card">
        <h2>{t("joinByCode")}</h2>
        <div className="row">
          <input className="input" value={joinCode} maxLength={6} placeholder={t("roomCode")} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} />
          <input className="input" type="password" value={joinPassword} placeholder={t("passwordOptional")} onChange={(event) => setJoinPassword(event.target.value)} />
          <button className="btn" type="button" disabled={busy || !joinCode.trim()} onClick={() => void join(joinCode, joinPassword)}>{t("join")}</button>
        </div>
      </section>

      <section className="public-room-section card" id="room-browser">
        <div className="section-heading">
          <div><span className="eyebrow">{t("classicMode")}</span><h2>{t("publicRooms")}</h2></div>
          <button className="btn btn-ghost" type="button" onClick={() => void loadRooms()}><RefreshCw size={16} />{t("refresh")}</button>
        </div>
        {listState === "loading" ? <p className="status-card">{t("loading")}</p> : null}
        {listState === "error" ? <p className="error" role="alert">{t("roomListLoadError")}</p> : null}
        {listState === "empty" ? <EmptyState icon={<Sparkles />} title={t("noPublicRooms")} body={t("noRoomsDesc")} action={state === "ready" ? <button className="btn btn-primary" type="button" onClick={() => openCreateFor("classic")}>{t("createRoom")}</button> : undefined} /> : null}
        {listState === "success" ? (
          <div className="phase-a-room-grid">
            {rooms.map((room) => (
              <article className="room-card" data-testid="room-card" data-room-name={room.name} key={room.id}>
                <div className="room-card-head">
                  <div><span className="status-pill">{room.status === "waiting" ? t("waiting") : t("playing")}</span><h3>{room.name}</h3></div>
                  {room.visibility === "private" ? <Lock size={17} /> : null}
                </div>
                <div className="room-host-row">
                  <Avatar seed={room.id} size={38} label={(room.host_nickname ?? "?").slice(0, 2)} />
                  <div><small>{t("host")}</small><strong>{room.host_nickname ?? t("unknown")}</strong></div>
                  {room.participant_count > 1 ? <span className="room-extra-count">+{room.participant_count - 1}</span> : null}
                </div>
                <div className="room-card-meta">
                  <span><Users size={15} />{room.participant_count}/{room.max_players}</span>
                  <span>{room.rounds_total} {t("rounds")}</span>
                  <span>{room.round_seconds}{t("secondsShort")}</span>
                </div>
                <button className="btn btn-primary" type="button" disabled={busy || room.status !== "waiting"} onClick={() => void join(room.code)}>
                  {room.status === "waiting" ? t("join") : t("spectatingUnavailable")}
                </button>
              </article>
            ))}
          </div>
        ) : null}
      </section>

      {incomingInvite ? (
        <div className="modal-backdrop invite-backdrop" role="presentation" onClick={() => setIncomingInvite(null)}>
          <section className="modal card room-invite-modal" role="dialog" aria-modal="true" aria-label={t("joinRoom")} onClick={(event) => event.stopPropagation()}>
            <Users size={30} />
            <h2>{t("joinRoom")}</h2>
            <p className="muted">{incomingInvite.senderName}</p>
            <strong className="invite-code">{incomingInvite.roomName}</strong>
            <p className="muted">{t("roomCode")}: {incomingInvite.roomCode}</p>
            <button className="btn btn-primary" type="button" onClick={() => void acceptInvite()}>{t("join")}</button>
            <button className="btn btn-ghost" type="button" onClick={() => setIncomingInvite(null)}>{t("close")}</button>
          </section>
        </div>
      ) : null}

      {showCreate ? (
        <div className="modal-backdrop" role="presentation">
          <form className="modal card create-room-form" data-testid="create-room-modal" onSubmit={onCreate}>
            <div className="section-heading"><h2>{t("createRoom")}</h2><button className="btn btn-ghost" type="button" onClick={() => setShowCreate(false)}>{t("close")}</button></div>
            <label className="field"><span>{t("gameMode")}</span><select className="input" value={gameMode} onChange={(event) => { const nextMode = event.target.value as GameMode; setGameMode(nextMode); if (nextMode === "team") setMaxPlayersInput("4"); }}><option value="classic">{t("classicMode")}</option><option value="team">{t("modeTeam")} (2v2)</option><option value="korean_learning">{t("koreanLearningMode")}</option><option value="korean_challenge">{t("koreanChallengeMode")}</option></select></label>
            {gameMode === "team" ? <p className="mode-answer-policy"><strong>2v2:</strong> {t("teamMode2v2Hint")}</p> : gameMode !== "classic" ? <p className="mode-answer-policy"><strong>{t("answerLanguage")}:</strong> {t("korean")} · {t(gameMode === "korean_challenge" ? "challengeHintPolicy" : "learningAnswerPolicy")}</p> : null}
            <label className="field"><span>{t("roomName")}</span><input className="input" required minLength={2} maxLength={40} value={roomName} onChange={(event) => setRoomName(event.target.value)} /></label>
            {gameMode === "team" ? <label className="field"><span>{t("maxPlayers")}</span><input ref={maxPlayersRef} className="input" value="4 (2v2)" readOnly /><small>{t("teamMode2v2Hint")}</small></label> : <NumericField ref={maxPlayersRef} label={t("maxPlayers")} value={maxPlayersInput} minimum={2} maximum={8} fallback={2} errorText={t("maxPlayersRange")} onChange={setMaxPlayersInput} />}
            <NumericField ref={roundsRef} label={t("rounds")} value={roundsTotalInput} minimum={1} maximum={20} fallback={2} errorText={t("roundsRange")} onChange={setRoundsTotalInput} />
            <NumericField ref={roundSecondsRef} label={t("roundTime")} value={roundSecondsInput} minimum={30} maximum={600} fallback={60} errorText={t("roundTimeRange")} onChange={setRoundSecondsInput} />
            {error ? <p className="error" role="alert">{error}</p> : null}
            <button className="btn btn-primary" type="submit" disabled={busy || roomNumbersInvalid} aria-describedby={roomNumbersInvalid ? "create-room-number-reason" : undefined}>{busy ? t("loading") : t("createRoom")}</button>
            {roomNumbersInvalid ? <small id="create-room-number-reason" className="field-error">{t("invalidRoomNumbers")}</small> : null}
          </form>
        </div>
      ) : null}
      {!showCreate && error ? <p className="error" role="alert">{error}</p> : null}
    </section>
  );
}
