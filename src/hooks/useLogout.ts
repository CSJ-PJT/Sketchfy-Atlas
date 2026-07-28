import { useCallback, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { leaveRoom } from "../lib/supabase/api";
import { supabase } from "../lib/supabase/client";
import { useI18n } from "../lib/i18n";
import { useAuth } from "./authContext";

function clearStoredSupabaseSession() {
  if (!globalThis.localStorage) return;
  for (let index = globalThis.localStorage.length - 1; index >= 0; index -= 1) {
    const key = globalThis.localStorage.key(index);
    if (key?.startsWith("sb-") && key.endsWith("-auth-token")) {
      globalThis.localStorage.removeItem(key);
    }
  }
}

export function useLogout() {
  const { clearClientAuthState } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const logout = useCallback(async () => {
    if (loggingOut) return false;
    const roomMatch = location.pathname.match(/^\/room\/([0-9a-f-]+)$/i);
    if (roomMatch && !globalThis.confirm(t("logoutLeaveConfirm"))) return false;

    setLoggingOut(true);
    setLogoutError("");
    let warning = "";

    if (roomMatch) {
      const leaveResult = await leaveRoom(roomMatch[1]);
      if (leaveResult.error) warning = t("logoutLeaveWarning");
    }

    navigate("/", { replace: true });
    await supabase.removeAllChannels();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      clearStoredSupabaseSession();
      warning = t("logoutLocalFallback");
    }
    clearClientAuthState();
    setLoggingOut(false);
    setLogoutError(warning);
    return true;
  }, [clearClientAuthState, location.pathname, loggingOut, navigate, t]);

  return { logout, loggingOut, logoutError };
}
