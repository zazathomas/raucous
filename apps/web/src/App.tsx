import { Loader2 } from "lucide-react";
import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";

import { ErrorBoundary } from "./components/ErrorBoundary";
import { ClubAuthProvider } from "./context/ClubAuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { unlockAudio } from "./lib/sound";
import { HomePage } from "./pages/HomePage";

const JoinPage = lazy(() => import("./pages/JoinPage").then((m) => ({ default: m.JoinPage })));
const RoomPage = lazy(() => import("./pages/RoomPage").then((m) => ({ default: m.RoomPage })));
const StagePage = lazy(() => import("./pages/StagePage").then((m) => ({ default: m.StagePage })));
const TvPage = lazy(() => import("./pages/TvPage").then((m) => ({ default: m.TvPage })));
const TvLinkPage = lazy(() =>
  import("./pages/TvLinkPage").then((m) => ({ default: m.TvLinkPage })),
);

function RouteLoadingCard() {
  return (
    <div className="bg-tabletop flex min-h-dvh items-center justify-center px-4">
      <div
        role="status"
        aria-live="polite"
        className="animate-pop flex items-center gap-3 rounded-2xl border border-line bg-cream px-5 py-4 shadow-[0_2px_0_rgba(30,24,20,0.06),0_8px_20px_rgba(30,24,20,0.05)]"
      >
        <Loader2 className="h-[18px] w-[18px] animate-spin text-terracotta" aria-hidden="true" />
        <span className="text-sm font-semibold text-stone">Setting the table…</span>
      </div>
    </div>
  );
}

function AppRoutes() {
  const location = useLocation();

  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<RouteLoadingCard />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/tv" element={<TvPage />} />
          <Route path="/tv/link" element={<TvLinkPage />} />
          <Route path="/tv/link/:tvCode" element={<TvLinkPage />} />
          <Route path="/join" element={<JoinPage />} />
          <Route path="/join/:code" element={<JoinPage />} />
          <Route path="/room/:code" element={<RoomPage />} />
          <Route path="/room/:code/stage" element={<StagePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export function App() {
  useEffect(() => {
    // Unlock audio on the first user gesture so server sound cues can play later.
    const handleGesture = () => {
      unlockAudio();
    };
    window.addEventListener("pointerdown", handleGesture, { once: true, passive: true });
    window.addEventListener("keydown", handleGesture, { once: true });
    return () => {
      window.removeEventListener("pointerdown", handleGesture);
      window.removeEventListener("keydown", handleGesture);
    };
  }, []);

  return (
    <ThemeProvider>
      <ClubAuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </ClubAuthProvider>
    </ThemeProvider>
  );
}

export default App;
