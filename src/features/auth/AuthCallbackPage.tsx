import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase/client";
import { getMyProfile } from "../../lib/supabase/api";
import { useI18n } from "../../lib/i18n";

type CallbackStep = "processing" | "success" | "error";

type CallbackState = {
  step: CallbackStep;
  title: string;
  message: string;
  actionLabel: string;
  actionUrl: string;
};

type CallbackKind = "signup" | "recovery" | "other";

const detectKind = (type: string | null): CallbackKind => {
  if (!type) {
    return "other";
  }

  if (type === "recovery") {
    return "recovery";
  }

  if (type === "signup" || type === "magiclink") {
    return "signup";
  }

  return "other";
};

export function AuthCallbackPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useI18n();
  const query = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const isOciEnvironment = useMemo(() => {
    if (typeof window === "undefined") {
      return false;
    }

    const host = window.location.hostname;
    const path = window.location.pathname || "";
    return host === "161.33.17.84" || host.includes("161.33.17.84") || path.includes("/sketchfy/");
  }, []);

  const [state, setState] = useState<CallbackState>({
    step: "processing",
    title: t("callbackReadyTitle"),
    message: t("callbackProcessing"),
    actionLabel: t("goLogin"),
    actionUrl: "/login",
  });

  useEffect(() => {
    const run = async () => {
      const message = query.get("error_description");
      if (message) {
        setState({
          step: "error",
          title: t("callbackErrorTitle"),
          message,
          actionLabel: t("goLogin"),
          actionUrl: "/login",
        });
        return;
      }

      const code = query.get("code");
      if (!code) {
        setState({
          step: "error",
          title: t("callbackErrorTitle"),
          message: t("callbackMissingCode"),
          actionLabel: t("goLogin"),
          actionUrl: "/login",
        });
        return;
      }

      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        setState({
          step: "error",
          title: t("callbackErrorTitle"),
          message: error.message,
          actionLabel: t("goLogin"),
          actionUrl: "/login",
        });
        return;
      }

      const kind = detectKind(query.get("type"));
      const isRecovery = kind === "recovery";
      const isSignup = kind === "signup";
      const completionMessage = isRecovery
        ? t("callbackRecoveryComplete")
        : isSignup
          ? t("callbackSignupComplete")
          : t("callbackCompleteBody");

      const profileResult = await getMyProfile();
      const destination = profileResult.data ? "/lobby" : "/profile";
      setState({
        step: "success",
        title: t("callbackCompleteTitle"),
        message: isSignup ? t("callbackSignupReady") : completionMessage,
        actionLabel: isRecovery ? t("goUpdatePassword") : profileResult.data ? t("goLobby") : t("completeProfile"),
        actionUrl: isRecovery ? "/update-password" : destination,
      });

      if (data?.session?.user && !isRecovery && query.get("next")) {
        setState((prev) => ({
          ...prev,
          actionLabel: t("goLobby"),
          actionUrl: query.get("next") ?? "/lobby",
        }));
      }
    };

    void run();
  }, [query, t]);

  return (
    <section className="card centered auth-callback-panel">
      <p className="badge">{isOciEnvironment ? t("callbackEnvironmentOci") : t("callbackEnvironmentLocal")}</p>
      <h1>{state.title}</h1>
      <p className="status-card">{state.message}</p>
      <p>{isOciEnvironment ? t("callbackOciDoneHint") : t("callbackLocalDoneHint")}</p>

      <div className="auth-actions">
        <button className="btn btn-primary" onClick={() => navigate(state.actionUrl)}>
          {state.actionLabel}
        </button>
        <Link className="btn" to="/login">
          {t("goLogin")}
        </Link>
        {state.step === "error" ? (
          <button className="btn btn-muted" onClick={() => navigate("/signup")}>
            {t("signup")}
          </button>
        ) : null}
      </div>

      {state.step === "error" ? <p className="error">{state.message}</p> : null}
    </section>
  );
}
