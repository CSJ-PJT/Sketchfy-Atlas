export function getEnv() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  return {
    url: url?.trim() ?? "",
    publishableKey: publishableKey?.trim() ?? "",
  };
}

export function validateEnv(): boolean {
  const { url, publishableKey } = getEnv();
  return url.length > 0 && publishableKey.length > 0;
}

export const SUPABASE_ENV_ERROR_MESSAGE = "Sketchfy Atlas needs connection configuration.";
