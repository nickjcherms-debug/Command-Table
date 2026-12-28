import { useCallback, useLayoutEffect, useRef } from "react";
import { motion, AnimatePresence, useReducedMotion, type AnimationDefinition } from "framer-motion";
import { useTranslation } from "react-i18next";

import { turnBannerPaint } from "../../animation/phasingCues";
import { usePlayerId } from "../../hooks/usePlayerId";
import { useGameStore } from "../../stores/gameStore";
import { useUiStore } from "../../stores/uiStore";
import { BANNER_TITLE_GUTTERS, useBannerTitleFit } from "./bannerTitle";

/** The smallest the 48px (`text-5xl`) title shrinks to before it wraps instead. */
const TITLE_MINIMUM_REM = 1.75;


/**
 * Turn banner: a compact grimoire plaque (turn number over the title) that
 * drops in near the top of the board without dimming it, then clears.
 *
 * Self-contained: reads showTurnBanner / turnBannerText from the UI store.
 * Triggered via uiStore.flashTurnBanner().
 */
export function TurnBanner() {
  const { t } = useTranslation();
  const playerId = usePlayerId();
  const showTurnBanner = useUiStore((s) => s.showTurnBanner);
  const turnBannerText = useUiStore((s) => s.turnBannerText);
  const turnBannerNumber = useUiStore((s) => s.turnBannerNumber);
  const isYourTurn = useUiStore((s) => s.turnBannerIsYours);
  const startingRoll = useUiStore((s) => s.diceRoll?.context === "startingPlayer");
  const choosingHand = useGameStore(
    (s) => s.waitingFor?.type === "MulliganDecision" || s.waitingFor?.type === "OpeningHandBottomCards"
      || (s.waitingFor?.type === "CompanionReveal" && s.waitingFor.data.player === playerId),
  );
  const shouldReduceMotion = useReducedMotion();
  const titleRef = useBannerTitleFit(turnBannerText, TITLE_MINIMUM_REM);

  // Reserve on show; release when the root fades, even if descendants are
  // still exiting. Unmount also releases if the fade never completes.
  const suppressed = startingRoll || choosingHand;
  const bannerRoot = useRef<HTMLDivElement | null>(null);
  const bannerRef = useCallback((node: HTMLDivElement | null) => {
    bannerRoot.current = node;
    turnBannerPaint.setState(node !== null, true);
  }, []);
  const onBannerAnimationComplete = (played: AnimationDefinition) => {
    if (typeof played === "object" && "opacity" in played && played.opacity === 0
        && !useUiStore.getState().showTurnBanner) {
      turnBannerPaint.setState(false, true);
    }
  };
  useLayoutEffect(() => {
    if (suppressed) return;
    const unsubscribe = useUiStore.subscribe((state, previous) => {
      if (state.showTurnBanner !== previous.showTurnBanner) {
        turnBannerPaint.setState(state.showTurnBanner || bannerRoot.current !== null, true);
      }
    });
    return () => {
      unsubscribe();
      turnBannerPaint.setState(false, true);
    };
  }, [suppressed]);

  // Opening screens own the centre, including while an old banner would exit.
  if (suppressed) return null;

  // Your turn reads in gold leaf; an opponent's in arcane violet.
  const colors = isYourTurn
    ? { primary: "#f7e7bd", accent: "#e9c46a", border: "rgba(233, 196, 106, 0.7)", glow: "rgba(233, 196, 106, 0.28)" }
    : { primary: "#ede9fe", accent: "#a78bfa", border: "rgba(167, 139, 250, 0.6)", glow: "rgba(167, 139, 250, 0.22)" };

  const turnLabel = turnBannerNumber != null && (
    <span
      className="relative mb-1 block text-center text-xs font-semibold uppercase tracking-[0.3em]"
      style={{ color: colors.accent }}
    >
      {t("turnBanner.turn", { number: turnBannerNumber })}
    </span>
  );

  // A grimoire plaque in the upper third of the board: no full-screen dimming,
  // so the table stays readable while it shows, and it clears quickly.
  const band = (
    <div className={`relative mx-auto w-full max-w-[760px] py-4 ${BANNER_TITLE_GUTTERS}`}>
      <div
        aria-hidden="true"
        className="absolute inset-0 rounded-[18px] border"
        style={{
          borderColor: colors.border,
          background: "rgba(27, 18, 41, 0.92)",
          boxShadow: `0 18px 48px rgba(0, 0, 0, 0.45), 0 0 36px ${colors.glow}`,
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-1.5 rounded-[13px] border"
        style={{ borderColor: colors.glow }}
      />
      {turnLabel}
      <span
        ref={titleRef}
        className="relative block text-center text-balance font-grimoire text-5xl font-bold uppercase tracking-[0.12em]"
        style={{ color: colors.primary }}
      >
        {turnBannerText}
      </span>
    </div>
  );

  if (shouldReduceMotion) {
    return (
      <AnimatePresence>
        {showTurnBanner && (
          <motion.div
            className="fixed inset-0 z-50 flex items-start justify-center pt-[22vh] pointer-events-none select-none pl-[var(--game-board-left,0px)] pr-[var(--game-board-right,0px)]"
            ref={bannerRef}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onAnimationComplete={onBannerAnimationComplete}
            transition={{ duration: 0.15 }}
          >
            {band}
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      {showTurnBanner && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[22vh] pointer-events-none select-none pl-[var(--game-board-left,0px)] pr-[var(--game-board-right,0px)]"
          ref={bannerRef}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onAnimationComplete={onBannerAnimationComplete}
        >
          {band}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
