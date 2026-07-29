import { Bell, Home, LogIn, Palette, Search, User } from "lucide-react";
import { useLayoutEffect } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/authContext";
import { useI18n } from "../lib/i18n";
import { SketchfyLogo } from "./game/SketchfyLogo";
import { LogoutAction } from "./LogoutAction";
import { LanguageSelector } from "./LanguageSelector";
import { Avatar } from "./game/Avatar";

export function AppLayout() {
  const { user, profile } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const inGame = location.pathname.startsWith("/room/");
  const inResult = location.pathname.startsWith("/result/");
  const showBottomNavigation = Boolean(user) && (location.pathname === "/lobby" || location.pathname === "/profile");

  // Mobile browsers restore the previous document scroll position when the
  // room route opens. A game board owns the full visual viewport, so restoring
  // a lobby scroll offset can hide its HUD (including the Drawer prompt).
  useLayoutEffect(() => {
    if (inGame) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [inGame]);

  return (
    <div className={`page-shell game-root ${inGame ? "is-game-route" : ""}`}>
      {!inGame ? <header className="sketchfy-header portal-header">
        <Link to="/" className="sketchfy-brand" aria-label="Sketchfy Atlas">
          <SketchfyLogo size={40} variant="full" />
        </Link>
        <nav className="sketchfy-nav" aria-label={t("navigation")}>
          <NavLink to="/" end><Home size={16} />{t("home")}</NavLink>
          <NavLink to="/lobby"><Palette size={16} />{t("lobby")}</NavLink>
          {user ? <NavLink to="/profile"><User size={16} />{t("profile")}</NavLink> : null}
        </nav>
        <div className="sketchfy-actions">
          <Link className="header-icon-action header-search" to="/lobby" aria-label={t("roomBrowser")} title={t("roomBrowser")}><Search size={18} /></Link>
          <LanguageSelector compact />
          {user ? (
            <>
              <span className="header-alpha-status" title={t("comingSoon")}><Bell size={17} /><small>{t("comingSoon")}</small></span>
              <Link className="header-profile" to="/profile" aria-label={t("profile")}>
                <Avatar seed={profile?.avatar_seed ?? user.id} size={34} label={profile?.nickname?.slice(0, 2) ?? "?"} />
                <span className="sketchfy-badge">{profile?.nickname ?? t("profileIncomplete")}</span>
              </Link>
              <LogoutAction />
            </>
          ) : (
            <button className="btn btn-primary" type="button" onClick={() => navigate("/login")}>
              <LogIn size={15} />{t("login")}
            </button>
          )}
        </div>
      </header> : null}
      <main className="game-main"><Outlet /></main>
      {showBottomNavigation && !inResult ? (
        <nav className="sketchfy-mobile-nav">
          <NavLink to="/" end><Home size={20} />{t("home")}</NavLink>
          <NavLink to="/lobby"><Palette size={20} />{t("lobby")}</NavLink>
          {user ? <NavLink to="/profile"><User size={20} />{t("profile")}</NavLink> : <NavLink to="/login"><LogIn size={20} />{t("login")}</NavLink>}
        </nav>
      ) : null}
    </div>
  );
}
