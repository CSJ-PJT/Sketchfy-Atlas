type StatusType = "waiting" | "playing" | "finished" | "closed" | "success" | "muted" | string;

type StatusBadgeProps = {
  label: string;
  type?: StatusType;
};

export function StatusBadge({ label, type = "muted" }: StatusBadgeProps) {
  const className =
    type === "waiting" || type === "success" ? "status-badge status-success" : type === "playing" ? "status-badge status-play" : "status-badge status-muted";

  return <span className={className}>{label}</span>;
}

