export function AtlasGameArt({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      className={`atlas-game-art ${compact ? "compact" : ""}`}
      viewBox="0 0 640 470"
      role="img"
      aria-label="Sketchfy Atlas game preview"
    >
      <defs>
        <linearGradient id="atlas-ocean" x1="130" y1="70" x2="455" y2="395" gradientUnits="userSpaceOnUse">
          <stop stopColor="#62d8ff" />
          <stop offset="1" stopColor="#3972f4" />
        </linearGradient>
        <linearGradient id="atlas-pencil" x1="428" y1="52" x2="505" y2="120" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7c5cff" />
          <stop offset="1" stopColor="#3d2ab8" />
        </linearGradient>
        <filter id="atlas-shadow" x="-30%" y="-30%" width="160%" height="180%">
          <feDropShadow dx="0" dy="18" stdDeviation="16" floodColor="#30268c" floodOpacity=".22" />
        </filter>
      </defs>
      <path className="art-orbit" d="M88 238c42-112 418-161 492-31 67 118-184 231-405 173C25 341 18 280 88 238Z" />
      <g filter="url(#atlas-shadow)">
        <circle cx="315" cy="235" r="157" fill="url(#atlas-ocean)" />
        <path d="M178 167c33-46 76-67 113-77l29 31-14 37-46 12-9 39-38 18-32-22Z" fill="#72d892" />
        <path d="M370 104c51 19 84 52 101 91l-25 23-42-11-23 30-49-12-17-47 25-27Z" fill="#66ce84" />
        <path d="M352 271l38-27 47 21 16 43-44 57-38-18-14-37-31-12Z" fill="#63c97c" />
        <path d="M181 263l33-22 42 19 23 49-22 52-43-29-40-21Z" fill="#70d78c" />
        <g fill="none" stroke="#fff" strokeLinecap="round" opacity=".34">
          <ellipse cx="315" cy="235" rx="157" ry="65" strokeWidth="5" />
          <path d="M315 78c-55 48-76 101-76 157s21 110 76 157m0-314c55 48 76 101 76 157s-21 110-76 157" strokeWidth="4" />
        </g>
      </g>
      <g transform="rotate(38 468 122)" filter="url(#atlas-shadow)">
        <rect x="445" y="22" width="46" height="190" rx="20" fill="url(#atlas-pencil)" />
        <rect x="445" y="44" width="46" height="25" fill="#ffcc62" />
        <path d="M445 208h46l-23 55Z" fill="#ffd29a" />
        <path d="M459 241h18l-9 24Z" fill="#17143c" />
      </g>
      <g className="art-pin" transform="translate(183 266)">
        <path d="M0-44c0-31 49-31 49 0 0 22-24 51-24 51S0-22 0-44Z" fill="#ff5867" />
        <circle cx="24.5" cy="-43" r="9" fill="#fff" />
      </g>
      <g className="art-pin second" transform="translate(422 294)">
        <path d="M0-44c0-31 49-31 49 0 0 22-24 51-24 51S0-22 0-44Z" fill="#ffb431" />
        <circle cx="24.5" cy="-43" r="9" fill="#fff" />
      </g>
      <path d="M84 117c24-19 53-18 75 3M483 376c27 12 49 9 68-8" fill="none" stroke="#8d7cff" strokeWidth="7" strokeLinecap="round" strokeDasharray="8 18" opacity=".7" />
      <path d="m102 83 5 13 13 5-13 5-5 13-5-13-13-5 13-5Zm423 137 4 10 10 4-10 4-4 10-4-10-10-4 10-4Z" fill="#ffbe3e" />
    </svg>
  );
}
