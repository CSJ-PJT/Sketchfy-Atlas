import { Award, BookOpen, CheckCircle2, Crown, Home, Medal, Paintbrush, Sparkles, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { trackProductEvent } from "../atlas/analytics";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Avatar } from "../../components/game/Avatar";
import { getCurrentRound, getGameResult, getLocalizedRoundSummary, getProfiles, getRoom, getRoomMembers, getTeamResult, reopenRoom, type GameResultRow } from "../../lib/supabase/api";
import { supabase } from "../../lib/supabase/client";
import { useI18n } from "../../lib/i18n";
import type { LocalizedRoundSummary } from "../../types/domain";

type ResultStatus = "loading" | "success" | "empty" | "unauthorized" | "error";
type SummaryStatus = "idle" | "loading" | "success" | "error";
type ResultTestState = { events?: string[]; [key: string]: unknown };

function updateResultTestState(update: (state: ResultTestState) => void) {
  if (import.meta.env.PROD && globalThis.location.hostname !== "127.0.0.1") return;
  const globalWithTestState = globalThis as typeof globalThis & { __SKETCHFY_RESULT_TEST__?: ResultTestState };
  const state = globalWithTestState.__SKETCHFY_RESULT_TEST__ ?? { events: [] };
  update(state);
  globalWithTestState.__SKETCHFY_RESULT_TEST__ = state;
}

export function ResultPage() {
  const { roomId = "" } = useParams();
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const [rows, setRows] = useState<GameResultRow[]>([]);
  const [resultStatus, setResultStatus] = useState<ResultStatus>("loading");
  const [error, setError] = useState("");
  const [learningSummary, setLearningSummary] = useState<LocalizedRoundSummary | null>(null);
  const [summaryStatus, setSummaryStatus] = useState<SummaryStatus>("idle");
  const [teamScores, setTeamScores] = useState<Array<{ team_key: "red" | "blue"; total_score: number; member_count: number }>>([]);
  const [returningToRoom, setReturningToRoom] = useState(false);

  useEffect(() => {
    if (!roomId) return;
    let active = true;
    const returnWhenReopened = (status?: string) => {
      if (active && status === "waiting") navigate(`/room/${roomId}`, { replace: true });
    };

    void getRoom(roomId).then((result) => returnWhenReopened(result.data?.status));
    const channel = supabase
      .channel(`sketchfy:result-room:${roomId}:${globalThis.crypto.randomUUID()}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "sketchfy_rooms", filter: `id=eq.${roomId}` }, (payload) => {
        returnWhenReopened((payload.new as { status?: string }).status);
      })
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [navigate, roomId]);

  useEffect(() => {
    trackProductEvent("game_completed");
    let active = true;
    setResultStatus("loading");
    setError("");
    setRows([]);
    setLearningSummary(null);
    setSummaryStatus("idle");
    setTeamScores([]);
    updateResultTestState((state) => {
      state.roomId = roomId;
      state.locale = language;
      state.mounted = true;
      state.resultStatus = "loading";
      state.events = [...(state.events ?? []), "result-query-start"].slice(-30);
    });

    void getGameResult(roomId).then(async (result) => {
      if (!active) return;
      if (result.error) {
        // A completed room can still provide its live member scores even if a
        // historical result snapshot is temporarily unavailable.  Keep the
        // player on a real result screen instead of stranding them on an error.
        const membersResult = await getRoomMembers(roomId);
        const profilesResult = membersResult.error
          ? { data: [], error: membersResult.error }
          : await getProfiles(membersResult.data.map((member) => member.user_id));
        if (!active) return;
        if (!membersResult.error && !profilesResult.error) {
          const profiles = new Map(profilesResult.data.map((profile) => [profile.id, profile]));
          const fallbackCandidates = membersResult.data
            .map((member) => ({
              user_id: member.user_id,
              nickname: profiles.get(member.user_id)?.nickname ?? t("player"),
              avatar_seed: profiles.get(member.user_id)?.avatar_seed ?? null,
              score: member.score,
              rank: 0,
              correct_guesses: 0,
              successful_drawings: 0,
              is_winner: false,
              joined_at: member.joined_at,
            }))
            .sort((left, right) => right.score - left.score || left.joined_at.localeCompare(right.joined_at));
          const fallbackRows: GameResultRow[] = fallbackCandidates.map((candidate, index) => ({
            user_id: candidate.user_id,
            nickname: candidate.nickname,
            avatar_seed: candidate.avatar_seed,
            score: candidate.score,
            rank: index + 1,
            correct_guesses: candidate.correct_guesses,
            successful_drawings: candidate.successful_drawings,
            is_winner: index === 0,
          }));
          setRows(fallbackRows);
          setResultStatus(fallbackRows.length > 0 ? "success" : "empty");
          updateResultTestState((state) => {
            state.resultStatus = fallbackRows.length > 0 ? "success" : "empty";
            state.events = [...(state.events ?? []), "result-query-fallback"].slice(-30);
          });
          return;
        }
        setError(t("resultUnavailable"));
        setResultStatus("error");
        updateResultTestState((state) => {
          state.resultStatus = "error";
          state.events = [...(state.events ?? []), "result-query-error"].slice(-30);
        });
        return;
      }
      setRows(result.data);
      const nextStatus: ResultStatus = result.data.length > 0 ? "success" : "empty";
      setResultStatus(nextStatus);
      updateResultTestState((state) => {
        state.resultStatus = nextStatus;
        state.events = [...(state.events ?? []), "result-query-success"].slice(-30);
      });
    });

    void Promise.all([getRoom(roomId), getCurrentRound(roomId)]).then(async ([roomResult, roundResult]) => {
      if (!active) return;
      const room = roomResult.data;
      const round = roundResult.data;
      if (!room) return;
      if (room.game_mode === "team") {
        const teamResult = await getTeamResult(roomId);
        if (active && !teamResult.error) setTeamScores(teamResult.data);
      }
      if (!round || (room.game_mode !== "korean_learning" && room.game_mode !== "korean_challenge")) return;
      setSummaryStatus("loading");
      updateResultTestState((state) => {
        state.summaryStatus = "loading";
        state.events = [...(state.events ?? []), "summary-query-start"].slice(-30);
      });
      const summaryResult = await getLocalizedRoundSummary(roomId, round.id, language);
      if (!active) return;
      if (summaryResult.error) {
        setSummaryStatus("error");
        updateResultTestState((state) => {
          state.summaryStatus = "error";
          state.events = [...(state.events ?? []), "summary-query-error"].slice(-30);
        });
        return;
      }
      setLearningSummary(summaryResult.data[0] ?? null);
      setSummaryStatus("success");
      updateResultTestState((state) => {
        state.summaryStatus = "success";
        state.events = [...(state.events ?? []), "summary-query-success"].slice(-30);
      });
    });

    return () => {
      active = false;
      updateResultTestState((state) => { state.mounted = false; });
    };
  }, [language, roomId, t]);

  const returnToRoom = async () => {
    setReturningToRoom(true);
    setError("");
    const result = await reopenRoom(roomId);
    setReturningToRoom(false);
    if (result.error) {
      const room = await getRoom(roomId);
      if (room.data?.status === "waiting") {
        navigate(`/room/${roomId}`, { replace: true });
        return;
      }
      setError(t("returnToRoomFailed"));
      return;
    }
    navigate(`/room/${roomId}`, { replace: true });
  };

  const hasResult = resultStatus === "success" || resultStatus === "empty";
  const podium = [rows[1], rows[0], rows[2]].filter(Boolean);
  const winner = rows[0] ?? null;
  const bestDrawer = rows.length > 0
    ? [...rows].sort((left, right) => right.successful_drawings - left.successful_drawings || right.score - left.score)[0]
    : null;
  const totalCorrect = rows.reduce((total, row) => total + row.correct_guesses, 0);

  return (
    <section className="result-page" data-testid="result-page" data-result-status={resultStatus}>
      {resultStatus === "loading" ? <div className="status-card" data-testid="result-loading">{t("loading")}</div> : null}
      {error ? <section className="card centered"><p className="error">{error}</p><Link className="btn" to="/lobby">{t("goLobby")}</Link></section> : null}
      {hasResult ? <>
        <header className="result-hero">
          <div className="result-sky-decor" aria-hidden="true">
            <span className="result-cloud result-cloud-a" />
            <span className="result-cloud result-cloud-b" />
            <span className="result-spark spark-a">✨</span>
            <span className="result-spark spark-b">✦</span>
            <span className="result-spark spark-c">✦</span>
          </div>
          <span className="result-trophy"><Trophy size={48} /></span>
          <span className="eyebrow">{t("gameComplete")}</span>
          <h1>{t("finalResult")}</h1>
          <p>{t("resultSubtitle")}</p>
        </header>
        <div className="result-podium" data-testid="result-podium">
          {podium.map((row) => <article className={`result-place place-${row.rank}`} key={row.user_id}>
            <span className="podium-medal"><Medal size={row.rank === 1 ? 34 : 26} /></span>
            {row.rank === 1 ? <Crown className="podium-crown" /> : null}
            <strong>#{row.rank}</strong>
            <Avatar seed={row.avatar_seed ?? row.user_id} size={row.rank === 1 ? 86 : 68} label={row.nickname.slice(0, 2)} />
            <h2 title={row.nickname}>{row.nickname}</h2>
            <p>{row.score.toLocaleString()}</p>
          </article>)}
        </div>
        <section className="result-table card" data-testid="result-ranking">
          <div className="section-heading"><h2><Sparkles size={19} />{t("allRankings")}</h2></div>
          <div className="result-row result-head"><span>{t("rank")}</span><span>{t("player")}</span><span><CheckCircle2 size={14} />{t("correctGuesses")}</span><span><Paintbrush size={14} />{t("successfulDrawings")}</span><span>{t("score")}</span></div>
          {rows.map((row) => <div className={`result-row rank-${row.rank}`} data-player-name={row.nickname} key={row.user_id}><strong>#{row.rank}</strong><span className="result-player-cell"><Avatar seed={row.avatar_seed ?? row.user_id} size={34} label={row.nickname.slice(0, 2)} />{row.nickname}</span><span>{row.correct_guesses}</span><span>{row.successful_drawings}</span><strong>{row.score.toLocaleString()}</strong></div>)}
        </section>
        {teamScores.length > 0 ? <section className="team-result-card card" data-testid="team-result-ranking"><div className="section-heading"><h2>{t("modeTeam")} 2v2</h2></div><div className="team-result-scores">{teamScores.map((team) => <article className={`team-result ${team.team_key}`} key={team.team_key}><strong>{t(team.team_key === "red" ? "teamRed" : "teamBlue")}</strong><span>{team.total_score.toLocaleString()}</span><small>{team.member_count} {t("participants")}</small></article>)}</div></section> : null}
        {winner ? (
          <section className="result-insights" aria-label={t("learningSummary")}>
            <article className="result-insight winner-insight">
              <Crown aria-hidden="true" />
              <span>{t("rank")}</span>
              <strong>{winner.nickname}</strong>
              <small>{winner.score.toLocaleString()} {t("score")}</small>
            </article>
            <article className="result-insight draw-insight">
              <Paintbrush aria-hidden="true" />
              <span>{t("successfulDrawings")}</span>
              <strong>{bestDrawer?.nickname ?? winner.nickname}</strong>
              <small>{bestDrawer?.successful_drawings ?? 0}</small>
            </article>
            <article className="result-insight answer-insight">
              <Award aria-hidden="true" />
              <span>{t("correctGuesses")}</span>
              <strong>{totalCorrect}</strong>
              <small>{t("allRankings")}</small>
            </article>
          </section>
        ) : null}
        {summaryStatus === "loading" ? <section className="result-learning-card card" data-testid="localized-learning-summary-loading">{t("loading")}</section> : null}
        {learningSummary ? (
          <section className="result-learning-card card" data-testid="localized-learning-summary">
            <header><span className="eyebrow"><BookOpen size={16} />{t("learningSummary")}</span><Sparkles aria-hidden="true" /></header>
            <div className="result-learning-word"><strong>{learningSummary.word_ko}</strong><span>{learningSummary.translation_text}</span>{learningSummary.reading ? <small>{learningSummary.reading}</small> : null}</div>
            {learningSummary.romanization ? <p>{t("romanization")}: {learningSummary.romanization}</p> : null}
            {learningSummary.definition ? <p>{learningSummary.definition}</p> : null}
            {learningSummary.example ? <blockquote>{learningSummary.example}</blockquote> : null}
          </section>
        ) : null}
        <div className="result-actions">
          <Link className="btn btn-secondary" to={`/album/${roomId}`}>{t("gameSummary")}</Link>
          <button
            className="btn btn-primary"
            data-testid="result-return-lobby"
            type="button"
            onClick={() => void returnToRoom()}
            disabled={returningToRoom}
          >
            <Home size={17} />{t("returnToRoom")}
          </button>
        </div>
      </> : null}
    </section>
  );
}
