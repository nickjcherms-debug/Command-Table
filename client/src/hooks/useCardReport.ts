import { useState } from "react";
import { create } from "zustand";

import type { Zone } from "../adapter/types.ts";
import { type CardReportSource, submitCardReport } from "../services/members/cardReports.ts";
import { useGameStore } from "../stores/gameStore.ts";
import { segmentsToPlainText } from "../viewmodel/logSearch.ts";

/** Identity + parse-coverage context for a single reportable card face. Built
 *  at each call site (CardPreview, the picker rows, the mobile action strip,
 *  the deck builder) — counts are not recomputed here. */
export interface CardReportContext {
  /** `""` for tokens/emblems (no `printed_ref`); `name` is the dedup fallback. */
  oracleId: string;
  faceName: string;
  name: string;
  /** Where the card was when reported; null outside a game. */
  zone: Zone | null;
  /** Supported / total parsed items for the displayed face, when known. */
  supported: number | null;
  total: number | null;
  /** Defaults to "game". */
  source?: CardReportSource;
}

/** The last stretch of the game log, so the fixer can replay what happened. */
function recentLogText(): string {
  return useGameStore
    .getState()
    .logHistory.slice(-40)
    .map((entry) => `T${entry.turn} ${entry.phase}: ${segmentsToPlainText(entry.segments)}`)
    .join("\n");
}

/**
 * Session (page-load)-scoped set of reported dedup keys (`oracle_id ?? name`).
 * Reactive so every mounted surface sharing a dedup key flips to its sent (✓)
 * state together, and the click-time guard in {@link useCardReport} makes
 * `report()` idempotent even across simultaneously-mounted duplicate rows in the
 * picker. This is the single UI-level dedup authority for every report call site;
 * the server folds repeats and caps each member at 20 reports a day.
 */
const useReportedCardsStore = create<{
  keys: Record<string, true>;
  mark: (key: string) => void;
}>()((set) => ({
  keys: {},
  mark: (key) => set((s) => (s.keys[key] ? s : { keys: { ...s.keys, [key]: true } })),
}));

/**
 * Where one surface's report for a card stands.
 * - `idle`: not reported yet.
 * - `sending`: on its way to the server.
 * - `sent`: stored this session. Shared by every surface showing the card,
 *   through the dedup store.
 * - `notSent`: this surface's last try failed (signed out, offline, or the
 *   daily limit). Trying again is allowed; nothing retries on its own.
 */
export type CardReportStatus = "idle" | "sending" | "sent" | "notSent";

/**
 * Shared "report this card" send logic. `report(note)` files one report with
 * the player's optional note and, in a game, the recent game log. The returned
 * `status` reads `sent` from the reactive dedup store, so re-opening a surface
 * for an already-reported card shows its sent state, and multiple rows sharing
 * a dedup key flip together.
 */
export function useCardReport(ctx: CardReportContext): {
  status: CardReportStatus;
  report: (note?: string) => void;
} {
  const dedupKey = ctx.oracleId || ctx.name;
  const sent = useReportedCardsStore((s) => Boolean(s.keys[dedupKey]));
  const mark = useReportedCardsStore((s) => s.mark);
  // Local to this surface: a failed or in-flight try is not a fact about the
  // card. Holding the key keeps the state from following the surface onto a
  // different card.
  const [pending, setPending] = useState<{ key: string; state: "sending" | "notSent" } | null>(null);

  const report = (note = "") => {
    // Click-time guard — idempotent across duplicate rows mounted at once.
    if (useReportedCardsStore.getState().keys[dedupKey]) return;
    if (pending?.key === dedupKey && pending.state === "sending") return;
    const source = ctx.source ?? "game";
    const { gameMode, gameState } = useGameStore.getState();
    setPending({ key: dedupKey, state: "sending" });
    void submitCardReport({
      oracleId: ctx.oracleId,
      faceName: ctx.faceName,
      name: ctx.name,
      source,
      zone: ctx.zone,
      turn: source === "game" ? (gameState?.turn_number ?? null) : null,
      gameMode: source === "game" ? gameMode : null,
      supported: ctx.supported,
      total: ctx.total,
      note,
      log: source === "game" ? recentLogText() : "",
    })
      .catch(() => false)
      .then((stored) => {
        if (stored) {
          mark(dedupKey);
          setPending(null);
        } else {
          setPending({ key: dedupKey, state: "notSent" });
        }
      });
  };

  const status: CardReportStatus = sent
    ? "sent"
    : pending?.key === dedupKey
      ? pending.state
      : "idle";

  return { status, report };
}
