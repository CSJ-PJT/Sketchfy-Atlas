type SketchfyLogoProps = {
  className?: string;
  size?: number;
  variant?: "symbol" | "full";
};

export function SketchfyLogo({ className = "", size = 28, variant = "symbol" }: SketchfyLogoProps) {
  const dimension = `${size}px`;
  return (
    <span className={`sketchfy-logo sketchfy-logo--${variant} ${className}`} aria-label="Sketchfy Atlas">
      <svg
        width={dimension}
        height={dimension}
        viewBox="0 0 120 120"
        fill="none"
        role="img"
        focusable="false"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="sk-logo-sky" x1="18" y1="5" x2="102" y2="106" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#5b4cf0" />
            <stop offset="45%" stopColor="#3c7cff" />
            <stop offset="100%" stopColor="#ff9f2f" />
          </linearGradient>
          <linearGradient id="sk-logo-pencil" x1="72" y1="28" x2="98" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ff5a64" />
            <stop offset="100%" stopColor="#ff9f2f" />
          </linearGradient>
        </defs>
        <circle cx="54" cy="63" r="38" fill="url(#sk-logo-sky)" />
        <path d="M17 63h74M54 25c-13 13-20 25-20 38s7 26 20 38m0-76c13 13 20 25 20 38s-7 26-20 38" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".9" />
        <path d="M22 47c18 7 40 7 64 0M22 80c18-7 40-7 64 0" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".75" />
        <g transform="rotate(40 87 54)">
          <rect x="78" y="15" width="18" height="70" rx="7" fill="url(#sk-logo-pencil)" />
          <path d="M78 28h18" stroke="#fff" strokeWidth="5" />
          <path d="M78 85h18l-9 17z" fill="#ffcf8f" />
          <path d="M84 96h6l-3 7z" fill="#151544" />
        </g>
        <path d="M103 17l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM20 12l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffcf4a" />
      </svg>
      {variant === "full" ? (
        <span className="sketchfy-logo__wordmark">
          <strong>Sketchfy</strong>
          <span>Atlas</span>
        </span>
      ) : null}
    </span>
  );
}
