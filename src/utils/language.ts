export const APP_LANGUAGES = ["ko", "en", "ja", "zh-CN", "es"] as const;
export type AppLanguage = (typeof APP_LANGUAGES)[number];

export function normalizeAppLanguage(value: string | null | undefined): AppLanguage | null {
  if (!value) return null;
  const normalized = value.trim().replace("_", "-").toLowerCase();
  if (normalized === "zh" || normalized.startsWith("zh-cn") || normalized.startsWith("zh-hans")) return "zh-CN";
  if (normalized.startsWith("ko")) return "ko";
  if (normalized.startsWith("en")) return "en";
  if (normalized.startsWith("ja")) return "ja";
  if (normalized.startsWith("es")) return "es";
  return null;
}

export function resolveInitialLanguage(profileLanguage?: string | null, stored?: string | null, browser?: string | null): AppLanguage {
  return normalizeAppLanguage(profileLanguage)
    ?? normalizeAppLanguage(stored)
    ?? normalizeAppLanguage(browser)
    ?? "ko";
}
