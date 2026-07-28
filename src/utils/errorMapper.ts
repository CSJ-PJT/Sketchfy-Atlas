export function mapAuthError(
  error: { message?: string | null } | null | undefined,
  t?: (key: string) => string,
): string {
  const tr = t ?? ((key: string) => key);
  const normalized = error?.message?.toLowerCase() ?? "";
  if (!normalized) return tr("serverError");
  if (normalized.includes("invalid login credentials")) return tr("errorAuth");
  if (normalized.includes("already registered")) return tr("errorDuplicateEmail");
  if (normalized.includes("rate limit") || normalized.includes("too many requests") || normalized.includes("try again later")) return tr("errorRateLimit");
  if (normalized.includes("weak_password")) return tr("errorWeakPassword");
  if (normalized.includes("email not confirmed")) return tr("errorEmailConfirm");
  if (normalized.includes("duplicate") || normalized.includes("already exists")) return tr("errorDuplicate");
  return tr("errorUnknown");
}
