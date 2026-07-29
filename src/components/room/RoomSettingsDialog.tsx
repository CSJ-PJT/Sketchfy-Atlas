import { Settings2, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";

import type { GameMode, RoomState } from "../../types/domain";

type RoomSettingsDialogProps = {
  busy?: boolean;
  currentMembers: number;
  onClose: () => void;
  onSave: (settings: { name: string; maxPlayers: number; roundsTotal: number; roundSeconds: number; category: string; gameMode: GameMode }) => Promise<void>;
  room: RoomState;
  t: (key: string) => string;
};

/** Host-only waiting-room controls.  This intentionally changes only room
 * metadata; it never creates a second room or discards the transcript. */
export function RoomSettingsDialog({ busy = false, currentMembers, onClose, onSave, room, t }: RoomSettingsDialogProps) {
  const [name, setName] = useState(room.name);
  const [maxPlayers, setMaxPlayers] = useState(room.max_players);
  const [roundsTotal, setRoundsTotal] = useState(room.rounds_total);
  const [roundSeconds, setRoundSeconds] = useState(room.round_seconds);
  const [category, setCategory] = useState(room.category);
  const selectableGameMode = room.game_mode === "classic" || room.game_mode === "initial_quiz";
  const [gameMode, setGameMode] = useState<GameMode>(room.game_mode);

  useEffect(() => {
    setName(room.name);
    setMaxPlayers(room.max_players);
    setRoundsTotal(room.rounds_total);
    setRoundSeconds(room.round_seconds);
    setCategory(room.category);
    setGameMode(room.game_mode);
  }, [room]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await onSave({ name: name.trim(), maxPlayers, roundsTotal, roundSeconds, category, gameMode });
  };

  return (
    <div className="modal-backdrop room-settings-backdrop" role="presentation" onClick={() => !busy && onClose()}>
      <section className="modal card room-settings-dialog" role="dialog" aria-modal="true" aria-labelledby="room-settings-title" onClick={(event) => event.stopPropagation()}>
        <header>
          <span className="room-settings-dialog__icon"><Settings2 size={20} aria-hidden="true" /></span>
          <div><h2 id="room-settings-title">{t("roomSettings")}</h2><p>{t("roomSettingsDescription")}</p></div>
          <button className="icon-button" type="button" disabled={busy} onClick={onClose} aria-label={t("close")}><X size={18} /></button>
        </header>
        <form onSubmit={(event) => void submit(event)}>
          <label>{t("roomName")}<input className="input" value={name} minLength={2} maxLength={60} required onChange={(event) => setName(event.target.value)} /></label>
          <div className="room-settings-dialog__grid">
            {selectableGameMode ? <label>{t("gameMode")}<select className="input" value={gameMode} onChange={(event) => setGameMode(event.target.value as GameMode)}><option value="classic">{t("modeClassic")}</option><option value="initial_quiz">{t("initialQuiz")}</option></select></label> : null}
            <label>{t("maxPlayers")}<input className="input" type="number" min={Math.max(2, currentMembers)} max={8} value={maxPlayers} onChange={(event) => setMaxPlayers(Number(event.target.value))} /></label>
            <label>{t("rounds")}<input className="input" type="number" min={1} max={20} value={roundsTotal} onChange={(event) => setRoundsTotal(Number(event.target.value))} /></label>
            <label>{t("roundTime")}<input className="input" type="number" min={30} max={600} step={10} value={roundSeconds} onChange={(event) => setRoundSeconds(Number(event.target.value))} /></label>
            <label>{t("category")}<select className="input" value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">{t("category_all")}</option><option value="daily">{t("category_daily")}</option><option value="food">{t("category_food")}</option><option value="animals">{t("category_animals")}</option></select></label>
          </div>
          <footer><button className="btn btn-ghost" type="button" disabled={busy} onClick={onClose}>{t("cancel")}</button><button className="btn btn-primary" type="submit" disabled={busy}>{t("saveSettings")}</button></footer>
        </form>
      </section>
    </div>
  );
}
