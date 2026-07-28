import { useAuth as useAuthInternal } from "./authContext";
import { supabase } from "../lib/supabase/client";

export function useAuth() {
  return useAuthInternal();
}

export async function signOut() {
  return supabase.auth.signOut({ scope: "local" });
}
