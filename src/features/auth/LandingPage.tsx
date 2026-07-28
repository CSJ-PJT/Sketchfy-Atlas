import { BookOpen, ChevronRight, Eye, Globe2, LogIn, Paintbrush, Play, Sparkles, Trophy, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { AtlasGameArt } from "../../components/game/AtlasGameArt";
import { useAuth } from "../../hooks/authContext";
import { useI18n } from "../../lib/i18n";
import { InteractiveTutorial } from "../../components/InteractiveTutorial";

export function LandingPage() {
  const { state } = useAuth();
  const { t } = useI18n();
  return (
    <section className="recovery-landing">
      <div className="recovery-hero">
        <div className="recovery-hero-copy">
          <span className="eyebrow">Sketchfy Atlas</span>
          <h1>{t("landingHeroTitle")}</h1>
          <strong className="landing-draw-guess">{t("landingHeroSubtitle")}</strong>
          <p>{t("landingHeroDescription")}</p>
          <div className="hero-actions">
            {state === "ready" ? <Link className="btn btn-primary" to="/lobby"><Play size={17} />{t("goLobby")}</Link> : null}
            {state === "authenticatedWithoutProfile" ? <Link className="btn btn-primary" to="/profile">{t("completeProfile")}</Link> : null}
            {state === "anonymous" ? (
              <>
                <Link className="btn btn-primary" to="/signup"><Users size={17} />{t("signup")}</Link>
                <Link className="btn" to="/login"><LogIn size={17} />{t("login")}</Link>
              </>
            ) : null}
            <Link className="btn btn-ghost" to="/lobby"><Eye size={17} />{t("browseAsVisitor")}</Link>
          </div>
        </div>
        <div className="hero-game-art" aria-hidden="true">
          <AtlasGameArt />
          <div className="hero-live-card">
            <span><span className="live-dot" />{t("landingPreviewLive")}</span>
            <strong>{t("landingPreviewCanvas")}</strong>
            <div className="hero-doodle-path" aria-hidden="true"><i /><i /><i /><b /></div>
          </div>
        </div>
      </div>
      <section className="landing-feature-grid" aria-label={t("landingFeatureSection")}>
        <article className="landing-feature feature-draw"><Paintbrush /><div><strong>{t("landingPreviewCanvas")}</strong><span>{t("landingPreviewCanvasText")}</span></div></article>
        <article className="landing-feature feature-global"><Globe2 /><div><strong>{t("global")}</strong><span>{t("playWithFriends")}</span></div></article>
        <article className="landing-feature feature-learn"><BookOpen /><div><strong>{t("koreanLearningMode")}</strong><span>{t("landingPreviewLearningText")}</span></div></article>
        <article className="landing-feature feature-modes"><Trophy /><div><strong>{t("playMode")}</strong><span>{t("landingModesDescription")}</span></div></article>
      </section>
      <section className="landing-board-preview" aria-label={t("landingPreviewLive")}>
        <div className="preview-score-rail"><span>★</span><strong>{t("score")}</strong><small>{t("landingPreviewLive")}</small></div>
        <div className="preview-board"><div className="preview-hud"><span>{t("round")} 2 / 3</span><strong>00:45</strong><span>{t("hint")} 2 / 3</span></div><div className="preview-canvas"><i /><i /><i /><b /></div><div className="preview-tools"><Paintbrush /><span /><span /><span /><span /><span /></div></div>
        <div className="preview-chat"><strong>{t("chat")}</strong><span>{t("guessPlaceholder")}</span><span className="preview-correct">{t("correct")}</span></div>
      </section>
      <header className="landing-steps-title"><Sparkles /><h2>{t("howToPlay")}</h2><Sparkles /></header>
      <InteractiveTutorial />
      <section className="landing-community-banner"><Users /><div><strong>{t("playWithFriends")}</strong><span>{t("landingHeroDescription")}</span></div><ChevronRight aria-hidden="true" /></section>
    </section>
  );
}
