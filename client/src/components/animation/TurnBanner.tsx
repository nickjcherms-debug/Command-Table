import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion, type AnimationDefinition } from "framer-motion";
import { useTranslation } from "react-i18next";

import { turnBannerPaint } from "../../animation/phasingCues";
import { TURN_BANNER_FADE_MS } from "../../animation/types";
import { usePlayerId } from "../../hooks/usePlayerId";
import { useGameStore } from "../../stores/gameStore";
import { useUiStore } from "../../stores/uiStore";
import { BANNER_TITLE_GUTTERS, fitScaleFor, useBannerTitleFit } from "./bannerTitle";

/** The smallest the 48px (`text-5xl`) title shrinks to before it wraps instead. */
const TITLE_MINIMUM_REM = 1.75;

/** The scale the headline punches in from, at most: a name that would outgrow the board at it starts smaller. */
const PUNCH_IN_SCALE = 1.6;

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
  const fitTitle = useBannerTitleFit(turnBannerText, TITLE_MINIMUM_REM);

  // The headline's punch-in starts at the largest scale, up to PUNCH_IN_SCALE, at which it still fits the board's
  // line, so a long name's punch-in starts smaller and the headline never leaves the board. Measured once the
  // title is mounted and fitted (the fit hook above runs first), before it paints; 1 until then and with no title.
  const [titleElement, setTitleElement] = useState<HTMLElement | null>(null);
  const titleRef = useCallback((element: HTMLElement | null) => {
    fitTitle(element);
    setTitleElement(element);
  }, [fitTitle]);
  const [punchInScale, setPunchInScale] = useState(1);
  useLayoutEffect(() => {
    setPunchInScale(titleElement ? fitScaleFor(titleElement, PUNCH_IN_SCALE) : 1);
  }, [titleElement, turnBannerText]);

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
<<<<<<< ours
            className="fixed inset-0 z-50 flex items-start justify-center pt-[22vh] pointer-events-none select-none"
=======
            className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none pl-[var(--game-board-left,0px)] pr-[var(--game-board-right,0px)]"
            ref={bannerRef}
>>>>>>> theirs
            role="status"
            aria-live="polite"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
<<<<<<< ours
            transition={{ duration: 0.15 }}
=======
            onAnimationComplete={onBannerAnimationComplete}
            transition={{ duration: 0.2 }}
>>>>>>> theirs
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
<<<<<<< ours
          className="fixed inset-0 z-50 flex items-start justify-center pt-[22vh] pointer-events-none select-none"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          {band}
=======
          className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none pl-[var(--game-board-left,0px)] pr-[var(--game-board-right,0px)]"
          ref={bannerRef}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onAnimationComplete={onBannerAnimationComplete}
          transition={{ duration: TURN_BANNER_FADE_MS / 1000 }}
        >
          {/* Dark overlay */}
          <motion.div
            className="absolute inset-0 bg-black/60"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          />

          {/* Horizontal light ray burst from center. The burst scales past its
              resting width, so it is clipped to the board column (the log docked
              beside it sits under this layer); the dimming above still covers
              the whole window. */}
          <div className="game-board-x pointer-events-none absolute inset-y-0 overflow-hidden">
            <motion.div
              className="absolute inset-0"
              style={{
                background: `radial-gradient(ellipse 120% 40% at 50% 50%, ${colors.ray}, transparent)`,
              }}
              initial={{ opacity: 0, scaleX: 0.3 }}
              animate={{ opacity: [0, 1, 0.7], scaleX: [0.3, 1.2, 1] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            />
          </div>

          {/* Banner band: spans the board column (the whole window with no log docked) and is as tall as the title, so the
              strip, lines and subtitle frame a long name that wraps instead of
              cutting through it. One line keeps the original geometry: 12px of
              padding around the 48px title puts each line 36px from the centre,
              and the strip reaches 4px past them. */}
          <div className={`relative w-full py-3 ${BANNER_TITLE_GUTTERS}`}>
            {/* Banner strip background — horizontal bar */}
            <motion.div
              className="absolute left-0 right-0"
              style={{
                top: -4,
                bottom: -4,
                background: `linear-gradient(180deg, transparent, ${colors.bg} 30%, ${colors.bg} 70%, transparent)`,
              }}
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              exit={{ scaleX: 0, opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            />

            {/* Top decorative line */}
            <motion.div
              className="absolute left-0 right-0 top-0"
              style={{
                height: 2,
                background: `linear-gradient(90deg, ${colors.lineFade}, ${colors.line} 30%, ${colors.primary} 50%, ${colors.line} 70%, ${colors.lineFade})`,
              }}
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              exit={{ scaleX: 0, opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: 0.05 }}
            />

            {/* Bottom decorative line */}
            <motion.div
              className="absolute left-0 right-0 bottom-0"
              style={{
                height: 2,
                background: `linear-gradient(90deg, ${colors.lineFade}, ${colors.line} 30%, ${colors.primary} 50%, ${colors.line} 70%, ${colors.lineFade})`,
              }}
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              exit={{ scaleX: 0, opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: 0.05 }}
            />

            {/* Diamond accent — left */}
            <motion.div
              className="absolute"
              style={{
                width: 10,
                height: 10,
                top: "calc(50% - 5px)",
                left: "calc(50% - 160px)",
                background: colors.primary,
                transform: "rotate(45deg)",
                boxShadow: `0 0 12px ${colors.glow}`,
              }}
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: [0, 1, 0.8], scale: [0, 1.2, 1] }}
              exit={{ opacity: 0, scale: 0 }}
              transition={{ duration: 0.3, delay: 0.2 }}
            />

            {/* Diamond accent — right */}
            <motion.div
              className="absolute"
              style={{
                width: 10,
                height: 10,
                top: "calc(50% - 5px)",
                left: "calc(50% + 150px)",
                background: colors.primary,
                transform: "rotate(45deg)",
                boxShadow: `0 0 12px ${colors.glow}`,
              }}
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: [0, 1, 0.8], scale: [0, 1.2, 1] }}
              exit={{ opacity: 0, scale: 0 }}
              transition={{ duration: 0.3, delay: 0.2 }}
            />

            {/* Turn N subtitle: rides 38px above the band, so it stays clear of
                the top line however many lines the title takes, without pushing
                the title off-centre. */}
            {turnBannerNumber != null && (
              <motion.span
                className="absolute inset-x-0 bottom-full mb-[38px] text-center text-3xl font-bold tracking-[0.5em] uppercase select-none"
                style={{
                  color: colors.primary,
                  textShadow: `0 0 16px ${colors.glow}, 0 0 32px ${colors.glowStrong}, 0 2px 4px rgba(0,0,0,0.6)`,
                }}
                initial={{ opacity: 0, y: -16, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -16, scale: 0.95 }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: 0.18 }}
              >
                {t("turnBanner.turn", { number: turnBannerNumber })}
              </motion.span>
            )}

            {/* Banner text — scales in with punch. Keyed by its text: a turn that replaces a banner still on screen
                enters afresh, scale and fade together, from the scale measured for the new text (the fade's
                keyframes are the same for every text, so without the key only the scale would replay). */}
            <motion.span
              key={turnBannerText}
              ref={titleRef}
              className="relative block text-center text-balance text-5xl font-extrabold tracking-[0.2em] uppercase select-none"
              style={{
                color: colors.primary,
                textShadow: `0 0 20px ${colors.glow}, 0 0 40px ${colors.glow}, 0 0 60px ${colors.glowStrong}, 0 2px 4px rgba(0,0,0,0.5)`,
              }}
              initial={{ opacity: 0, scale: 1, y: 0 }}
              animate={{ opacity: [0, 1, 1], scale: [punchInScale, 0.95, 1], y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 10 }}
              transition={{
                duration: 0.45,
                ease: [0.22, 1, 0.36, 1],
                delay: 0.08,
              }}
            >
              {turnBannerText}
            </motion.span>

            {/* Center glow pulse behind text */}
            <motion.div
              className="absolute"
              style={{
                width: 300,
                height: 60,
                top: "calc(50% - 30px)",
                left: "calc(50% - 150px)",
                borderRadius: "50%",
                background: `radial-gradient(ellipse, ${colors.glow}, transparent 70%)`,
                filter: "blur(8px)",
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.6, 0.3, 0.5] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2, ease: "easeOut" }}
            />
          </div>
>>>>>>> theirs
        </motion.div>
      )}
    </AnimatePresence>
  );
}
