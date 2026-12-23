import { useCallback, useEffect, useRef, useState } from "react";

import type { DeckCheckResult } from "../shared/decks/types";
import { OnePieceEngine } from "./engine/OnePieceEngine";
import type { CardInfo, PrebuiltDeck, PromptAnswer, Seat, SeatSetup, SeatView } from "./engine/types";

export type EngineStatus = "loading" | "ready" | "error";

export function useOnePieceMatch() {
  const engineRef = useRef<OnePieceEngine | null>(null);
  const [status, setStatus] = useState<EngineStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [decks, setDecks] = useState<PrebuiltDeck[]>([]);
  const [cards, setCards] = useState<Record<string, CardInfo>>({});
  const [views, setViews] = useState<Partial<Record<Seat, SeatView>> | null>(null);
  const [rejection, setRejection] = useState<string | null>(null);

  useEffect(() => {
    const engine = new OnePieceEngine();
    engineRef.current = engine;
    engine.onFailure((reason) => {
      setError(reason.message);
      setStatus("error");
      setViews(null);
    });
    const stop = engine.onSnapshot((snapshot) => {
      if (Object.keys(snapshot.cards).length > 0) setCards((known) => ({ ...known, ...snapshot.cards }));
      setViews(snapshot.views);
      setRejection(snapshot.rejection ?? null);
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

  const start = useCallback(async (deckIds: [string, string], seats: [SeatSetup, SeatSetup]) => {
    setViews(null);
    await engineRef.current?.start(deckIds, seats);
  }, []);

  const act = useCallback((seat: Seat, index: number, stateId: number) => engineRef.current?.dispatch(engineRef.current.act(seat, index, stateId)), []);
  const answer = useCallback((seat: Seat, reply: PromptAnswer, stateId: number) => engineRef.current?.dispatch(engineRef.current.answer(seat, reply, stateId)), []);
  const concede = useCallback((seat: Seat) => engineRef.current?.dispatch(engineRef.current.concede(seat)), []);

  const leave = useCallback(async () => {
    if (engineRef.current) await engineRef.current.end().catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : String(reason));
      setStatus("error");
    });
    setViews(null);
  }, []);

  const checkDeck = useCallback(async (text: string): Promise<DeckCheckResult> => {
    if (!engineRef.current) throw new Error("The One Piece engine isn't running");
    return engineRef.current.checkDeck(text);
  }, []);

  return { status, error, decks, cards, views, rejection, start, checkDeck, act, answer, concede, leave };
}
