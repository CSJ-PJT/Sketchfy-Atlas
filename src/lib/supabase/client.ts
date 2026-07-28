import { createClient } from "@supabase/supabase-js";
import { getEnv } from "../env";

const { url, publishableKey } = getEnv();

export const supabase = createClient(url, publishableKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 16,
    },
  },
});
