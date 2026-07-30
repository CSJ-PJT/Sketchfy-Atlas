import { ArrowLeft, ImageDown, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getGameAlbum } from "../../lib/supabase/api";
import { useI18n } from "../../lib/i18n";
import { getAtlas21Capabilities } from "../atlas21/capabilities";
import { atlas21Copy } from "../atlas21/copy";
import { StrokeReplayPlayer } from "./StrokeReplayPlayer";
import { validateReplayPayload, type ReplayPayload } from "./replayProtocol";

type AlbumRound = { round_id: string; round_no: number; drawer_nickname: string; answer: string | null; correct_nickname: string | null; replay: unknown };
type Album = { room_name: string; game_mode: string; finished_at: string; members: Array<{ nickname: string; avatar_seed: string | null }>; rounds: AlbumRound[] };

export function AlbumPage() {
  const { roomId = "" } = useParams();
  const { t, language } = useI18n();
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "empty" | "unavailable" | "unauthorized" | "error">("idle");
  const [album, setAlbum] = useState<Album | null>(null);

  useEffect(() => {
    setStatus("loading");
    void getAtlas21Capabilities().then((capability) => {
      if (!capability.gameAlbumAvailable) { setStatus("unavailable"); return; }
      return getGameAlbum(roomId).then((result) => {
      if (result.error) return setStatus(/AUTH|MEMBER|NOT_FOUND/i.test(result.error.message ?? "") ? "unauthorized" : "error");
      const data = (result.data?.[0] ?? null) as Album | null;
      setAlbum(data); setStatus(data ? "ready" : "empty");
      });
    });
  }, [roomId]);

  const createCard = async () => {
    if (!album) return;
    const canvas = globalThis.document.createElement("canvas"); canvas.width = 1080; canvas.height = 1350;
    const context = canvas.getContext("2d"); if (!context) return;
    context.fillStyle = "#f8f1e3"; context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#152238"; context.font = "bold 58px sans-serif"; context.fillText("Sketchfy Atlas", 88, 140);
    context.font = "bold 88px sans-serif"; context.fillText(album.game_mode, 88, 290);
    context.font = "42px sans-serif"; context.fillText("Seoul Season Game Album", 88, 365);
    const first = album.rounds[0];
    context.fillStyle = "#ff8a4c"; context.fillRect(88, 455, 904, 520);
    context.fillStyle = "#152238"; context.font = "bold 72px sans-serif"; context.fillText(first?.answer ?? "Sketch together", 132, 620);
    context.font = "38px sans-serif"; context.fillText(first ? `Drawn by ${first.drawer_nickname}` : "A shared game memory", 132, 700);
    context.fillText(`${album.members.length} players. Finished.`, 132, 770);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png")); if (!blob) return;
    const file = new File([blob], "sketchfy-atlas-album.png", { type: "image/png" });
    if (globalThis.navigator.share && (!globalThis.navigator.canShare || globalThis.navigator.canShare({ files: [file] }))) { await globalThis.navigator.share({ title: "Sketchfy Atlas", text: `${album.game_mode} Seoul Season`, files: [file] }); return; }
    const url = URL.createObjectURL(blob); const link = globalThis.document.createElement("a"); link.href = url; link.download = file.name; link.click(); URL.revokeObjectURL(url);
  };

  if (status !== "ready" || !album) return <section className="page-shell centered"><h1>{status === "loading" || status === "idle" ? t("loading") : status === "unavailable" ? atlas21Copy(language, "albumPreparing") : status === "unauthorized" ? "Album unavailable" : status === "error" ? "Album could not be loaded" : "Album is not ready yet"}</h1>{status === "error" ? <button type="button" onClick={() => globalThis.location.reload()}>{atlas21Copy(language, "retry")}</button> : null}<Link to={status === "unauthorized" ? "/home" : `/result/${roomId}`}>{status === "unauthorized" ? t("continue") : atlas21Copy(language, "backResult")}</Link></section>;
  return <main className="atlas-page album-page"><Link to={`/result/${roomId}`} className="back-link"><ArrowLeft />{t("previous")}</Link><header className="album-hero"><span>Sketchfy Atlas Album</span><h1>{album.room_name}</h1><p>{album.game_mode} - {new Date(album.finished_at).toLocaleDateString()}</p><div className="avatar-stack">{album.members.map((member) => <span key={member.nickname}>{member.nickname}</span>)}</div></header><div className="album-actions"><button type="button" onClick={() => void createCard()}><Share2 />Share</button><button type="button" onClick={() => void createCard()}><ImageDown />PNG</button></div><section className="album-timeline">{album.rounds.map((round) => { const replay = validateReplayPayload(round.replay) as ReplayPayload | null; return <article className="album-round card" key={round.round_id}><span>Round {round.round_no}</span><h2>{round.answer ?? "-"}</h2><p>Drawn by {round.drawer_nickname}{round.correct_nickname ? ` - solved by ${round.correct_nickname}` : ""}</p>{replay ? <StrokeReplayPlayer replay={replay} emptyLabel="Replay unavailable" /> : <p className="atlas-empty-copy">Replay unavailable for this round.</p>}</article>; })}</section></main>;
}
