import { type FormEvent, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase/client";
import { mapAuthError } from "../../utils/errorMapper";
import { Field } from "../../components/Field";
import { useI18n } from "../../lib/i18n";

type RedirectState = {
  from?: {
    pathname?: string;
    search?: string;
  };
  restoreLobbyAction?: unknown;
};

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as RedirectState)?.from;
  const state = location.state as RedirectState | undefined;
  const next = from?.pathname ? `${from.pathname}${from.search ?? ""}` : "/lobby";
  const { t } = useI18n();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError("");

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(mapAuthError(error, t));
      setLoading(false);
      return;
    }

      navigate(next, {
        replace: true,
        state: state?.restoreLobbyAction ? { restoreLobbyAction: state.restoreLobbyAction } : undefined,
      });
  };

  return (
    <section className="card centered">
      <p className="badge">Sketchfy Atlas</p>
      <h1>{t("login")}</h1>
      <form className="grid" onSubmit={submit}>
        <Field id="login-email" label={t("email")} type="email" value={email} required onChange={setEmail} autoComplete="email" />
        <label className="field" htmlFor="login-password">
          <span>{t("password")}</span>
          <div className="row">
            <input
              id="login-password"
              className="input"
              type={showPassword ? "text" : "password"}
              value={password}
              minLength={8}
              required
              onChange={(event) => setPassword(event.target.value)}
            />
            <button type="button" className="btn" onClick={() => setShowPassword((prev) => !prev)}>
              {showPassword ? t("hidePassword") : t("showPassword")}
            </button>
          </div>
        </label>
        <button className="btn btn-primary" type="submit" disabled={loading}>
          {t("login")}
        </button>
      </form>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <p>
        <Link to="/forgot-password">{t("forgotPassword")}</Link>
      </p>
      <p>
        <Link to="/signup">{t("signup")}</Link>
      </p>
      <Link className="btn btn-ghost" to="/lobby">{t("browseAsVisitor")}</Link>
    </section>
  );
}
