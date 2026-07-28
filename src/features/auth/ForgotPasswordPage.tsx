import { type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../lib/i18n";
import { supabase } from "../../lib/supabase/client";
import { mapAuthError } from "../../utils/errorMapper";

export function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/sketchfy/update-password`,
    });
    if (result.error) {
      setError(mapAuthError(result.error, t));
      return;
    }
    setError("");
    setMessage(t("forgotInfo"));
  };

  return (
    <section className="card centered">
      <h1>{t("forgotPassword")}</h1>
      <form className="grid" onSubmit={submit}>
        <label className="field" htmlFor="forgot-email">
          <span>{t("email")}</span>
          <input id="forgot-email" className="input" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <button className="btn btn-primary" type="submit">{t("forgotPassword")}</button>
      </form>
      {message ? <p>{message}</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <Link to="/login">{t("login")}</Link>
    </section>
  );
}
