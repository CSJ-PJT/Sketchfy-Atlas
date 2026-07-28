import { Link } from "react-router-dom";
import { useI18n } from "../lib/i18n";

export function NotFoundPage() {
  const { t } = useI18n();

  return (
    <section className="card centered">
      <h1>404</h1>
      <p>{t("notFound")}</p>
      <Link to="/">{t("home")}</Link>
    </section>
  );
}
