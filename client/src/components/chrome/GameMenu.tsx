import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";

import { ConnectionDot } from "../multiplayer/ConnectionDot.tsx";
import { EngineModeBadge } from "./EngineModeBadge.tsx";
import { FullscreenButton } from "./FullscreenButton.tsx";
import { VolumeControl } from "./VolumeControl.tsx";
import { clearGame } from "../../stores/gameStore.ts";
import { useDraftStore } from "../../stores/draftStore.ts";
import { useMultiplayerDraftStore } from "../../stores/multiplayerDraftStore.ts";
<<<<<<< ours
import { type GameMenuTab, useUiStore } from "../../stores/uiStore.ts";
import { useConcedeHandler } from "../../hooks/useConcedeHandler.ts";
=======
import { useUiStore } from "../../stores/uiStore.ts";
import { displayedBuildHash } from "../../services/buildInfo.ts";
import { useCardDataMeta } from "../../hooks/useCardDataMeta.ts";
import { useExitAfterConcede, useConcedeHandler } from "../../hooks/useConcedeHandler.ts";
>>>>>>> theirs
import type { ResolvedMultiplayerBoardLayout } from "../../stores/preferencesStore.ts";

/**
 * Who a rollback request is addressed to. A string union rather than a boolean
 * because the axis is *who the audience is*, not a yes/no: at a table the
 * request is a proposal every other human votes on; solo vs. AI there is nobody
 * to ask and it is simply an undo. Only the label differs — the wire request is
 * the same either way.
 */
export type TakebackAudience = "table" | "solo";

interface GameMenuProps {
  gameId: string;
  /** Offers the "Show AI Hand" toggle: an AI game whose transport can honor it. */
  isAiMode: boolean;
  isOnlineMode: boolean;
  showAiHand: boolean;
  onToggleAiHand: () => void;
  logPanelOpen: boolean;
  onToggleGameLog: () => void;
  /** The currently displayed layout, already resolved from the raw preference. */
  multiplayerBoardLayout?: ResolvedMultiplayerBoardLayout;
  /** The board shows every opponent's seat side by side, with a header under this button. */
  splitBoardActive?: boolean;
  onToggleMultiplayerBoardLayout?: () => void;
  showMultiplayerSplitLayoutNudge?: boolean;
  onTryMultiplayerSplitLayout?: () => void;
  onDismissMultiplayerSplitLayoutNudge?: () => void;
  onSettingsClick: () => void;
  /** Optional shared authority for the persistent hamburger launcher. */
  menuTriggerRef?: RefObject<HTMLButtonElement | null>;
  onHelpClick: () => void;
  onConcede?: () => void;
  /** This client only watches the game: it has no seat to concede. */
  watching?: boolean;
  /** The game has ended. The menu stays open for the log and the replay
   *  export, but offers no way out of a live game: no Concede, since there is
   *  nothing left to concede, and no draft exit, since a live draft exit
   *  records a loss or leaves the pod. The results screen's own exits wait
   *  until the real result has been recorded. */
  gameOver?: boolean;
  /** GH #1507: ask every other human player to approve rolling the game
   * back to the state before this player's last action. Online-only. */
  onRequestTakeback?: () => void;
  /** Label axis for the entry above. Defaults to `"table"`, which is the
   *  pre-existing wording. */
  takebackAudience?: TakebackAudience;
  /** Show the always-visible Sandbox Tools button. Gated by the caller to
   *  game modes where debug actions actually work (vs-AI, local, or a
   *  multiplayer sandbox). */
  showSandboxTools?: boolean;
  onSandboxToolsClick?: () => void;
  /** Toggles Click Mode directly. Present only where debug actions apply —
   *  the prop's presence is the authority (GamePage decides). */
  debugInteractionMode?: boolean;
  onToggleDebugInteractionMode?: () => void;
  debugClickModeButtonVisible?: boolean;
  onToggleDebugClickModeButtonVisible?: () => void;
  /** Offer card reporting: the report flag beside the menu button and the
   *  Tools entry. Gated by the caller to live, participating (non-spectate)
   *  games. */
  showReportCard?: boolean;
  /** Start reporting a card (pick mode). The flag button calls it too, and
   *  ends pick mode instead while it is on. */
  onReportCardClick?: () => void;
}

export function GameMenu({
  gameId,
  isAiMode,
  isOnlineMode,
  showAiHand,
  onToggleAiHand,
  logPanelOpen,
  onToggleGameLog,
  multiplayerBoardLayout,
  splitBoardActive = false,
  onToggleMultiplayerBoardLayout,
  showMultiplayerSplitLayoutNudge = false,
  onTryMultiplayerSplitLayout,
  onDismissMultiplayerSplitLayoutNudge,
  onSettingsClick,
  menuTriggerRef,
  onHelpClick,
  onConcede,
  watching = false,
  gameOver = false,
  onRequestTakeback,
  takebackAudience = "table",
  showSandboxTools,
  onSandboxToolsClick,
  debugInteractionMode = false,
  onToggleDebugInteractionMode,
  debugClickModeButtonVisible = false,
  onToggleDebugClickModeButtonVisible,
  showReportCard,
  onReportCardClick,
}: GameMenuProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // In the UI store rather than local state so page chrome painted above the
  // board (the game-over review banner) can step out of the drawer's way.
  const open = useUiStore((s) => s.gameMenuOpen);
  const setOpen = useUiStore((s) => s.setGameMenuOpen);
  const selectedTab = useUiStore((s) => s.gameMenuTab);
  const setSelectedTab = useUiStore((s) => s.setGameMenuTab);
  const reportPicking = useUiStore((s) => s.cardReportPicking);
  const cancelReportPick = useUiStore((s) => s.cancelCardReportPick);
  // A drawer left open must not outlive this game page.
  useEffect(() => () => setOpen(false), [setOpen]);
  const menuRef = useRef<HTMLDivElement>(null);
  const ownedMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const resolvedMenuTriggerRef = menuTriggerRef ?? ownedMenuTriggerRef;
  const tabIdBase = useId();
  const isDraft = searchParams.get("source") === "draft" && !!searchParams.get("draftId");
  const isDraftPodMatch = searchParams.get("mode") === "draft-match";
  const showLayoutToggle = !!multiplayerBoardLayout && !!onToggleMultiplayerBoardLayout;
  const showLayoutNudge = showMultiplayerSplitLayoutNudge &&
    !!onTryMultiplayerSplitLayout && !!onDismissMultiplayerSplitLayoutNudge;
  const showView = showLayoutToggle || showLayoutNudge;
  const boardLayoutToggleLabel = multiplayerBoardLayout === "split"
    ? t("gameMenu.boardLayoutSplit")
    : t("gameMenu.boardLayoutLegacy");
  const boardLayoutToggleTitle = multiplayerBoardLayout === "split"
    ? t("gameMenu.switchToLegacyView")
    : t("gameMenu.switchToSplitView");

  const exitAfterConcede = useExitAfterConcede(gameId);
  const handleConcede = useConcedeHandler({
    gameId,
    isOnlineMode,
    isDraft,
    isDraftPodMatch,
    onConcede,
  });

  const openSurfaceFromMenu = (openSurface: () => void) => {
    // The selected drawer item unmounts as the drawer closes. Move focus to
    // its stable launcher first so the surface can capture a durable return
    // target rather than <body> during the same React commit.
    resolvedMenuTriggerRef.current?.focus();
    setOpen(false);
    openSurface();
  };

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      resolvedMenuTriggerRef.current?.focus();
      setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, setOpen, resolvedMenuTriggerRef]);

  const reportOffered = Boolean(showReportCard && onReportCardClick);
  const sandboxOffered = Boolean(
    (showSandboxTools && onSandboxToolsClick) ||
      onToggleDebugInteractionMode ||
      onToggleDebugClickModeButtonVisible,
  );
  // A section with nothing in it gets no tab (Tools, for a spectator).
  const tabs: GameMenuTab[] = reportOffered || sandboxOffered
    ? ["view", "tools", "game"]
    : ["view", "game"];
  const activeTab: GameMenuTab = tabs.includes(selectedTab) ? selectedTab : "game";
  const tabLabel: Record<GameMenuTab, string> = {
    view: t("gameMenu.sections.view"),
    tools: t("gameMenu.sections.tools"),
    game: t("gameMenu.sections.game"),
  };

  const handleTabKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    // WAI-ARIA tabs: arrows move between tabs, Home/End jump to the ends.
    const index = tabs.indexOf(activeTab);
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next == null) return;
    e.preventDefault();
    setSelectedTab(tabs[next]);
    document.getElementById(`${tabIdBase}-tab-${tabs[next]}`)?.focus();
  };

  const offerConcede = !gameOver;
  // A finished draft game leaves through the results screen, whose exit waits
  // for the real result to be recorded.
  const offerExit = !(gameOver && (isDraft || isDraftPodMatch));

  const leaveGame = () => {
    setOpen(false);
    if (isDraft) {
      useDraftStore.getState().recordMatchResult(gameId, "loss").then(() => {
        clearGame(gameId);
        navigate("/draft/quick?resume=1");
      });
    } else if (isDraftPodMatch) {
      // One of THREE exits from a `draft-match` game — this drawer entry,
      // `GamePage`'s game-over button, and Concede — and all three ask the
      // same question, so all three ask `endCommanderSession`. It owns the
      // answer and the reasoning: a pairwise pod match is mid-tournament and
      // must survive being left, a Commander launch is the pod's last act and
      // must not. Do not re-inline the condition here; a second copy of that
      // rationale is how the two drift apart.
      //
      // This entry is reachable for the whole live game, so it is the
      // likeliest of the three routes. Once the game is over it is hidden,
      // and the game-over button is the way out.
      //
      // `finally`, not `then` — a teardown that rejects must not strand the
      // player in a game they have left.
      void useMultiplayerDraftStore
        .getState()
        .endCommanderSession()
        .finally(() => navigate("/draft-pod"));
    } else {
      navigate("/");
    }
  };

  return (
    <div
      ref={menuRef}
      data-game-menu-anchor
      /* Row: the menu button, the report flag, then the engine badge. The
         drawer is fixed to the viewport's left edge, outside this row's flow. */
      className="fixed z-40 flex items-center gap-2"
      style={{
        // Fixed, so the board grid's rail padding does not apply — the
        // left-dock log offset has to be added here, mirroring how the action
        // rail consumes `--game-right-rail-offset`.
        left: "calc(env(safe-area-inset-left) + 0.5rem + var(--game-left-rail-offset, 0px))",
        top: "calc(env(safe-area-inset-top) + var(--game-top-overlay-offset, 0px) + 0.75rem)",
      }}
    >
<<<<<<< ours
      <HudRoundButton
        buttonRef={resolvedMenuTriggerRef}
        onClick={() => setOpen(!open)}
        label={t("gameMenu.menu")}
        lit={open}
        aria-haspopup="true"
        aria-expanded={open}
      >
        <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
          <path
            fillRule="evenodd"
            d="M2 4.75A.75.75 0 0 1 2.75 4h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 4.75ZM2 10a.75.75 0 0 1 .75-.75h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 10Zm0 5.25a.75.75 0 0 1 .75-.75h14.5a.75.75 0 0 1 0 1.5H2.75a.75.75 0 0 1-.75-.75Z"
            clipRule="evenodd"
          />
        </svg>
      </HudRoundButton>
      {reportOffered && onReportCardClick && (
        <HudRoundButton
          onClick={() => (reportPicking ? cancelReportPick() : onReportCardClick())}
          label={reportPicking ? t("gameMenu.reportFlagCancel") : t("gameMenu.reportFlag")}
          lit={reportPicking}
          solid={reportPicking}
          aria-pressed={reportPicking}
          data-card-report-flag
=======
      <div className="game-scaled-chrome flex h-9 w-9 items-center justify-center rounded-full border border-cyan-200/45 bg-slate-950/84 shadow-[0_8px_22px_rgba(0,0,0,0.32),0_0_14px_rgba(34,211,238,0.22)] backdrop-blur-md">
        <button
          ref={resolvedMenuTriggerRef}
          onClick={() => {
            setOpen(!open);
          }}
          // The phone tap area is the 44px square in the screen's corner, less the corner itself: a tap
          // there is how a player dismisses things. No further down, where the first opponent's tab is.
          // A split board's first seat header fills that corner, so there the button keeps its own size.
          className={`${splitBoardActive ? "" : "phone-hit touch-phone:before:!-left-[13px] touch-phone:before:!-top-[17px] touch-phone:before:!-right-[5px] touch-phone:before:!-bottom-px touch-phone:before:[clip-path:polygon(12px_0,100%_0,100%_100%,0_100%,0_16px,12px_16px)] touch-phone:relative"} flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
            open
              ? "border-cyan-200/80 bg-cyan-300/18 text-cyan-50"
              : "border-white/15 bg-white/7 text-gray-100 hover:border-cyan-200/70 hover:bg-cyan-300/14"
          }`}
          aria-label={t("gameMenu.menu")}
          title={t("gameMenu.menu")}
          aria-haspopup="true"
          aria-expanded={open}
>>>>>>> theirs
        >
          <FlagIcon className="h-4 w-4" />
        </HudRoundButton>
      )}
      <EngineModeBadge />

      {open && (
<<<<<<< ours
        <>
          {/* Scrim: a click beside the drawer closes it. It sits inside the
              anchor, so the outside-click listener cannot see it. */}
          <div
            aria-hidden
            className="fixed inset-0 bg-[rgba(5,4,10,0.55)]"
            onMouseDown={() => setOpen(false)}
          />
          <nav
            aria-label={t("gameMenu.menu")}
            className="tome-page fixed inset-y-0 left-0 flex w-[21rem] max-w-[calc(100vw-2.75rem)] flex-col border-r border-ember/60"
            style={{
              paddingTop: "env(safe-area-inset-top)",
              paddingBottom: "env(safe-area-inset-bottom)",
              paddingLeft: "env(safe-area-inset-left)",
            }}
          >
            <div className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-white/10 pl-5 pr-3">
              <div className="flex min-w-0 items-center gap-3">
                <GrimoireMark />
                <h2 className="truncate font-display text-[0.95rem] font-bold uppercase tracking-[0.16em] text-ember-text">
                  {t("gameMenu.menu")}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  resolvedMenuTriggerRef.current?.focus();
                  setOpen(false);
                }}
                aria-label={t("gameMenu.close")}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/12 text-slate-300 transition-colors hover:border-ember/60 hover:text-ember-text"
              >
                <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className="h-4 w-4">
                  <path d="M5 5l10 10M15 5L5 15" />
                </svg>
              </button>
            </div>

            <div className="flex h-14 shrink-0 items-center gap-1 border-b border-white/10 px-3">
              <VolumeControl variant="game" />
              <FullscreenButton variant="game" />
              {isOnlineMode && <ConnectionDot />}
            </div>

            <div
              role="tablist"
              aria-label={t("gameMenu.sectionsLabel")}
              className="grid shrink-0 gap-1.5 border-b border-ember/35 px-3 pt-2"
              style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
            >
              {tabs.map((tab) => {
                const selected = tab === activeTab;
                return (
=======
        <div
          aria-label={t("gameMenu.menu")}
          // A moved-aside dialog's restore tab yields while this is open (`PEEK_RESTORE_TAB`).
          data-peek-yields=""
          className="game-menu-scroll thin-scrollbar absolute left-0 top-full mt-1 w-72 max-w-[calc(100vw-1rem)] touch-pan-y overflow-y-auto overscroll-contain rounded-lg border border-gray-700 bg-gray-900/95 py-1 shadow-xl backdrop-blur-sm"
        >
          <div className="mb-1 flex items-center gap-1 border-b border-gray-700/80 px-2 pb-1">
            <VolumeControl variant="game" />
            <FullscreenButton variant="game" />
            {isOnlineMode && <ConnectionDot />}
          </div>
          {showView && <MenuSectionLabel label={t("gameMenu.sections.view")} />}
          {showLayoutToggle && (
            <MenuButton
              label={boardLayoutToggleTitle}
              active={multiplayerBoardLayout === "split"}
              status={boardLayoutToggleLabel}
              onClick={() => {
                onToggleMultiplayerBoardLayout();
                setOpen(false);
              }}
            />
          )}
          {showLayoutNudge && (
              <div className="mx-2 mb-1 rounded-md border border-cyan-300/20 bg-cyan-300/8 px-3 py-2">
                <p className="text-xs leading-4 text-slate-200">
                  {t("gameMenu.multiplayerSplitLayoutNudge.message")}
                </p>
                <div className="mt-2 flex justify-end gap-2">
>>>>>>> theirs
                  <button
                    key={tab}
                    id={`${tabIdBase}-tab-${tab}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabIdBase}-panel`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setSelectedTab(tab)}
                    onKeyDown={handleTabKeyDown}
                    className={`h-11 rounded-t-lg border border-b-0 font-display text-[0.72rem] font-bold uppercase tracking-[0.14em] transition-colors ${
                      selected
                        ? "border-ember/80 bg-[#2a1b3d] text-ember-text shadow-[inset_0_3px_0_var(--color-ember)]"
                        : "border-white/10 text-slate-400 hover:border-ember/40 hover:text-ember-soft"
                    }`}
                  >
                    {tabLabel[tab]}
                  </button>
                );
              })}
            </div>

            <div
              id={`${tabIdBase}-panel`}
              role="tabpanel"
              aria-labelledby={`${tabIdBase}-tab-${activeTab}`}
              className="game-menu-scroll thin-scrollbar flex min-h-0 flex-1 touch-pan-y flex-col gap-1 overflow-y-auto overscroll-contain p-3"
            >
              {activeTab === "view" && (
                <>
                  {multiplayerBoardLayout && onToggleMultiplayerBoardLayout && (
                    <MenuButton
                      label={boardLayoutToggleTitle}
                      active={multiplayerBoardLayout === "split"}
                      status={boardLayoutToggleLabel}
                      onClick={() => {
                        onToggleMultiplayerBoardLayout();
                        setOpen(false);
                      }}
                    />
                  )}
                  {showMultiplayerSplitLayoutNudge &&
                    onTryMultiplayerSplitLayout &&
                    onDismissMultiplayerSplitLayoutNudge && (
                      <div className="mb-1 rounded-lg border border-ember/25 bg-ember/8 px-3 py-2">
                        <p className="text-xs leading-4 text-slate-200">
                          {t("gameMenu.multiplayerSplitLayoutNudge.message")}
                        </p>
                        <div className="mt-2 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDismissMultiplayerSplitLayoutNudge();
                              setOpen(false);
                            }}
                            className="rounded px-2 py-1 text-xs font-semibold text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                          >
                            {t("gameMenu.multiplayerSplitLayoutNudge.dismiss")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onTryMultiplayerSplitLayout();
                              setOpen(false);
                            }}
                            className="rounded bg-ember px-2 py-1 text-xs font-semibold text-[#1a1026] transition-colors hover:bg-ember-bright"
                          >
                            {t("gameMenu.multiplayerSplitLayoutNudge.trySplit")}
                          </button>
                        </div>
                      </div>
                    )}
                  <MenuButton
                    icon={<LogIcon />}
                    label={logPanelOpen ? t("gameMenu.closeGameLog") : t("gameMenu.openGameLog")}
                    onClick={() => {
                      onToggleGameLog();
                      setOpen(false);
                    }}
<<<<<<< ours
                  />
                </>
              )}

              {activeTab === "tools" && (
                <>
                  {reportOffered && onReportCardClick && (
                    <ReportCardEntry
                      label={t("gameMenu.reportCard")}
                      description={t("gameMenu.reportCardHint")}
                      onClick={() => openSurfaceFromMenu(onReportCardClick)}
                    />
                  )}
                  {sandboxOffered && (
                    <section
                      aria-label={t("gameMenu.sandboxTools")}
                      className="mt-1 overflow-hidden rounded-[10px] border border-white/10"
                    >
                      <div className="flex h-10 items-center gap-2 bg-white/[0.03] px-3 font-display text-[0.7rem] font-bold uppercase tracking-[0.14em] text-ember">
                        <WrenchIcon />
                        <span>{t("gameMenu.sandboxTools")}</span>
                      </div>
                      {showSandboxTools && onSandboxToolsClick && (
                        <MenuButton
                          nested
                          label={t("gameMenu.openSandboxTools")}
                          onClick={() => {
                            onSandboxToolsClick();
                            setOpen(false);
                          }}
                        />
                      )}
                      {onToggleDebugInteractionMode && (
                        <MenuButton
                          nested
                          label={t("gameMenu.clickMode")}
                          shortcut="K"
                          active={debugInteractionMode}
                          pressed={debugInteractionMode}
                          onClick={() => {
                            onToggleDebugInteractionMode();
                            setOpen(false);
                          }}
                        />
                      )}
                      {onToggleDebugClickModeButtonVisible && (
                        <MenuButton
                          nested
                          label={t("gameMenu.clickModeButton")}
                          active={debugClickModeButtonVisible}
                          pressed={debugClickModeButtonVisible}
                          status={
                            debugClickModeButtonVisible ? t("gameMenu.shown") : t("gameMenu.hidden")
                          }
                          onClick={() => {
                            onToggleDebugClickModeButtonVisible();
                            setOpen(false);
                          }}
                        />
                      )}
                    </section>
                  )}
                </>
              )}

              {activeTab === "game" && (
                <>
                  <MenuButton
                    icon={<GearIcon />}
                    label={t("gameMenu.settings")}
                    onClick={() => openSurfaceFromMenu(onSettingsClick)}
                  />
                  <MenuButton
                    icon={<HelpIcon />}
                    label={t("gameMenu.helpShortcuts")}
                    shortcut="?"
                    onClick={() => openSurfaceFromMenu(onHelpClick)}
                  />
                  {isAiMode && (
                    <MenuButton
                      icon={<EyeIcon />}
                      label={showAiHand ? t("gameMenu.hideAiHand") : t("gameMenu.showAiHand")}
                      onClick={() => {
                        onToggleAiHand();
                        setOpen(false);
                      }}
                    />
                  )}
                  {/* The prop's presence is the authority, matching
                      `showSandboxTools`. A menu should not re-derive when an
                      action is legal — GamePage decides, from the transport
                      that implements it. */}
                  {onRequestTakeback && (
                    <MenuButton
                      icon={<UndoIcon />}
                      label={t(
                        takebackAudience === "solo"
                          ? "gameMenu.undoLastAction"
                          : "gameMenu.requestTakeback",
                      )}
                      onClick={() => {
                        setOpen(false);
                        onRequestTakeback();
                      }}
                    />
                  )}
                </>
              )}
            </div>

            {(offerConcede || offerExit) && (
              <section
                aria-label={t("gameMenu.sections.leave")}
                className="shrink-0 border-t border-red-900/80 bg-[#150f12] px-3 pt-3 pb-4"
              >
                <p className="mb-2 px-1 font-display text-[0.68rem] font-bold uppercase tracking-[0.16em] text-red-200">
                  {t("gameMenu.sections.leave")}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {offerConcede && (
                    <button
                      type="button"
                      onClick={() => {
                        // Online concedes route through the confirmation
                        // dialog (`onConcede` opens it). All other modes go
                        // straight through the unified concede hook, which
                        // dispatches `Concede` to the engine before clearing
                        // local state — see useConcedeHandler.
                        if (isOnlineMode && onConcede) {
                          openSurfaceFromMenu(onConcede);
                          return;
                        }
                        setOpen(false);
                        handleConcede();
                      }}
                      className="min-h-12 rounded-lg border border-red-800 bg-[#2a1214] px-3 text-sm font-semibold text-red-200 transition-colors hover:bg-[#3a171a] hover:text-red-100"
                    >
                      {t("gameMenu.concede")}
                    </button>
                  )}
                  {offerExit && (
                    <button
                      type="button"
                      onClick={leaveGame}
                      className={`min-h-12 rounded-lg border border-white/15 px-3 text-sm font-medium text-slate-300 transition-colors hover:border-white/30 hover:text-white ${
                        offerConcede ? "" : "col-span-2"
                      }`}
                    >
                      {isDraft || isDraftPodMatch ? t("gameMenu.backToDraft") : t("gameMenu.mainMenu")}
                    </button>
                  )}
                </div>
              </section>
=======
                    className="rounded bg-cyan-300 px-2 py-1 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-200"
                  >
                    {t("gameMenu.multiplayerSplitLayoutNudge.trySplit")}
                  </button>
                </div>
              </div>
            )}
          {showView && <div className="my-1 border-t border-gray-700/70" />}
          <MenuSectionLabel label={t("gameMenu.sections.tools")} />
          {showReportCard && onReportCardClick && (
            <MenuButton
              label={t("gameMenu.reportCard")}
              icon={<FlagIcon />}
              onClick={() => openSurfaceFromMenu(onReportCardClick)}
            />
          )}
          {showSandboxTools && onSandboxToolsClick && (
            <MenuButton
              label={t("gameMenu.openSandboxTools")}
              onClick={() => {
                onSandboxToolsClick();
                setOpen(false);
              }}
            />
          )}
          {onToggleDebugInteractionMode && (
            <MenuButton
              label={t("gameMenu.clickMode")}
              shortcut="K"
              active={debugInteractionMode}
              pressed={debugInteractionMode}
              onClick={() => {
                onToggleDebugInteractionMode();
                setOpen(false);
              }}
            />
          )}
          {onToggleDebugClickModeButtonVisible && (
            <MenuButton
              label={t("gameMenu.clickModeButton")}
              active={debugClickModeButtonVisible}
              pressed={debugClickModeButtonVisible}
              status={
                debugClickModeButtonVisible ? t("gameMenu.shown") : t("gameMenu.hidden")
              }
              onClick={() => {
                onToggleDebugClickModeButtonVisible();
                setOpen(false);
              }}
            />
          )}
          <div className="my-1 border-t border-gray-700/70" />
          <MenuSectionLabel label={t("gameMenu.sections.game")} />
          <MenuButton
            label={logPanelOpen ? t("gameMenu.closeGameLog") : t("gameMenu.openGameLog")}
            onClick={() => {
              onToggleGameLog();
              setOpen(false);
            }}
          />
          <MenuButton
            label={t("gameMenu.settings")}
            onClick={() => openSurfaceFromMenu(onSettingsClick)}
          />
          <MenuButton
            label={t("gameMenu.helpShortcuts")}
            shortcut="?"
            onClick={() => openSurfaceFromMenu(onHelpClick)}
          />
          {isAiMode && (
            <MenuButton
              label={showAiHand ? t("gameMenu.hideAiHand") : t("gameMenu.showAiHand")}
              onClick={() => {
                onToggleAiHand();
                setOpen(false);
              }}
            />
          )}
          {/* The prop's presence is the authority, matching `showSandboxTools`
              two blocks above. A menu should not re-derive when an action is
              legal — GamePage decides, from the transport that implements it. */}
          {onRequestTakeback && (
            <MenuButton
              label={t(
                takebackAudience === "solo"
                  ? "gameMenu.undoLastAction"
                  : "gameMenu.requestTakeback",
              )}
              onClick={() => {
                setOpen(false);
                onRequestTakeback();
              }}
            />
          )}
          <div className="my-1 border-t border-gray-700" />
          {!gameOver && !watching && (
            <MenuButton
              label={t("gameMenu.concede")}
              variant="danger"
              onClick={() => {
                // Online concedes route through the confirmation dialog
                // (`onConcede` opens it). All other modes go straight through
                // the unified concede hook, which dispatches `Concede` to the
                // engine before clearing local state — see useConcedeHandler.
                if (isOnlineMode && onConcede) {
                  openSurfaceFromMenu(onConcede);
                  return;
                }
                setOpen(false);
                handleConcede();
              }}
            />
          )}
          {/* A finished draft game leaves through the results screen, whose
              exit waits for the real result to be recorded. */}
          {!(gameOver && (isDraft || isDraftPodMatch)) && (
            <MenuButton
              label={isDraft || isDraftPodMatch ? t("gameMenu.backToDraft") : t("gameMenu.mainMenu")}
              onClick={() => {
                setOpen(false);
                if (isDraft) {
                  useDraftStore.getState().recordMatchResult(gameId, "loss").then(() => {
                    clearGame(gameId);
                    navigate("/draft/quick?resume=1");
                  });
                } else if (isDraftPodMatch) {
                  // One of THREE exits from a `draft-match` game — this menu
                  // entry, `GamePage`'s game-over button, and Concede — and all
                  // three ask the same question, so all three ask
                  // `endCommanderSession`. It owns the answer and the reasoning:
                  // a pairwise pod match is mid-tournament and must survive being
                  // left, a Commander launch is the pod's last act and must not.
                  // Do not re-inline the condition here; a second copy of that
                  // rationale is how the two drift apart.
                  //
                  // This entry is reachable for the whole live game, so it is the
                  // likeliest of the three routes. Once the game is over it is
                  // hidden, and the game-over button is the way out.
                  //
                  // `finally`, not `then` — a teardown that rejects must not
                  // strand the player in a game they have left.
                  void useMultiplayerDraftStore
                    .getState()
                    .endCommanderSession()
                    .finally(() => navigate("/draft-pod"));
                } else {
                  exitAfterConcede(() => navigate("/"));
                }
              }}
            />
          )}
          <div className="my-1 border-t border-gray-700" />
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 px-3 py-1.5 text-[10px] text-slate-500">
            <a
              href={buildHash ? `${__GIT_REPO_URL__}/commit/${buildHash}` : __GIT_REPO_URL__}
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-white"
            >
              v{__APP_VERSION__}{buildHash && ` ${buildHash}`}
            </a>
            {cardDataMeta && (
              <>
                <span className="text-slate-700">·</span>
                <a
                  href={`${__GIT_REPO_URL__}/commit/${cardDataMeta.commit}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-white"
                  title={t("gameMenu.cardDataTitle", { date: cardDataMeta.generated_at })}
                >
                  {t("gameMenu.cards", { commit: cardDataMeta.commit_short })}
                </a>
              </>
>>>>>>> theirs
            )}
          </nav>
        </>
      )}
    </div>
  );
}

/** A round HUD button (the menu button, the report flag), with the gold ring
 *  the grimoire chrome uses. `lit` marks it as open or on; `solid` fills it. */
function HudRoundButton({
  buttonRef,
  onClick,
  label,
  lit,
  solid = false,
  children,
  ...aria
}: {
  buttonRef?: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
  label: string;
  lit: boolean;
  solid?: boolean;
  children: ReactNode;
  "aria-haspopup"?: "true";
  "aria-expanded"?: boolean;
  "aria-pressed"?: boolean;
  "data-card-report-flag"?: boolean;
}) {
  return (
    <div className="flex h-9 w-9 items-center justify-center rounded-full border border-ember/45 bg-[#120c1c]/90 shadow-[0_8px_22px_rgba(0,0,0,0.32),0_0_14px_rgba(233,196,106,0.18)] backdrop-blur-md">
      <button
        ref={buttonRef}
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        {...aria}
        className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
          solid
            ? "border-ember-bright bg-ember text-[#1a1026]"
            : lit
              ? "border-ember/80 bg-ember/18 text-ember-text"
              : "border-white/15 bg-white/7 text-gray-100 hover:border-ember/70 hover:bg-ember/14"
        }`}
      >
        {children}
      </button>
    </div>
  );
}

/** Tools' headline entry: report a card, with a line saying how it works. The
 *  line is a description, not part of the button's name. */
function ReportCardEntry({
  label,
  description,
  onClick,
}: {
  label: string;
  description: string;
  onClick: () => void;
}) {
  const descriptionId = useId();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-describedby={descriptionId}
      className="flex w-full items-start gap-3 rounded-[10px] border border-ember/40 bg-[#1f1530] px-3 py-3 text-left transition-colors hover:border-ember/70 hover:bg-[#271a3b]"
    >
      <FlagIcon className="mt-0.5 h-5 w-5 shrink-0 text-ember" />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-[15px] font-semibold text-white">{label}</span>
        <span id={descriptionId} className="text-[13px] leading-[18px] text-fg-muted">
          {description}
        </span>
      </span>
    </button>
  );
}

function MenuButton({
  label,
  onClick,
  shortcut,
  active,
  pressed,
  status,
  icon,
  nested = false,
}: {
  label: string;
  onClick: () => void;
  shortcut?: string;
  active?: boolean;
  pressed?: boolean;
  status?: string;
  icon?: ReactNode;
  /** A row inside a group box (the Sandbox group): ruled, indented. */
  nested?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-3 text-left text-[15px] leading-tight text-slate-200 transition-colors hover:bg-white/[0.06] hover:text-white ${
        nested ? "min-h-12 border-t border-white/10 pl-9 pr-3" : "min-h-12 rounded-lg px-3"
      }`}
    >
      <span className="flex min-w-0 items-center gap-3">
        {icon}
        {active != null && (
          <span
            aria-hidden
            className={`h-2 w-2 shrink-0 rounded-full ${active ? "bg-ember" : "bg-white/20"}`}
          />
        )}
        <span className="min-w-0 whitespace-normal">{label}</span>
      </span>
      {(status || shortcut) && (
        <span className="shrink-0 font-mono text-xs text-fg-meta">{status ?? shortcut}</span>
      )}
    </button>
  );
}

/** The site's diamond sigil, as on the sign-in wall and hub. */
function GrimoireMark() {
  return (
    <svg aria-hidden width="26" height="26" viewBox="0 0 34 34" className="shrink-0">
      <path d="M17 2L31 17L17 32L3 17Z" fill="none" stroke="var(--color-ember)" strokeWidth="1.5" />
      <path d="M17 8L25 17L17 26L9 17Z" fill="#2a1b3d" stroke="var(--color-ember)" />
      <circle cx="17" cy="17" r="2.5" fill="var(--color-ember-text)" />
    </svg>
  );
}

function FlagIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.7}
      viewBox="0 0 20 20"
    >
      <path d="M5 3v14" />
      <path d="M5 4h9l-1.5 3L14 10H5" />
    </svg>
  );
}

/** Shared frame for the drawer's line icons. */
function LineIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden
      className="h-5 w-5 shrink-0 text-ember"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 20 20"
    >
      {children}
    </svg>
  );
}

function LogIcon() {
  return (
    <LineIcon>
      <path d="M4 5h12M4 9h12M4 13h8M4 17h5" />
    </LineIcon>
  );
}

function GearIcon() {
  return (
    <LineIcon>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
    </LineIcon>
  );
}

function HelpIcon() {
  return (
    <LineIcon>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M8 8a2 2 0 0 1 4 .4c0 1.4-2 1.7-2 3M10 14.5h.01" />
    </LineIcon>
  );
}

function EyeIcon() {
  return (
    <LineIcon>
      <path d="M1.5 10S4.5 4.5 10 4.5 18.5 10 18.5 10 15.5 15.5 10 15.5 1.5 10 1.5 10z" />
      <circle cx="10" cy="10" r="2.5" />
    </LineIcon>
  );
}

function UndoIcon() {
  return (
    <LineIcon>
      <path d="M7.5 12L3.5 8l4-4" />
      <path d="M3.5 8h8.5a4.5 4.5 0 0 1 0 9H9" />
    </LineIcon>
  );
}

function WrenchIcon() {
  return (
    <svg
      aria-hidden
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 20 20"
    >
      <path d="M12.2 5.3a3.3 3.3 0 0 0-4.5 4.5L2.5 15l2.5 2.5 5.2-5.2a3.3 3.3 0 0 0 4.5-4.5l-2.1 2.1-2-.5-.5-2z" />
    </svg>
  );
}
