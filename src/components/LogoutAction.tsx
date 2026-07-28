import { LogOut } from "lucide-react";
import { useLogout } from "../hooks/useLogout";
import { useI18n } from "../lib/i18n";

export function LogoutAction({ className = "btn btn-ghost", showError = false }: { className?: string; showError?: boolean }) {
  const { t } = useI18n();
  const { logout, loggingOut, logoutError } = useLogout();

  return (
    <div className="logout-action">
      <button className={className} type="button" disabled={loggingOut} onClick={() => void logout()}>
        <LogOut size={16} />{loggingOut ? t("loggingOut") : t("logout")}
      </button>
      {showError && logoutError ? <p className="error" role="alert">{logoutError}</p> : null}
    </div>
  );
}
