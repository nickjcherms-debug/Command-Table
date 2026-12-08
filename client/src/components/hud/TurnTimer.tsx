import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useTurnStatus } from "../../hooks/useTurnStatus.ts";
import { useGameStore } from "../../stores/gameStore.ts";
import { getPlayerDisplayName } from "../../stores/multiplayerStore.ts";
import { usePlayerId } from "../../hooks/usePlayerId.ts";

/** Seconds left at or below which the clock turns to its warning color. */
const WARNING_SECONDS = 10;

/**
 * Per-decision countdown for the host's optional turn timer
 * (`match_config.turn_timer_seconds`). Display only: it restarts on every new
 * game state that waits on someone and never acts when it reaches zero.
 */
export function TurnTimer() {
  const { t } = useTranslation("multiplayer");
  const limit = useGameStore((s) => s.gameState?.match_config?.turn_timer_seconds);
  const gameState = useGameStore((s) => s.gameState);
  const { waitingSeatId, canIActNow } = useTurnStatus();
  const playerId = usePlayerId();
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!limit || waitingSeatId == null) {
      setRemaining(null);
      return;
    }
    const startedAt = Date.now();
    setRemaining(limit);
    const id = window.setInterval(() => {
      setRemaining(Math.max(0, limit - Math.floor((Date.now() - startedAt) / 1000)));
    }, 250);
    return () => window.clearInterval(id);
    // A new game state is a new decision, so the clock restarts with it.
  }, [limit, waitingSeatId, gameState]);

  if (remaining == null || waitingSeatId == null) return null;
  const warning = remaining <= WARNING_SECONDS;
  const label = t("turnTimer.clock", { name: getPlayerDisplayName(waitingSeatId, playerId) });
  return (
    <div
      role="timer"
      aria-label={label}
      className={`fixed left-1/2 z-30 -translate-x-1/2 rounded-full border px-3 py-1 font-mono text-xs font-bold backdrop-blur-sm ${
        canIActNow ? "bottom-40" : "top-16"
      } ${
        warning ? "border-red-400/60 bg-red-950/70 text-red-300" : "border-ember/40 bg-black/50 text-ember-text"
      }`}
    >
      <span className="mr-2 font-sans font-semibold">{label}</span>
      {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
    </div>
  );
}
