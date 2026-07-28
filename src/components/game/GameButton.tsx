import { type ButtonHTMLAttributes } from "react";

type GameButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
  variant?: "primary" | "ghost" | "muted" | "danger";
  compact?: boolean;
};

export function GameButton({
  variant = "primary",
  compact = false,
  disabled,
  children,
  ...rest
}: GameButtonProps) {
  const variantClass =
    variant === "primary"
      ? "btn btn-primary"
      : variant === "danger"
        ? "btn btn-danger"
        : variant === "muted"
          ? "btn btn-muted"
          : "btn btn-ghost";

  return (
    <button className={`${variantClass} ${compact ? "game-btn-compact" : ""}`} disabled={disabled} {...rest}>
      {children}
    </button>
  );
}

