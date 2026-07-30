import { BookOpen, MessageCircle, Palette, Sparkles, Trophy, Zap } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../hooks/authContext";
import { getAtlasProgress, getDailyGoalProgress, getLearningProgress, getLearningReviewQueue, getMyActiveRoom, listPublicRooms } from "../../lib/supabase/api";
import { useI18n } from "../../lib/i18n";
import type { LearningReviewWord, PublicRoom, RoomState } from "../../types/domain";
import { MODE_REGISTRY } from "../modes/modeRegistry";
import { dailyPackForDate } from "../atlas/contentPacks";
import { getAtlasCopy } from "../atlas/atlasCopy";
import { AtlasPageHeader, GoalCheck, ModeCard, PublicRoomCard, SeasonCard, WelcomeAvatar } from "../atlas/AtlasPageParts";
import { trackProductEvent } from "../atlas/analytics";
import { WeeklyPreview } from "../weekly/WeeklyPreview";
import { SocialUnavailableState } from "../social/SocialUnavailableState";

export function HomePage() {
  const { profile } = useAuth();
  const { language } = useI18n();
  const c = (key: string, values?: Record<string, string | number>) => getAtlasCopy(language, key, values);
  const [review, setReview] = useState<LearningReviewWord[]>([]);
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<RoomState | null>(null);
  const [learningDone, setLearningDone] = useState(0);
  const [seoulProgress, setSeoulProgress] = useState(0);
  const [dailyGoal, setDailyGoal] = useState<Record<string, boolean>>({});
  const pack = useMemo(() => dailyPackForDate(), []);

  useEffect(() => {
    trackProductEvent("home_view");
    void Promise.all([getLearningProgress(), getLearningReviewQueue(profile?.native_language as typeof language ?? language, 5), listPublicRooms(), getMyActiveRoom(), getAtlasProgress(), getDailyGoalProgress(profile?.timezone)]).then(([progressResult, reviewResult, roomsResult, activeResult, atlasResult, dailyResult]) => {
      if (progressResult.data?.[0]) setLearningDone(progressResult.data[0].recent_accuracy > 0 ? 1 : 0);
      if (reviewResult.data) setReview(reviewResult.data);
      if (roomsResult.data) setRooms(roomsResult.data.slice(0, 3));
      if (activeResult.data) setActiveRoom(activeResult.data);
      if (atlasResult.data) setSeoulProgress(Math.round((atlasResult.data.filter((entry) => entry.status === "completed").length / 6) * 100));
      if (dailyResult.data) setDailyGoal(Object.fromEntries(dailyResult.data.map((goal) => [goal.goal_key, goal.completed >= goal.target])));
    });
  }, [language, profile?.native_language]);

  const nickname = profile?.nickname ?? "Atlas";
  return <div className="atlas-page atlas-home-page">
    <section className="atlas-welcome-panel">
      <WelcomeAvatar />
      <div><span className="atlas-eyebrow">Draw. Guess. Learn. Explore.</span><h1>{c("welcome", { name: nickname })}</h1><p>{c("welcomeEmpty")}</p></div>
      <div className="atlas-welcome-actions"><Link className="btn btn-primary" to="/lobby"><Palette size={17} />{c("quickClassic")}</Link><Link className="btn btn-secondary" to="/learning"><BookOpen size={17} />{c("fiveMinute")}</Link></div>
    </section>

    <section className="atlas-home-grid">
      <article className="atlas-panel atlas-goals"><h2><Trophy />{c("dailyGoals")}</h2><ul><GoalCheck done={dailyGoal.learning === true || learningDone > 0}>{c("fiveMinute")}</GoalCheck><GoalCheck done={dailyGoal.play === true}>{c("quickClassic")}</GoalCheck><GoalCheck done={dailyGoal.atlas === true}>{c("dailyMission")}: {c(pack.titleKey)}</GoalCheck></ul></article>
      <article className="atlas-panel atlas-review"><h2><BookOpen />{c("reviewDue")}</h2>{review.length ? <div className="atlas-word-chips">{review.map((word) => <span key={word.word_id}>{word.word_ko}<small>{word.support_meaning}</small></span>)}</div> : <p className="atlas-empty-copy">{c("noReviews")}</p>}<Link to="/learn">{c("continue")}</Link></article>
      <SeasonCard progress={seoulProgress} /><WeeklyPreview /><SocialUnavailableState />
    </section>

    <section className="atlas-section"><AtlasPageHeader eyebrow={c("todayChallenge")} title={c("todayChallenge")} description={c("missionReady")} /><div className="atlas-daily-grid"><Link to="/learning" className="atlas-daily-card"><BookOpen /><span>{c("dailyWord")}</span><strong>{c("fiveMinute")}</strong></Link><Link to="/lobby" className="atlas-daily-card"><Zap /><span>{c("dailyInitial")}</span><strong>{c("quickInitial")}</strong></Link><Link to="/atlas" className="atlas-daily-card"><Sparkles /><span>{c("dailyMission")}</span><strong>{c(pack.titleKey)}</strong></Link></div></section>

    <section className="atlas-section"><AtlasPageHeader title={c("continue")} description={activeRoom ? `${c("activeRoom")}: ${activeRoom.name}` : c("noActivity")} action={activeRoom ? <Link className="btn btn-secondary" to={`/room/${activeRoom.id}`}>{c("continue")}</Link> : undefined} /><div className="atlas-mode-grid">{[MODE_REGISTRY.classic, MODE_REGISTRY.initial_quiz, MODE_REGISTRY.solo_practice].map((mode) => <ModeCard key={mode.id} mode={mode} onSelect={() => trackProductEvent("mode_selected", { mode: mode.id })} />)}</div></section>

    <section className="atlas-section"><AtlasPageHeader title={c("publicRooms")} description={c("roomsEmpty")} action={<Link className="btn btn-secondary" to="/play"><MessageCircle size={16} />{c("browseRooms")}</Link>} />{rooms.length ? <div className="atlas-public-room-list">{rooms.map((room) => <PublicRoomCard room={room} key={room.id} />)}</div> : <div className="atlas-empty-state"><p>{c("roomsEmpty")}</p><Link className="btn btn-primary" to="/lobby">{c("createRoom")}</Link></div>}</section>
  </div>;
}
