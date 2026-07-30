import { Bell, BookOpen, Home, LogIn, MapPinned, Palette, Search, User } from "lucide-react";
import { useLayoutEffect } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/authContext";
import { useI18n } from "../lib/i18n";
import { SketchfyLogo } from "./game/SketchfyLogo";
import { LogoutAction } from "./LogoutAction";
import { LanguageSelector } from "./LanguageSelector";
import { Avatar } from "./game/Avatar";
import { getAtlasCopy } from "../features/atlas/atlasCopy";

export function AppLayout() {
  const { user, profile } = useAuth();
  const { t, language } = useI18n();
  const atlas = (key: string) => getAtlasCopy(language, key);
  const navigate = useNavigate();
  const location = useLocation();
  const inGame = location.pathname.startsWith("/room/");
  const inResult = location.pathname.startsWith("/result/");
  const showBottomNavigation = Boolean(user) && !inGame && !inResult;
  const desktopNavClass = ({ isActive }: { isActive: boolean }) => `sketchfy-nav-link${isActive ? " is-active" : ""}`;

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
          <NavLink className={desktopNavClass} to={user ? "/home" : "/"} end><Home size={16} />{t("home")}</NavLink>
          <NavLink className={desktopNavClass} to={user ? "/play" : "/lobby"}><Palette size={16} />{user ? atlas("play") : t("lobby")}</NavLink>
          {user ? <><NavLink className={desktopNavClass} to="/learn"><BookOpen size={16} />{atlas("learn")}</NavLink><NavLink className={desktopNavClass} to="/atlas"><MapPinned size={16} />{atlas("atlas")}</NavLink><NavLink className={desktopNavClass} to="/profile"><User size={16} />{t("profile")}</NavLink></> : null}
        </nav>
        <div className="sketchfy-actions">
          <Link className="header-icon-action header-search" to={user ? "/play" : "/lobby"} aria-label={t("roomBrowser")} title={t("roomBrowser")}><Search size={18} /></Link>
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
          <NavLink to="/home"><Home size={20} />{t("home")}</NavLink>
          <NavLink to="/play"><Palette size={20} />{atlas("play")}</NavLink>
          <NavLink to="/learn"><BookOpen size={20} />{atlas("learn")}</NavLink>
          <NavLink to="/atlas"><MapPinned size={20} />{atlas("atlas")}</NavLink>
          {user ? <NavLink to="/profile"><User size={20} />{t("profile")}</NavLink> : <NavLink to="/login"><LogIn size={20} />{t("login")}</NavLink>}
        </nav>
      ) : null}
    </div>
  );
}
