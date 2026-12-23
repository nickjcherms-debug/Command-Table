import { useCallback, useEffect, useRef, useState } from "react";

import type { DeckCheckResult } from "../shared/decks/types";
import { LorcanaEngine } from "./engine/LorcanaEngine";
import type { CardInfo, ChoiceAnswer, PrebuiltDeck, Seat, SeatSetup, SeatView } from "./engine/types";

export type EngineStatus = "loading" | "ready" | "error";

export function useLorcanaMatch() {
  const engineRef = useRef<LorcanaEngine | null>(null);
  const [status, setStatus] = useState<EngineStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [decks, setDecks] = useState<PrebuiltDeck[]>([]);
  const [cards, setCards] = useState<Record<string, CardInfo>>({});
  const [views, setViews] = useState<Partial<Record<Seat, SeatView>> | null>(null);
  const [rejection, setRejection] = useState<string | null>(null);

  useEffect(() => {
    const engine = new LorcanaEngine();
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

  const start = useCallback(async (deckLists: [string, string], seats: [SeatSetup, SeatSetup]) => {
    setViews(null);
    await engineRef.current?.start(deckLists, seats);
  }, []);

  const act = useCallback((seat: Seat, index: number, stateId: number) => engineRef.current?.dispatch(engineRef.current.act(seat, index, stateId)), []);
  const alterHand = useCallback((seat: Seat, cardIds: string[], stateId: number) => engineRef.current?.dispatch(engineRef.current.alterHand(seat, cardIds, stateId)), []);
  const choose = useCallback((seat: Seat, choiceId: string, answer: ChoiceAnswer, stateId: number) => engineRef.current?.dispatch(engineRef.current.choose(seat, choiceId, answer, stateId)), []);
  const pass = useCallback((seat: Seat) => engineRef.current?.dispatch(engineRef.current.pass(seat)), []);
  const concede = useCallback((seat: Seat) => engineRef.current?.dispatch(engineRef.current.concede(seat)), []);

  const leave = useCallback(async () => {
    if (engineRef.current) await engineRef.current.end().catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : String(reason));
      setStatus("error");
    });
    setViews(null);
  }, []);

  const checkDeck = useCallback(async (text: string): Promise<DeckCheckResult> => {
    if (!engineRef.current) throw new Error("The Lorcana engine isn't running");
    return engineRef.current.checkDeck(text);
  }, []);

  return { status, error, decks, cards, views, rejection, start, checkDeck, act, alterHand, choose, pass, concede, leave };
}
