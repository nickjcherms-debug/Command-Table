import { useCallback, useEffect, useRef, useState } from "react";

import type { TourStep } from "./types";

/**
 * Walks a list of steps over a stream of views. A step with `done` finishes by
 * itself once the game reaches it (judged against the view the step started
 * from); a step without it, or one revisited with Back, finishes with Next.
 */
export function useTour<V>(steps: TourStep<V>[], view: V | undefined, active: boolean, ended = false) {
  const [index, setIndex] = useState(0);
  // A step revisited with Back is for reading again: it waits for Next.
  const [revisit, setRevisit] = useState<number | null>(null);
  const startRef = useRef<{ index: number; view: V } | null>(null);
  // Once a step has started it stays on screen until done, even if the moment
  // passes (ending the turn opens the end-of-turn questions, say).
  const [started, setStarted] = useState<number | null>(null);

  // A game that ends mid-tour goes straight to the last step (the wrap-up).
  useEffect(() => {
    if (active && ended && index < steps.length - 1) {
      setRevisit(steps.length - 1);
      setIndex(steps.length - 1);
    }
  }, [active, ended, index, steps.length]);

  useEffect(() => {
    if (!active || !view || index >= steps.length) return;
    const step = steps[index]!;
    // A step starts at the first view where it applies...
    if (startRef.current?.index !== index) {
      if (step.ready && !step.ready(view)) return;
      startRef.current = { index, view };
      setStarted(index);
    }
    // ...and, once started, is checked on every view: doing what it asks
    // (ending the turn, say) often makes it stop applying.
    if (revisit === index || !step.done) return;
    if (step.done(view, startRef.current.view)) setIndex(index + 1);
  }, [active, view, index, steps, revisit]);

  const next = useCallback(() => {
    setRevisit(null);
    setIndex((i) => Math.min(i + 1, steps.length));
  }, [steps.length]);
  const back = useCallback(() => {
    const previous = Math.max(0, index - 1);
    setRevisit(previous);
    setIndex(previous);
  }, [index]);

  const step = index < steps.length ? steps[index]! : null;
  const ready = step && view ? ended || started === index || (step.ready ? step.ready(view) : true) : false;
  /** Whether this step finishes by itself (so Next is hidden). */
  const waitsForAction = Boolean(step?.done) && revisit !== index;
  return { index, step, ready, waitsForAction, finished: index >= steps.length, next, back };
}
