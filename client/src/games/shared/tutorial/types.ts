/**
 * The shared beginner kit for the hub games: a guided first game (spotlight
 * steps), in-game hints with a "?" explain mode, and rules primer pages. Each
 * game writes its own steps, hints and chapters; the kit only shows them.
 */

/** One spotlight step of a guided game, over a game's seat view `V`. */
export interface TourStep<V> {
  id: string;
  title: string;
  body: string;
  /** The `data-tour` key of the element to light up; none shows the card alone. */
  target?: string;
  /**
   * The step is finished once this holds for a new view; `start` is the view
   * when the step began. A step without it is read and finished with Next.
   */
  done?: (view: V, start: V) => boolean;
  /** The step waits (the tour steps aside) until this holds, e.g. the person's turn. */
  ready?: (view: V) => boolean;
  /** What "Do it for me" plays, if the step has an action; null when it can't now. */
  doIt?: (view: V) => (() => void) | null;
}

/** A chapter of a rules primer. */
export interface PrimerChapter {
  title: string;
  /** Short paragraphs. */
  body: string[];
  /** A made-up card with each corner explained. */
  sample?: SampleCardSpec;
  /** A one-question check with its answer. */
  tryIt?: { question: string; answer: string };
}

export interface SampleCardSpec {
  name: string;
  typeLine: string;
  text: string;
  /** Values printed in each corner (blank corners are left empty). */
  corners: { topLeft?: string; topRight?: string; bottomLeft?: string; bottomRight?: string };
  /** What each corner means, in reading order. */
  legend: { where: string; name: string; text: string }[];
  note: string;
}
