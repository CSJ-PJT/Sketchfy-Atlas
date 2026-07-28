import { useI18n } from "../lib/i18n";

export function MissingConfigPage() {
  const { t } = useI18n();
  return (
    <section className="card centered">
      <h1>{t("serverError")}</h1>
      <p>{t("missingConfig")}</p>
      <code>VITE_SUPABASE_URL · VITE_SUPABASE_PUBLISHABLE_KEY</code>
    </section>
  );
}
