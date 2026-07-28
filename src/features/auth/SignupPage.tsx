import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase/client";
import { mapAuthError } from "../../utils/errorMapper";
import { Field } from "../../components/Field";
import { useI18n } from "../../lib/i18n";
import { AvatarPicker } from "../../components/AvatarPicker";
import { characterOptions } from "../../components/game/Avatar";
import { createProfile } from "../../lib/supabase/api";
import { useAuth } from "../../hooks/authContext";

export function SignupPage() {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const { adoptProfile } = useAuth();
  const [email, setEmail] = useState("");
  const [nickname, setNickname] = useState("");
  const [avatarSeed, setAvatarSeed] = useState<string>(characterOptions[0].id);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError("");
    setInfo("");
    setSubmitting(true);

    if (password !== confirm) {
      setError(t("passwordMismatch"));
      setSubmitting(false);
      return;
    }
    if (!agree) {
      setError(t("requiredAgreement"));
      setSubmitting(false);
      return;
    }
    if (nickname.trim().length < 2 || nickname.trim().length > 20) {
      setError(t("invalidNickname"));
      setSubmitting(false);
      return;
    }

    const redirectUrl = `${window.location.origin}/sketchfy/auth/callback`;
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        data: {
          sketchfy_nickname: nickname.trim(),
          sketchfy_avatar_seed: avatarSeed,
        },
      },
    });

    if (error) {
      setError(mapAuthError(error, t));
      setSubmitting(false);
      return;
    }

    if (data.user && data.session) {
      const profileResult = await createProfile(nickname.trim(), avatarSeed, {
        preferredLanguage: language,
        countryCode: null,
        learningLanguage: null,
        koreanLevel: null,
      });
      if (!profileResult.error && profileResult.data) {
        adoptProfile(profileResult.data);
        navigate("/lobby", { replace: true });
        setSubmitting(false);
        return;
      }
      setInfo(t("callbackReady"));
      navigate("/profile", { replace: true });
      setSubmitting(false);
      return;
    }

    setInfo(t("signupConfirmationSent"));
    setSubmitting(false);
  };

  return (
    <section className="card centered signup-card">
      <h1>{t("signup")}</h1>
      <form className="grid" onSubmit={submit}>
        <Field id="signup-nickname" label={t("nickname")} value={nickname} required onChange={setNickname} minLength={2} maxLength={20} />
        <AvatarPicker label={t("avatarSeed")} value={avatarSeed} onChange={setAvatarSeed} />
        <Field id="signup-email" label={t("email")} type="email" value={email} required onChange={setEmail} />
        <Field
          id="signup-password"
          label={t("password")}
          type="password"
          value={password}
          required
          onChange={setPassword}
          minLength={8}
        />
        <Field
          id="signup-password-confirm"
          label={t("confirmPassword")}
          type="password"
          value={confirm}
          required
          onChange={setConfirm}
          minLength={8}
        />
        <label className="field">
          <span>
            <input
              type="checkbox"
              checked={agree}
              onChange={(event) => setAgree(event.target.checked)}
            />
            {t("agreeTerms")}
          </span>
        </label>
        <button className="btn btn-primary" type="submit" disabled={submitting}>
          {submitting ? t("loading") : t("signup")}
        </button>
      </form>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {info ? <p>{info}</p> : null}
      <p>
        <Link to="/login">{t("login")}</Link>
      </p>
    </section>
  );
}
