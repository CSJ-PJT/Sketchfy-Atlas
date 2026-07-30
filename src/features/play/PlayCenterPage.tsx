import { DoorOpen, Palette, Search, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listPublicRooms } from "../../lib/supabase/api";
import { useI18n } from "../../lib/i18n";
import type { PublicRoom } from "../../types/domain";
import { getAtlasCopy } from "../atlas/atlasCopy";
import { AtlasPageHeader, ModeCard, PublicRoomCard } from "../atlas/AtlasPageParts";
import { trackProductEvent } from "../atlas/analytics";
import { MODE_REGISTRY } from "../modes/modeRegistry";

export function PlayCenterPage() {
  const { language } = useI18n(); const c = (key: string) => getAtlasCopy(language, key);
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  useEffect(() => { trackProductEvent("play_view"); void listPublicRooms().then((result) => result.data && setRooms(result.data)); }, []);
  const available = [MODE_REGISTRY.classic, MODE_REGISTRY.initial_quiz, MODE_REGISTRY.solo_practice];
  const upcoming = [MODE_REGISTRY.atlas_relay, MODE_REGISTRY.bluff_sketch, MODE_REGISTRY.team_relay, MODE_REGISTRY.initial_rush, MODE_REGISTRY.memory_draw];
  return <div className="atlas-page"><AtlasPageHeader eyebrow="PLAY" title={c("play")} description={`${c("classicDescription")} ${c("initialDescription")}`} action={<Link className="btn btn-primary" to="/lobby"><DoorOpen size={17} />{c("createRoom")}</Link>} />
    <section className="atlas-quick-banner"><div><Sparkles /><span>{c("quickClassic")}</span><p>{c("classicDescription")}</p></div><div><Link className="btn btn-primary" to="/lobby">{c("createRoom")}</Link><Link className="btn btn-secondary" to="/lobby"><Search size={16} />{c("browseRooms")}</Link></div></section>
    <section className="atlas-section"><h2>{c("available")}</h2><div className="atlas-mode-grid">{available.map((mode) => <ModeCard key={mode.id} mode={mode} onSelect={() => trackProductEvent("mode_selected", { mode: mode.id })} />)}</div></section>
    <section className="atlas-section"><AtlasPageHeader title={c("publicRooms")} description={c("roomsEmpty")} />{rooms.length ? <div className="atlas-public-room-list">{rooms.map((room) => <PublicRoomCard room={room} key={room.id} />)}</div> : <div className="atlas-empty-state"><Palette /><p>{c("roomsEmpty")}</p><Link className="btn btn-primary" to="/lobby">{c("createRoom")}</Link></div>}</section>
    <section className="atlas-section"><h2>{c("comingSoon")}</h2><div className="atlas-mode-grid">{upcoming.map((mode) => <ModeCard key={mode.id} mode={mode} />)}</div></section>
  </div>;
}
