import { type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../lib/i18n";
import { supabase } from "../../lib/supabase/client";
import { mapAuthError } from "../../utils/errorMapper";

export function UpdatePasswordPage() {
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      setError(t("passwordMismatch"));
      return;
    }
    const result = await supabase.auth.updateUser({ password });
    if (result.error) {
      setError(mapAuthError(result.error, t));
      return;
    }
    setError("");
    setSuccess(t("callbackReady"));
  };

  return (
    <section className="card centered">
      <h1>{t("updatePassword")}</h1>
      <form className="grid" onSubmit={submit}>
        <label className="field" htmlFor="upd-password"><span>{t("password")}</span><input id="upd-password" className="input" type="password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <label className="field" htmlFor="upd-password-confirm"><span>{t("confirmPassword")}</span><input id="upd-password-confirm" className="input" type="password" minLength={8} required value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
        <button className="btn btn-primary" type="submit">{t("updatePassword")}</button>
      </form>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {success ? <p>{success}</p> : null}
      <Link to="/login">{t("login")}</Link>
    </section>
  );
}
