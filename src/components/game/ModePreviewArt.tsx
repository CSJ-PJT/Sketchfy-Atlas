type ModePreviewArtProps = {
  variant: "classic" | "learning" | "challenge" | "practice";
};

/** Decorative, code-native artwork for mode cards. It deliberately contains no
 * player or score data: room participants are always rendered from live data. */
export function ModePreviewArt({ variant }: ModePreviewArtProps) {
  if (variant === "learning") {
    return (
      <svg className="mode-preview-art" viewBox="0 0 180 122" aria-hidden="true" focusable="false">
        <path d="M32 87c15-27 40-40 58-21 18-19 43-6 58 21-25-9-39-8-58 6-19-14-33-15-58-6Z" fill="#fff8de" stroke="#e79a35" strokeWidth="4" />
        <path d="M90 42v51M40 82c12-14 30-17 50 1m50-1c-12-14-30-17-50 1" fill="none" stroke="#593d93" strokeWidth="4" strokeLinecap="round" />
        <path d="m61 29 6 14 14 6-14 6-6 14-6-14-14-6 14-6Zm67-6 4 10 10 4-10 4-4 10-4-10-10-4 10-4Z" fill="#ffbd45" />
        <path d="M105 21c10-8 25-5 30 7-7 9-21 10-30 3Z" fill="#fff" stroke="#6d53d7" strokeWidth="3" />
        <text x="120" y="34" textAnchor="middle" fill="#5637a0" fontSize="15" fontWeight="800">가</text>
      </svg>
    );
  }

  if (variant === "challenge") {
    return (
      <svg className="mode-preview-art" viewBox="0 0 180 122" aria-hidden="true" focusable="false">
        <circle cx="91" cy="61" r="40" fill="#fff5f0" stroke="#ef6c69" strokeWidth="5" />
        <circle cx="91" cy="61" r="27" fill="#fff" stroke="#f39d4d" strokeWidth="5" />
        <circle cx="91" cy="61" r="13" fill="#ff6269" />
        <path d="m145 20-22 27 15 10 22-27-6-15Z" fill="#7754e8" />
        <path d="m125 47-13 17 26-8Z" fill="#ffd69b" />
        <path d="m158 22 12-12" stroke="#37306d" strokeWidth="5" strokeLinecap="round" />
        <path d="m33 30 5 12 12 5-12 5-5 12-5-12-12-5 12-5Zm15 56 4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" fill="#ffbd45" />
      </svg>
    );
  }

  if (variant === "practice") {
    return (
      <svg className="mode-preview-art" viewBox="0 0 180 122" aria-hidden="true" focusable="false">
        <rect x="37" y="19" width="106" height="83" rx="16" fill="#fff" stroke="#a57bed" strokeWidth="4" />
        <path d="M58 72c10-29 25-20 31-6 12-25 31-9 34 8" fill="none" stroke="#ff7b89" strokeWidth="6" strokeLinecap="round" />
        <path d="m116 26 23 52-11 5-23-52Z" fill="#7151d8" />
        <path d="m139 78 3 14-14-7Z" fill="#ffd49f" />
        <path d="m54 38 4 10 10 4-10 4-4 10-4-10-10-4 10-4Z" fill="#ffc54d" />
      </svg>
    );
  }

  return (
    <svg className="mode-preview-art" viewBox="0 0 180 122" aria-hidden="true" focusable="false">
      <circle cx="89" cy="65" r="40" fill="#6cd7ef" stroke="#3879d9" strokeWidth="4" />
      <path d="M57 42c13-15 29-20 42-18l8 15-12 14-20 2-5 16-16 8-12-10Zm55 42 13-13 19 7 4 17-17 10-13-7Z" fill="#72d48e" />
      <path d="M49 75c18 8 53 9 82-1M89 25c-12 23-15 52 0 80m0-80c14 23 17 54 0 80" fill="none" stroke="#fff" strokeWidth="3" opacity=".65" />
      <g transform="rotate(35 136 35)"><rect x="127" y="10" width="18" height="61" rx="8" fill="#7356e7" /><path d="M127 70h18l-9 22Z" fill="#ffd49f" /></g>
      <path d="m32 31 4 10 10 4-10 4-4 10-4-10-10-4 10-4Zm117 55 4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" fill="#ffbd45" />
    </svg>
  );
}
