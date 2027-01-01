import { useEffect, useState } from "react";

import { getSharedAdapter } from "../adapter/wasm-adapter";
import type { ParsedDeck } from "../services/deckParser";
import type { DeckReport } from "../types/deckReport";
import { deckReadingRequest } from "./useDeckLab";

export type DeckReportState = { status: "loading" } | { status: "ready"; report: DeckReport } | { status: "unavailable" };

/** What the engine says this deck does well and lacks; decks without a commander aren't judged. */
export function useDeckReport(deck: ParsedDeck, commanders: string[]): DeckReportState {
  const [state, setState] = useState<DeckReportState>({ status: "loading" });
  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    if (commanders.length === 0) return;
    getSharedAdapter()
      .deckReport(deckReadingRequest(deck, commanders))
      .then(
        (report) => live && setState(report ? { status: "ready", report } : { status: "unavailable" }),
        () => live && setState({ status: "unavailable" }),
      );
    return () => {
      live = false;
    };
  }, [deck, commanders]);
  return state;
}
