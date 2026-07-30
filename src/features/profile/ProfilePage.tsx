import { BookOpen, Gamepad2, Globe2, Paintbrush, Settings2, Sparkles, Trophy } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AtlasGameArt } from "../../components/game/AtlasGameArt";
import { Avatar, characterOptions } from "../../components/game/Avatar";
import { AvatarPicker } from "../../components/AvatarPicker";
import { useAuth } from "../../hooks/authContext";
import { createProfile, getAtlasProgress, getLearningProgress, updateProfile } from "../../lib/supabase/api";
import { useI18n } from "../../lib/i18n";
import type { AppLanguage } from "../../utils/language";
import { LogoutAction } from "../../components/LogoutAction";
import type { AtlasMissionProgress } from "../../types/domain";
import { getAtlasCopy } from "../atlas/atlasCopy";
import { PassportStamp } from "../atlas/AtlasPageParts";
import { SEOUL_CONTENT_PACKS } from "../atlas/contentPacks";

function profileError(message: string, t: (key: string) => string) {
  const value = message.toUpperCase();
  if (value.includes("DUPLICATE") || value.includes("UNIQUE")) return t("duplicateNickname");
  if (value.includes("NICKNAME") || value.includes("LENGTH")) return t("invalidNickname");
  if (value.includes("PERMISSION") || value.includes("FORBIDDEN") || value.includes("RLS")) return t("profilePermissionError");
  if (value.includes("FETCH") || value.includes("NETWORK")) return t("networkErrorTryAgain");
  return t("profileSaveFailed");
}

export function ProfilePage() {
  const { profile, user, adoptProfile } = useAuth();
  const { t, language, setLanguage } = useI18n();
  const navigate = useNavigate();
  const [nickname, setNickname] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState<AppLanguage>(language);
  const [countryCode, setCountryCode] = useState("");
  const [learningLanguage, setLearningLanguage] = useState("");
  const [koreanLevel, setKoreanLevel] = useState("");
  const [avatarSeed, setAvatarSeed] = useState<string>(characterOptions[0].id);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [learningProgress, setLearningProgress] = useState<{
    learned_count: number;
    mastered_count: number;
    review_due_count: number;
  } | null>(null);
  const [atlasProgress, setAtlasProgress] = useState<AtlasMissionProgress[]>([]);
  const atlas = (key: string) => getAtlasCopy(language, key);

  useEffect(() => {
    if (!profile) {
      const draftNickname = typeof user?.user_metadata?.sketchfy_nickname === "string" ? user.user_metadata.sketchfy_nickname : "";
      const draftAvatar = typeof user?.user_metadata?.sketchfy_avatar_seed === "string" ? user.user_metadata.sketchfy_avatar_seed : "";
      if (draftNickname) setNickname((current) => current || draftNickname);
      if (characterOptions.some((character) => character.id === draftAvatar)) setAvatarSeed((current) => current === characterOptions[0].id ? draftAvatar : current);
      return;
    }
    setNickname(profile.nickname);
    setPreferredLanguage((profile.preferred_language as AppLanguage | null) ?? language);
    setCountryCode(profile.country_code ?? "");
    setLearningLanguage(profile.learning_language ?? "");
    setKoreanLevel(profile.korean_level ?? "");
    setAvatarSeed(profile.avatar_seed ?? characterOptions[0].id);
  }, [profile, user?.user_metadata]);

  useEffect(() => {
    if (!profile) {
      setLearningProgress(null);
      return;
    }
    void getLearningProgress().then((result) => {
      if (!result.error) setLearningProgress(result.data[0] ?? null);
    });
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    void getAtlasProgress().then((result) => { if (!result.error) setAtlasProgress(result.data); });
  }, [profile]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const normalized = nickname.trim();
    if (normalized.length < 2 || normalized.length > 20) {
      setError(t("invalidNickname"));
      return;
    }
    setSaving(true);
    setError("");
    const meta = {
      preferredLanguage,
      countryCode: countryCode || null,
      learningLanguage: learningLanguage || null,
      koreanLevel: koreanLevel || null,
    };
    const result = profile
      ? await updateProfile(normalized, avatarSeed, meta)
      : await createProfile(normalized, avatarSeed, meta);
    if (result.error) {
      setError(profileError(result.error.message ?? "", t));
      setSaving(false);
      return;
    }
    adoptProfile(result.data);
    void setLanguage(preferredLanguage);
    // Keep profile completion compatible with the existing lobby-first flow;
    // authenticated navigation exposes Home immediately after this first step.
    navigate("/lobby", { replace: true });
  };

  return (
    <section className="profile-recovery" data-testid="profile-page">
      <header className="profile-hero card">
        <div className="profile-identity">
          <span className="profile-avatar"><Avatar seed={avatarSeed || profile?.id || characterOptions[0].id} size={112} label={(nickname || profile?.nickname || "?").slice(0, 2)} /><Sparkles size={23} /></span>
          <div><span className="eyebrow">{profile ? t("profile") : t("completeProfile")}</span><h1>{profile?.nickname ?? t("profileCompletionTitle")}</h1><p>{profile ? t("profileSlogan") : t("profileCompletionHint")}</p><div className="profile-language-chips"><span><Globe2 size={15} />{t(preferredLanguage)}</span>{countryCode ? <span>{countryCode}</span> : null}</div></div>
        </div>
        <AtlasGameArt compact />
      </header>

      {profile && (profile.games_played ?? 0) > 0 ? (
        <div className="profile-stat-grid">
          <article className="profile-stat card"><Gamepad2 /><span>{t("gamesPlayed")}</span><strong>{profile.games_played ?? 0}</strong></article>
          <article className="profile-stat card"><Trophy /><span>{t("wins")}</span><strong>{profile.wins ?? 0}</strong></article>
          <article className="profile-stat card"><Sparkles /><span>{t("totalScore")}</span><strong>{(profile.total_score ?? 0).toLocaleString()}</strong></article>
        </div>
      ) : profile ? (
        <section className="profile-first-game card">
          <div className="profile-first-game-art" aria-hidden="true"><Gamepad2 /><Sparkles /><span>✦</span></div>
          <div><span className="eyebrow">Sketchfy Atlas</span><h2>{t("startSoloPractice")}</h2><p>{t("soloPracticeDescription")}</p></div>
          <div className="profile-first-game-actions"><Link className="btn btn-primary" to="/practice"><Paintbrush size={17} />{t("startSoloPractice")}</Link><Link className="btn btn-ghost" to="/lobby">{t("goLobby")}</Link></div>
        </section>
      ) : null}

      <div className="profile-content-grid">
      {profile ? (
        <section className="profile-learning card">
          <div className="section-heading"><h2><BookOpen size={19} />{t("learningProgress")}</h2></div>
          {learningProgress ? (
            <div className="learning-metrics">
              <div><span>{t("learning")}</span><strong>{learningProgress.learned_count}</strong></div>
              <div><span>{t("vocabulary")}</span><strong>{learningProgress.mastered_count}</strong></div>
              <div><span>{t("lastReview")}</span><strong>{learningProgress.review_due_count}</strong></div>
            </div>
          ) : <p className="muted">{t("recordUnavailable")}</p>}
        </section>
      ) : null}
      {profile ? <section className="profile-learning card profile-passport-summary">
        <div className="section-heading"><h2><Sparkles size={19} />{atlas("passport")}</h2><Link to="/atlas">{atlas("atlas")}</Link></div>
        <div className="atlas-passport-grid">{SEOUL_CONTENT_PACKS.map((pack) => <PassportStamp key={pack.id} label={atlas(pack.titleKey)} completed={atlasProgress.some((entry) => entry.mission_id === pack.missionId && entry.status === "completed")} />)}</div>
      </section> : null}
      <section className="profile-settings-card card">
      <div className="section-heading"><div><span className="eyebrow"><Settings2 size={14} />{t("settings")}</span><h2>{t("profileSettings")}</h2></div></div>
      <p className="muted">{t("profileRequiredHint")}</p>
      <form className="profile-form" onSubmit={save}>
        <label className="field"><span>{t("nickname")} *</span><input className="input" value={nickname} maxLength={20} required onChange={(event) => setNickname(event.target.value)} /></label>
        <label className="field"><span>{t("preferredLanguage")} *</span><select className="input" value={preferredLanguage} onChange={(event) => setPreferredLanguage(event.target.value as AppLanguage)}><option value="ko">한국어</option><option value="en">English</option><option value="ja">日本語</option><option value="zh-CN">简体中文</option><option value="es">Español</option></select></label>
        <label className="field"><span>{t("countryCode")} <small>{t("optional")}</small></span><input className="input" value={countryCode} maxLength={2} onChange={(event) => setCountryCode(event.target.value.toUpperCase())} /></label>
        <label className="field"><span>{t("learningLanguage")} <small>{t("optional")}</small></span><select className="input" value={learningLanguage} onChange={(event) => setLearningLanguage(event.target.value)}><option value="">{t("notSelected")}</option><option value="ko">{t("languageKo")}</option></select></label>
        <label className="field"><span>{t("koreanLevel")} <small>{t("optional")}</small></span><select className="input" value={koreanLevel} onChange={(event) => setKoreanLevel(event.target.value)}><option value="">{t("notSelected")}</option><option value="beginner">{t("beginner")}</option><option value="elementary">{t("elementary")}</option><option value="intermediate">{t("intermediate")}</option><option value="advanced">{t("advanced")}</option></select></label>
        <AvatarPicker label={t("avatarSeed")} value={avatarSeed} onChange={setAvatarSeed} />
        {error ? <p className="error" role="alert">{error}</p> : null}
        <button className="btn btn-primary" type="submit" disabled={saving || nickname.trim().length < 2} aria-describedby={nickname.trim().length < 2 ? "profile-save-disabled" : undefined}>{saving ? t("loading") : t("save")}</button>
        {nickname.trim().length < 2 ? <small id="profile-save-disabled" className="field-error">{t("profileSaveDisabledReason")}</small> : null}
      </form>
      {profile ? <div className="profile-logout"><LogoutAction className="btn btn-danger" showError /></div> : null}
      </section>
      </div>
    </section>
  );
}
