type ModeIllustrationProps = {
  mode: "classic" | "korean_learning" | "korean_challenge" | "room";
  className?: string;
};

export function ModeIllustration({ mode, className = "" }: ModeIllustrationProps) {
  const accent = mode === "korean_learning" ? "#ff9f2f" : mode === "korean_challenge" ? "#25b96a" : "#5b4cf0";
  return (
    <svg className={className} viewBox="0 0 220 140" role="img" aria-label={mode} focusable="false">
      <path d="M18 104c23-34 51-51 84-51 34 0 60 15 100 52v22H18z" fill={accent} opacity=".11" />
      <circle cx="54" cy="45" r="26" fill="#fff" stroke={accent} strokeWidth="5" />
      <path d="M34 44h40M54 20c-8 9-12 17-12 25s4 17 12 25m0-50c8 9 12 17 12 25s-4 17-12 25" fill="none" stroke={accent} strokeWidth="3" strokeLinecap="round" />
      <rect x="90" y="31" width="90" height="70" rx="14" fill="#fff" stroke={accent} strokeWidth="4" />
      {mode === "korean_learning" ? (
        <>
          <path d="M114 52h31M114 67h42M114 82h24" stroke={accent} strokeWidth="6" strokeLinecap="round" />
          <path d="M163 57l20-20 9 9-20 20-13 4z" fill="#ff5a64" />
        </>
      ) : mode === "korean_challenge" ? (
        <>
          <circle cx="135" cy="66" r="23" fill="none" stroke={accent} strokeWidth="6" />
          <circle cx="135" cy="66" r="10" fill="none" stroke={accent} strokeWidth="5" />
          <path d="M135 66l42-30" stroke="#ff5a64" strokeWidth="6" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M112 82c10-31 25-42 46-33-9 5-14 12-15 22-11-4-21 0-31 11z" fill="#8fd6ff" />
          <path d="M151 80l31-42 10 8-31 42z" fill="#ff5a64" />
          <path d="M181 38l7-9 8 7-5 11z" fill="#151544" />
        </>
      )}
      <path d="M38 113c32-11 62-12 91-2 25 9 45 8 65-2" fill="none" stroke={accent} strokeWidth="5" strokeLinecap="round" opacity=".65" />
      <path d="M199 27l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM24 63l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffcf4a" />
    </svg>
  );
}
