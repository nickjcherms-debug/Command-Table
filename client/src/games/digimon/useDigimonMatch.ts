import { useCallback, useEffect, useRef, useState } from "react";

import { DigimonEngine } from "./engine/DigimonEngine";
import type { CardInfo, DecisionRequest, EngineEvent, Intent, MatchSnapshot, PrebuiltDeck, Seat, SeatSetup, SeatView } from "./engine/types";

export type EngineStatus = "loading" | "ready" | "error";

export interface DigimonMatchState {
  views: Partial<Record<Seat, SeatView>>;
  decisions: Partial<Record<Seat, DecisionRequest>>;
  log: EngineEvent[];
  lastRejection: { seat: Seat; intent: string; reason: string } | null;
}

const EMPTY_MATCH: DigimonMatchState = { views: {}, decisions: {}, log: [], lastRejection: null };
const LOG_LIMIT = 80;

export function useDigimonMatch() {
  const engineRef = useRef<DigimonEngine | null>(null);
  const [status, setStatus] = useState<EngineStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [decks, setDecks] = useState<PrebuiltDeck[]>([]);
  const [cards, setCards] = useState<Record<string, CardInfo>>({});
  const [match, setMatch] = useState<DigimonMatchState | null>(null);

  useEffect(() => {
    const engine = new DigimonEngine();
    engineRef.current = engine;
    engine.onFailure((reason) => {
      setError(reason.message);
      setStatus("error");
      setMatch(null);
    });
    const stop = engine.onSnapshot((snapshot: MatchSnapshot) => {
      if (Object.keys(snapshot.cards).length > 0) setCards((known) => ({ ...known, ...snapshot.cards }));
      setMatch((previous) => {
        const base = previous ?? EMPTY_MATCH;
        const next = (base.log.at(-1)?.seq ?? -1) + 1;
        return {
          views: snapshot.views,
          decisions: snapshot.decisions,
          log: snapshot.events.length > 0 ? [...base.log, ...snapshot.events.map((event, i) => ({ ...event, seq: next + i }))].slice(-LOG_LIMIT) : base.log,
          lastRejection: snapshot.rejections.at(-1) ?? base.lastRejection,
        };
      });
    });
    engine.decks().then(
      (list) => {
        if (engineRef.current !== engine) return;
        setDecks(list);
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

  const loadCards = useCallback(async (cardIds: string[]) => {
    const engine = engineRef.current;
    if (!engine || cardIds.length === 0) return;
    const found = await engine.cards(cardIds);
    setCards((known) => ({ ...known, ...found }));
  }, []);

  const start = useCallback(async (seats: [SeatSetup, SeatSetup]) => {
    const engine = engineRef.current;
    if (!engine) return;
    setMatch(EMPTY_MATCH);
    await engine.start(Math.floor(Math.random() * 2 ** 31), seats);
  }, []);

  const submit = useCallback((seat: Seat, intent: Intent) => {
    engineRef.current?.dispatch(engineRef.current.submit(seat, intent));
  }, []);

  const matchLog = useCallback(async () => JSON.stringify(await engineRef.current?.log(), null, 1), []);

  const leave = useCallback(async () => {
    if (engineRef.current) await engineRef.current.end().catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : String(reason));
      setStatus("error");
    });
    setMatch(null);
  }, []);

  const clearRejection = useCallback(() => {
    setMatch((current) => (current ? { ...current, lastRejection: null } : current));
  }, []);

  return { status, error, decks, cards, match, loadCards, start, submit, leave, clearRejection, matchLog };
}
