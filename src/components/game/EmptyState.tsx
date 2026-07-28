type EmptyStateProps = {
  title: string;
  description?: string;
};

export function EmptyState({ title, description }: EmptyStateProps) {
  return (
    <div className="status-card">
      <p>{title}</p>
      {description ? <p className="muted">{description}</p> : null}
    </div>
  );
}

