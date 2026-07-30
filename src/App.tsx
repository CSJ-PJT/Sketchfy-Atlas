import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { AppLayout } from "./components/AppLayout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { useAuth } from "./hooks/authContext";
import { validateEnv } from "./lib/env";
import { useI18n } from "./lib/i18n";

const LandingPage = lazy(() => import("./features/auth/LandingPage").then((module) => ({ default: module.LandingPage })));
const LoginPage = lazy(() => import("./features/auth/LoginPage").then((module) => ({ default: module.LoginPage })));
const SignupPage = lazy(() => import("./features/auth/SignupPage").then((module) => ({ default: module.SignupPage })));
const ForgotPasswordPage = lazy(() => import("./features/auth/ForgotPasswordPage").then((module) => ({ default: module.ForgotPasswordPage })));
const UpdatePasswordPage = lazy(() => import("./features/auth/UpdatePasswordPage").then((module) => ({ default: module.UpdatePasswordPage })));
const AuthCallbackPage = lazy(() => import("./features/auth/AuthCallbackPage").then((module) => ({ default: module.AuthCallbackPage })));
const LobbyPage = lazy(() => import("./features/lobby/LobbyPage").then((module) => ({ default: module.LobbyPage })));
const HomePage = lazy(() => import("./features/home/HomePage").then((module) => ({ default: module.HomePage })));
const PlayCenterPage = lazy(() => import("./features/play/PlayCenterPage").then((module) => ({ default: module.PlayCenterPage })));
const LearnCenterPage = lazy(() => import("./features/learn/LearnCenterPage").then((module) => ({ default: module.LearnCenterPage })));
const AtlasExplorePage = lazy(() => import("./features/atlas/AtlasExplorePage").then((module) => ({ default: module.AtlasExplorePage })));
const AtlasMissionPage = lazy(() => import("./features/atlas/AtlasExplorePage").then((module) => ({ default: module.AtlasMissionPage })));
const ProfilePage = lazy(() => import("./features/profile/ProfilePage").then((module) => ({ default: module.ProfilePage })));
const RoomPage = lazy(() => import("./features/room/RoomPage").then((module) => ({ default: module.RoomPage })));
const ResultPage = lazy(() => import("./features/game/ResultPage").then((module) => ({ default: module.ResultPage })));
const SoloPracticePage = lazy(() => import("./features/practice/SoloPracticePage").then((module) => ({ default: module.SoloPracticePage })));
const LearningPage = lazy(() => import("./features/learning/LearningPage").then((module) => ({ default: module.LearningPage })));
const ChallengePage = lazy(() => import("./features/challenge/ChallengePage").then((module) => ({ default: module.ChallengePage })));
const AlbumPage = lazy(() => import("./features/album/AlbumPage").then((module) => ({ default: module.AlbumPage })));
const ListeningPage = lazy(() => import("./features/listening/ListeningPage").then((module) => ({ default: module.ListeningPage })));
const RelayPreviewPage = lazy(() => import("./features/relay/RelayPreviewPage").then((module) => ({ default: module.RelayPreviewPage })));
const MissingConfigPage = lazy(() => import("./routes/MissingConfigPage").then((module) => ({ default: module.MissingConfigPage })));
const NotFoundPage = lazy(() => import("./routes/NotFoundPage").then((module) => ({ default: module.NotFoundPage })));

export default function App() {
  const { authLoading } = useAuth();
  const { t } = useI18n();

  if (!validateEnv()) return <MissingConfigPage />;
  if (authLoading) return <div className="page-shell centered">{t("loading")}</div>;

  return (
    <Suspense fallback={<div className="page-shell centered">{t("loading")}</div>}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/update-password" element={<UpdatePasswordPage />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/lobby" element={<LobbyPage />} />
          <Route path="/home" element={<ProtectedRoute requireProfile={false}><HomePage /></ProtectedRoute>} />
          <Route path="/play" element={<ProtectedRoute requireProfile={false}><PlayCenterPage /></ProtectedRoute>} />
          <Route path="/learn" element={<ProtectedRoute requireProfile={false}><LearnCenterPage /></ProtectedRoute>} />
          <Route path="/atlas" element={<ProtectedRoute requireProfile={false}><AtlasExplorePage /></ProtectedRoute>} />
          <Route path="/atlas/:region" element={<ProtectedRoute requireProfile={false}><AtlasMissionPage /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute requireProfile={false}><ProfilePage /></ProtectedRoute>} />
          <Route path="/room/:roomId" element={<ProtectedRoute><RoomPage /></ProtectedRoute>} />
          <Route path="/practice" element={<ProtectedRoute><SoloPracticePage /></ProtectedRoute>} />
          <Route path="/learning" element={<ProtectedRoute><LearningPage /></ProtectedRoute>} />
          <Route path="/challenge" element={<ProtectedRoute><ChallengePage /></ProtectedRoute>} />
          <Route path="/result/:roomId" element={<ProtectedRoute><ResultPage /></ProtectedRoute>} />
          <Route path="/album/:roomId" element={<ProtectedRoute><AlbumPage /></ProtectedRoute>} />
          <Route path="/listen" element={<ProtectedRoute requireProfile={false}><ListeningPage /></ProtectedRoute>} />
          <Route path="/relay-preview" element={<ProtectedRoute requireProfile={false}><RelayPreviewPage /></ProtectedRoute>} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
