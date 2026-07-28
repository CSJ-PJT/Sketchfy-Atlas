import type { ReactNode } from "react";

type ErrorStateProps = {
  title: string;
  description?: string;
  action?: ReactNode;
};

export function ErrorState({ title, description, action }: ErrorStateProps) {
  return (
    <div className="status-card">
      <p>{title}</p>
      {description ? <p className="error">{description}</p> : null}
      {action ? <div className="row" style={{ marginTop: "0.4rem" }}>{action}</div> : null}
    </div>
  );
}
