import { BookOpen, Check, CirclePlay, Crown, MapPinned, Palette, Sparkles, Trophy, Users, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Avatar } from "../../components/game/Avatar";
import { useAuth } from "../../hooks/authContext";
import { useI18n } from "../../lib/i18n";
import type { PublicRoom } from "../../types/domain";
import { MODE_REGISTRY, type ExperienceModeDefinition } from "../modes/modeRegistry";
import { getAtlasCopy } from "./atlasCopy";

export function AtlasPageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description: string; action?: ReactNode }) {
  return <section className="atlas-page-header"><div><span className="atlas-eyebrow">{eyebrow ?? "Sketchfy Atlas 2.0"}</span><h1>{title}</h1><p>{description}</p></div>{action}</section>;
}

const iconFor = (icon: ExperienceModeDefinition["icon"]) => ({ palette: <Palette />, zap: <Zap />, book: <BookOpen />, trophy: <Trophy />, pencil: <Palette />, users: <Users />, sparkles: <Sparkles /> }[icon]);

export function ModeCard({ mode, onSelect }: { mode: ExperienceModeDefinition; onSelect?: () => void }) {
  const { language } = useI18n();
  const c = (key: string) => getAtlasCopy(language, key);
  const available = mode.availability === "available" || mode.availability === "alpha";
  return <article className={`atlas-mode-card accent-${mode.accent}`}>
    <div className="atlas-mode-icon">{iconFor(mode.icon)}</div>
    <div className="atlas-mode-heading"><div><h3>{c(mode.titleKey)}</h3><p>{c(mode.descriptionKey)}</p></div><span className={`atlas-status ${mode.availability}`}>{mode.availability === "available" ? c("available") : mode.availability === "alpha" ? c("alpha") : c("comingSoon")}</span></div>
    <div className="atlas-mode-meta"><span>{mode.multiplayer ? `${mode.minPlayers}–${mode.maxPlayers}` : "1"} <Users size={14} /></span><span>{c(mode.canvasRequired ? "usesCanvas" : "noCanvas")}</span></div>
    {available ? <Link className="btn btn-primary atlas-mode-action" to={mode.route} onClick={onSelect}>{mode.id === "classic" ? c("quickClassic") : mode.id === "initial_quiz" ? c("quickInitial") : mode.id === "solo_practice" ? c("practice") : c("continue")}</Link> : <button className="btn btn-secondary atlas-mode-action" type="button" disabled>{c("comingSoon")}</button>}
  </article>;
}

export function PublicRoomCard({ room }: { room: PublicRoom }) {
  const { language } = useI18n();
  const c = (key: string) => getAtlasCopy(language, key);
  const mode = room.game_mode === "initial_quiz" ? MODE_REGISTRY.initial_quiz : MODE_REGISTRY.classic;
  return <article className="atlas-public-room"><div className={`atlas-room-cover accent-${mode.accent}`}>{iconFor(mode.icon)}</div><div className="atlas-room-copy"><span>{c(mode.titleKey)}</span><strong>{room.name}</strong><small>{room.host_nickname ?? "—"} · {room.participant_count}/{room.max_players} · {room.round_seconds}s</small></div><Link className="btn btn-secondary" to={`/room/${room.id}`}>{c("roomJoin")}</Link></article>;
}

export function WelcomeAvatar() {
  const { profile, user } = useAuth();
  return <div className="atlas-welcome-avatar"><Avatar seed={profile?.avatar_seed ?? user?.id ?? "atlas"} size={82} label={profile?.nickname?.slice(0, 2) ?? "A"} /><Sparkles /></div>;
}

export function GoalCheck({ done, children }: { done: boolean; children: ReactNode }) {
  return <li className={done ? "done" : ""}><span>{done ? <Check size={15} /> : <CirclePlay size={15} />}</span>{children}</li>;
}

export function PassportStamp({ completed, label }: { completed: boolean; label: string }) {
  return <div className={`atlas-passport-stamp ${completed ? "completed" : ""}`}><Crown size={18} /><span>{label}</span>{completed && <Check size={16} />}</div>;
}

export function SeasonCard({ progress = 0 }: { progress?: number }) {
  const { language } = useI18n();
  const c = (key: string) => getAtlasCopy(language, key);
  return <Link to="/atlas" className="atlas-season-card"><MapPinned size={42} /><div><span>{c("season")}</span><strong>{progress}%</strong><small>{c("seoulContinue")}</small></div><Sparkles /></Link>;
}
