import { useCallback, useEffect, useRef, useState } from "react";

import type { DeckCheckResult } from "../shared/decks/types";
import { SwuEngine } from "./engine/SwuEngine";
import type { CardInfo, LeaderOption, LogMessage, Seat, SeatSetup, SeatView, SwuAction } from "./engine/types";

export type EngineStatus = "loading" | "ready" | "error";

/** Log entries kept per seat; older ones scroll away. */
const LOG_LIMIT = 200;

export function useSwuMatch() {
  const engineRef = useRef<SwuEngine | null>(null);
  const [status, setStatus] = useState<EngineStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [leaders, setLeaders] = useState<LeaderOption[]>([]);
  const [cards, setCards] = useState<Record<string, CardInfo>>({});
  const [views, setViews] = useState<Partial<Record<Seat, SeatView>> | null>(null);
  const [logs, setLogs] = useState<Partial<Record<Seat, LogMessage[]>>>({});
  const [rejection, setRejection] = useState<string | null>(null);

  useEffect(() => {
    const engine = new SwuEngine();
    engineRef.current = engine;
    engine.onFailure((reason) => {
      setError(reason.message);
      setStatus("error");
      setViews(null);
    });
    const stop = engine.onSnapshot((snapshot) => {
      if (Object.keys(snapshot.cards).length > 0) setCards((known) => ({ ...known, ...snapshot.cards }));
      setViews(snapshot.views);
      // The engine sends each seat only the log entries it hasn't seen yet.
      setLogs((current) => {
        const next = { ...current };
        for (const [seat, view] of Object.entries(snapshot.views) as [Seat, SeatView][]) {
          if (view.newMessages.length > 0) next[seat] = [...(current[seat] ?? []), ...view.newMessages].slice(-LOG_LIMIT);
        }
        return next;
      });
      setRejection(snapshot.rejection ?? null);
    });
    engine.leaders().then(
      (list) => {
        if (engineRef.current !== engine) return;
        setLeaders(list);
        setStatus("ready");
      },
      (reason: unknown) => {
        if (engineRef.current !== engine) return;
        setError(reason instanceof Error ? reason.message : String(reason));
        setStatus("error");
      },
    );
    return () => {
      stop();
      engine.terminate();
      engineRef.current = null;
    };
  }, []);

  const start = useCallback(
    async (leaderCodes: [string | null, string | null], decks: [string | null, string | null], names: [string, string], seats: [SeatSetup, SeatSetup]) => {
      setViews(null);
      setLogs({});
      await engineRef.current?.start(leaderCodes, decks, names, seats);
    },
    [],
  );

  const checkDeck = useCallback(async (text: string): Promise<DeckCheckResult> => {
    if (!engineRef.current) throw new Error("The Star Wars: Unlimited engine isn't running");
    return engineRef.current.checkDeck(text);
  }, []);

  const act = useCallback((seat: Seat, action: SwuAction) => engineRef.current?.dispatch(engineRef.current.act(seat, action)), []);
  const concede = useCallback((seat: Seat) => engineRef.current?.dispatch(engineRef.current.concede(seat)), []);

  const leave = useCallback(async () => {
    if (engineRef.current) await engineRef.current.end().catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : String(reason));
      setStatus("error");
    });
    setViews(null);
  }, []);

  return { status, error, leaders, cards, views, logs, rejection, start, checkDeck, act, concede, leave };
}
