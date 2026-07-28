import type { ReactNode } from "react";

type EmptyStateProps = {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
};

export function EmptyState({ icon, title, body, action }: EmptyStateProps) {
  return <div className="atlas-empty-state">
    <span className="atlas-empty-state__icon" aria-hidden="true">{icon}</span>
    <div><strong>{title}</strong><p>{body}</p></div>
    {action ? <div className="atlas-empty-state__action">{action}</div> : null}
  </div>;
}
