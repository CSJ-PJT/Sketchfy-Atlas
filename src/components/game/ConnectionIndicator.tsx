type ConnectionIndicatorProps = {
  label: string;
  online?: boolean;
};

export function ConnectionIndicator({ label, online }: ConnectionIndicatorProps) {
  return (
    <span className={`connection-pill ${online ? "online" : "offline"}`}>
      <span aria-hidden="true">{online ? "¡Ü" : "¡Û"}</span>
      <span>{label}</span>
    </span>
  );
}
