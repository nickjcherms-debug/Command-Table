import { CardFoilClockProvider } from "./components/animation/cardVfx/CardFoilOverlay.tsx";
import { lazy, StrictMode, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { BrowserRouter, Routes, Route, Outlet, useSearchParams } from "react-router";

import { AppShell } from "./components/chrome/AppShell";
import { AppToast } from "./components/chrome/AppToast";
import { NativeEngineProgressOverlay } from "./components/chrome/NativeEngineProgressOverlay";
import { RouteTelemetry } from "./components/chrome/RouteTelemetry";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { HostControlTile } from "./components/chrome/HostControlTile";
import { EngineLostModal } from "./components/modal/EngineLostModal";
import { NonFatalPanicToast } from "./components/modal/NonFatalPanicToast";
import { StuckDecisionToast } from "./components/modal/StuckDecisionToast";
import { SplashScreen } from "./components/splash/SplashScreen";
import { useFeedInitialization } from "./hooks/useFeedInitialization";
import { useDesktopDeepLinks } from "./hooks/useDesktopDeepLinks";
import { useHostingSession } from "./hooks/useHostingSession";
import { canonicalizeSavedDeckNames, migrateSavedDecks } from "./services/deckMigrations";
import { useDeckLibraryAutoSync } from "./services/visualPacks/deckLibraryAutoSync";
import { ensurePreload, subscribePreload } from "./startup/preloadAssets";
import { useCardDataStore } from "./stores/cardDataStore";
import { useCloudSyncStore } from "./stores/cloudSyncStore";
import { useEffectiveOffline } from "./stores/connectivityStore";
import { MenuPage } from "./games/mtg/routes/MenuPage";
import { MemberGate } from "./components/members/MemberGate";

const GamePage = lazy(() =>
  import("./games/mtg/routes/GamePage").then((m) => ({ default: m.GamePage })),
);
const GameSetupPage = lazy(() =>
  import("./games/mtg/routes/GameSetupPage").then((m) => ({ default: m.GameSetupPage })),
);
const MultiplayerPage = lazy(() => import("./games/mtg/routes/MultiplayerPage").then((m) => ({ default: m.MultiplayerPage })));
const DeckBuilderPage = lazy(() => import("./games/mtg/routes/DeckBuilderPage").then((m) => ({ default: m.DeckBuilderPage })));
const MyDecksPage = lazy(() => import("./games/mtg/routes/MyDecksPage").then((m) => ({ default: m.MyDecksPage })));
const CoveragePage = lazy(() => import("./games/mtg/routes/CoveragePage").then((m) => ({ default: m.CoveragePage })));
const DraftLandingPage = lazy(() => import("./games/mtg/routes/DraftLandingPage").then((m) => ({ default: m.DraftLandingPage })));
const DraftPage = lazy(() => import("./games/mtg/routes/DraftPage").then((m) => ({ default: m.DraftPage })));
const DraftPodPage = lazy(() => import("./games/mtg/routes/DraftPodPage").then((m) => ({ default: m.DraftPodPage })));
const DraftSpectatorPage = lazy(() =>
  import("./games/mtg/routes/DraftSpectatorPage").then((m) => ({ default: m.DraftSpectatorPage })),
);
const ReplayPage = lazy(() => import("./games/mtg/routes/ReplayPage").then((m) => ({ default: m.ReplayPage })));
const OpenDesktopPage = lazy(() => import("./platform/routes/OpenDesktopPage").then((m) => ({ default: m.OpenDesktopPage })));
const TournamentLandingPage = lazy(() => import("./games/mtg/routes/TournamentLandingPage").then((m) => ({ default: m.TournamentLandingPage })));
const HubPage = lazy(() => import("./platform/routes/HubPage").then((m) => ({ default: m.HubPage })));
const DigimonPage = lazy(() => import("./games/digimon/routes/DigimonPage").then((m) => ({ default: m.DigimonPage })));
const OnePiecePage = lazy(() => import("./games/onepiece/routes/OnePiecePage").then((m) => ({ default: m.OnePiecePage })));
const DigimonDecksPage = lazy(() => import("./games/digimon/routes/DigimonDecksPage").then((m) => ({ default: m.DigimonDecksPage })));
const LorcanaPage = lazy(() => import("./games/lorcana/routes/LorcanaPage").then((m) => ({ default: m.LorcanaPage })));
const AdminPage = lazy(() => import("./platform/routes/AdminPage").then((m) => ({ default: m.AdminPage })));
const TournamentPage = lazy(() => import("./games/mtg/routes/TournamentPage").then((m) => ({ default: m.TournamentPage })));

function DevStrict({ children }: { children: ReactNode }) {
  if (!import.meta.env.DEV) return children;
  return <StrictMode>{children}</StrictMode>;
}

function GamePresentationLayout() {
  return <CardFoilClockProvider><Outlet /></CardFoilClockProvider>;
}

function GameRouteElement() {
  const [searchParams] = useSearchParams();
  const mode = searchParams.get("mode");
  const isP2PGame = mode === "p2p-host" || mode === "p2p-join";

  if (isP2PGame) return <GamePage />;
  return (
    <DevStrict>
      <GamePage />
    </DevStrict>
  );
}

export function App() {
  return (
    <BrowserRouter useTransitions={false}>
      <AppContent />
    </BrowserRouter>
  );
}

function AppContent() {
  const effectiveOffline = useEffectiveOffline();
  const feedInitializationReady = useFeedInitialization(effectiveOffline);
  useHostingSession();
  useDesktopDeepLinks();

  // One-shot localStorage migrations. Must run before cloud-sync init so the
  // first sync sees the canonical (repaired) deck shapes and doesn't push a
  // tab full of "changed" decks that are byte-identical after repair.
  useEffect(() => {
    migrateSavedDecks();
  }, []);

  const cardDataStatus = useCardDataStore((s) => s.status);
  useEffect(() => {
    if (cardDataStatus !== "ready") return;
    void canonicalizeSavedDeckNames().catch(() => {/* best-effort; saved names still resolve */});
  }, [cardDataStatus]);

  // Connectivity policy is the sole lifecycle authority. Offline mode keeps
  // local dirty observation alive through pause(); only online generations own
  // a cleanup function.
  useEffect(() => {
    if (effectiveOffline) {
      useCloudSyncStore.getState().pause();
      return;
    }
    return useCloudSyncStore.getState().init();
  }, [effectiveOffline]);

  useDeckLibraryAutoSync(effectiveOffline, feedInitializationReady);

  const [showSplash, setShowSplash] = useState(true);
  const [progress, setProgress] = useState(0);
  const [loadLabel, setLoadLabel] = useState("Loading...");

  // Run startup preload for shell-safe assets only.
  useEffect(() => {
    if (!showSplash) return;

    const unsub = subscribePreload((p) => {
      setProgress(p.percent);
      if (p.phase === "audio") setLoadLabel("Loading audio...");
      else setLoadLabel("Ready");
    });
    ensurePreload();
    return unsub;
  }, [showSplash]);

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <RouteTelemetry />
      {showSplash && (
        <SplashScreen progress={progress} onComplete={handleSplashComplete} label={loadLabel} />
      )}
      <ErrorBoundary>
      <MemberGate>
      <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-500 border-t-white" /></div>}>
        <Routes>
          {/* Modern app shell (rail + tab bar + single scene) wraps every
              out-of-match surface; /game/:id stays full-screen outside it. */}
          <Route element={<AppShell />}>
            <Route path="/mtg" element={<DevStrict><MenuPage /></DevStrict>} />
            <Route path="/setup" element={<DevStrict><GameSetupPage /></DevStrict>} />
            <Route path="/multiplayer" element={<DevStrict><MultiplayerPage /></DevStrict>} />
            <Route path="/my-decks" element={<DevStrict><MyDecksPage /></DevStrict>} />
            <Route path="/deck-builder" element={<DevStrict><DeckBuilderPage /></DevStrict>} />
            <Route path="/coverage" element={<DevStrict><CoveragePage /></DevStrict>} />
            <Route path="/draft" element={<DevStrict><DraftLandingPage /></DevStrict>} />
            <Route path="/draft/quick" element={<DevStrict><DraftPage /></DevStrict>} />
            <Route path="/tournament" element={<DevStrict><TournamentLandingPage /></DevStrict>} />
            <Route path="/tournament/:code" element={<DevStrict><TournamentPage /></DevStrict>} />
            <Route path="/draft-pod" element={<DraftPodPage />} />
            <Route path="/draft-spectator" element={<DraftSpectatorPage />} />
          </Route>
          {/* The hub and member admin are full-screen pages of their own. */}
          <Route path="/" element={<DevStrict><HubPage /></DevStrict>} />
          <Route path="/digimon" element={<DevStrict><DigimonPage /></DevStrict>} />
          <Route path="/onepiece" element={<DevStrict><OnePiecePage /></DevStrict>} />
          <Route path="/digimon/decks" element={<DevStrict><DigimonDecksPage /></DevStrict>} />
          <Route path="/lorcana" element={<DevStrict><LorcanaPage /></DevStrict>} />
          <Route path="/admin" element={<DevStrict><AdminPage /></DevStrict>} />
          <Route element={<GamePresentationLayout />}>
            <Route path="/game/:id" element={<GameRouteElement />} />
            <Route path="/replay" element={<ReplayPage />} />
          </Route>
          <Route path="/open-desktop" element={<OpenDesktopPage />} />
        </Routes>
      </Suspense>
      </MemberGate>
      </ErrorBoundary>
      <HostControlTile />
      <AppToast />
      <NativeEngineProgressOverlay />
      <EngineLostModal />
      <NonFatalPanicToast />
      <StuckDecisionToast />
    </div>
  );
}
