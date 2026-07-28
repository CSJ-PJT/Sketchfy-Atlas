import { UserRound } from "lucide-react";

export function PlayerAvatarStack({ count, max }: { count: number; max: number }) {
  const visible = Math.min(Math.max(count, 0), 4);
  return (
    <span className="player-avatar-stack" aria-label={`${count}/${max}`}>
      {Array.from({ length: visible }, (_, index) => (
        <span className="player-avatar-stack__item" key={index} aria-hidden="true">
          <UserRound size={14} />
        </span>
      ))}
      {count > visible ? <span className="player-avatar-stack__more">+{count - visible}</span> : null}
      <strong>{count}/{max}</strong>
    </span>
  );
}
