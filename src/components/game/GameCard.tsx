import { type HTMLAttributes } from "react";

export function GameCard({ children, className = "", ...rest }: HTMLAttributes<HTMLElement>) {
  return (
    <article className={`card game-card ${className}`} {...rest}>
      {children}
    </article>
  );
}

