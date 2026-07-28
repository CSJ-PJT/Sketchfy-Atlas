import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/authContext";
import { useI18n } from "../lib/i18n";

export function ProtectedRoute({
  children,
  requireProfile = true,
}: {
  children: ReactNode;
  requireProfile?: boolean;
}) {
  const { user, state, loading } = useAuth();
  const location = useLocation();
  const { t } = useI18n();

  if (loading) {
    return <div className="status-card">{t("loading")}</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (requireProfile && state === "authenticatedWithoutProfile") {
    return <Navigate to="/profile" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}
