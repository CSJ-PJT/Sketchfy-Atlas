export function computeRemainingSeconds(endsAtIso: string | null, nowTs = Date.now()): number {
  if (!endsAtIso) return 0;
  const remaining = Math.floor((Date.parse(endsAtIso) - nowTs) / 1000);
  return Math.max(0, remaining);
}
