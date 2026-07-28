export function normalizeNumericInput(value: string): string {
  if (value === "") return "";
  const digits = value.replace(/\D/g, "");
  if (digits === "") return "";
  return digits.replace(/^0+(?=\d)/, "");
}

export function clampNumber(value: string, minimum: number, maximum: number, fallback: number): number {
  if (value.trim() === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(maximum, Math.max(minimum, parsed));
}

export function numericRangeError(value: string, minimum: number, maximum: number): boolean {
  if (value.trim() === "") return true;
  const parsed = Number.parseInt(value, 10);
  return !Number.isFinite(parsed) || parsed < minimum || parsed > maximum;
}
