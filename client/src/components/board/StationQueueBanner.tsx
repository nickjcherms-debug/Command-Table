import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "react-i18next";

import { GAME_Z_LAYER } from "../../constants/ui";
import { useGameDispatch } from "../../hooks/useGameDispatch";
import { keepActivationKeysLocal } from "../../hooks/useKeyboardShortcuts";
import { usePlayerId } from "../../hooks/usePlayerId";
import { useSpectatorMode } from "../../hooks/useSpectatorMode";
import { useGameStore } from "../../stores/gameStore";
import { getOpponentDisplayName } from "../../stores/multiplayerStore";

/**
 * Top-center status for a live Station queue (engine `GameState.station_queue`):
 * the Spacecraft being stationed and the creatures queued next, in engine order.
 *
 * CR 733.2a: a proposed shortcut is described for all players. Only its
 * proposer is offered Stop here; the engine decides who may withdraw it.
 */
export function StationQueueBanner() {
  const { t } = useTranslation("game");
  const queue = useGameStore((s) => s.gameState?.station_queue);
  const objects = useGameStore((s) => s.gameState?.objects);
  const spectating = useSpectatorMode();
  const playerId = usePlayerId();
  const dispatch = useGameDispatch();

  const isOwner = queue != null && !spectating && queue.owner === playerId;
  const canStop = isOwner;
  const spacecraft = queue
    ? objects?.[queue.spacecraft.object_id]?.name ?? t("stationQueue.unknownObject")
    : "";

  // Placed below the PausedBanner (top-4) and the opponent's turn timer
  // (top-16) so it never covers either. The live region stays mounted so
  // the queue's arrival is announced, not only its later changes.
  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none game-board-x fixed top-24 ${GAME_Z_LAYER.boardOverlay} flex justify-center`}
    >
      <AnimatePresence>
        {queue && (
          <motion.section
            key="station-queue"
            aria-label={t("stationQueue.region")}
            className="pointer-events-auto flex max-w-[min(36rem,calc(100%-2rem))] flex-wrap items-center gap-2 rounded-full bg-black/80 px-4 py-1.5 text-xs font-semibold text-cyan-100 ring-1 ring-cyan-300/30 backdrop-blur"
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.18 }}
          >
            <span>
              {isOwner
                ? t("stationQueue.titleOwn", { spacecraft })
                : t("stationQueue.titleOther", {
                    player: getOpponentDisplayName(queue.owner),
                    spacecraft,
                  })}
            </span>
            {queue.remaining.length > 0 && (
              <>
                <span className="text-cyan-100/70">{t("stationQueue.nextLabel")}</span>
                <ol className="flex flex-wrap gap-1">
                  {queue.remaining.map((ref) => (
                    <li
                      key={`${ref.object_id}-${ref.incarnation}`}
                      className="rounded-full bg-cyan-300/10 px-2 py-0.5 font-medium"
                    >
                      {objects?.[ref.object_id]?.name ?? t("stationQueue.unknownObject")}
                    </li>
                  ))}
                </ol>
              </>
            )}
            {canStop && (
              <button
                type="button"
                aria-label={t("stationQueue.stopLabel", { spacecraft })}
                // A status notice, not a dialog: keep Enter/Space on Stop
                // instead of reaching the game's shortcuts.
                onKeyDown={keepActivationKeysLocal}
                onClick={() => {
                  void dispatch({ type: "CancelStationQueue" }).catch(() => undefined);
                }}
                className="pointer-events-auto min-h-11 min-w-11 rounded bg-cyan-200/15 px-2 py-1 text-xs font-bold text-cyan-100 hover:bg-cyan-200/25 active:bg-cyan-200/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-100"
              >
                {t("stationQueue.stop")}
              </button>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
