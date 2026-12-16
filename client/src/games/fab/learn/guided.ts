import type { TFunction } from "i18next";

import type { TourStep } from "../../shared/tutorial/types";
import type { ActionView, Seat, SeatView } from "../engine/types";

/**
 * The guided first game: Bravo (a Guardian with big, simple attacks) against
 * the easy AI. This shuffle lets you go first, attack and pitch on your first
 * turn, and gets attacked back, so every step comes up.
 */
export const GUIDED_SEED = "commandtable-guided-fab-8";
export const GUIDED_DECKS: [string, string] = ["cc-coverage-bravo-showstopper", "cc-edinburgh-1st-gravy-bones"];

const other = (seat: Seat): Seat => (seat === "player_one" ? "player_two" : "player_one");
const yourAction = (view: SeatView) => !view.ended && view.actor === view.seat && view.activeSeat === view.seat;
const find = (view: SeatView, test: (action: ActionView) => boolean) => view.actions.find(test);
const has = (view: SeatView, test: (action: ActionView) => boolean) => view.actions.some(test);
/** The engine names a play that attacks a hero "Play X → Hero". */
const isAttackPlay = (action: ActionView) => action.move === "begin-play" && action.label.includes("→");
const isPitch = (action: ActionView) => action.move === "answer-decision" && /^Pitch /.test(action.label);
const plainEndTurn = (action: ActionView) => action.move === "end-turn" && action.cardIds.length === 0;
const pitched = (view: SeatView) => view.players[view.seat].pitch.length;
const chainOpen = (view: SeatView) => view.combat?.open === true;
/** The move that keeps a fight going: pass priority, or else the first answer to the engine's question. */
const keepGoing = (view: SeatView) =>
  find(view, (a) => a.move === "pass") ?? find(view, (a) => a.move === "answer-decision" && !/^Cancel /.test(a.label));
const run = (act: (index: number, stateId: number) => void, view: SeatView, action: ActionView | undefined) => (action ? () => act(action.index, view.stateId) : null);

/** The steps of the Flesh and Blood guided first game, over the engine's seat view. */
export function guidedSteps(t: TFunction<"fab">, act: (index: number, stateId: number) => void): TourStep<SeatView>[] {
  return [
    { id: "goal", title: t("guided.goal.title"), body: t("guided.goal.body"), target: "hero-them" },
    { id: "points", title: t("guided.points.title"), body: t("guided.points.body"), target: "hud-you", ready: yourAction },
    {
      id: "attack",
      title: t("guided.attack.title"),
      body: t("guided.attack.body"),
      target: "hand",
      ready: (view) => yourAction(view) && has(view, isAttackPlay),
      done: (view, start) => has(view, isPitch) || pitched(view) > pitched(start) || chainOpen(view),
      doIt: (view) => run(act, view, find(view, isAttackPlay)),
    },
    {
      id: "pitch",
      title: t("guided.pitch.title"),
      body: t("guided.pitch.body"),
      target: "page",
      ready: (view) => has(view, isPitch) || chainOpen(view),
      done: (view, start) => pitched(view) > pitched(start) || (!has(view, isPitch) && chainOpen(view)),
      doIt: (view) => run(act, view, find(view, isPitch)),
    },
    {
      id: "resolve",
      title: t("guided.resolve.title"),
      body: t("guided.resolve.body"),
      target: "combat",
      ready: (view) => view.activeSeat === view.seat,
      done: (view, start) => !chainOpen(view) || view.players[other(view.seat)].life < start.players[other(view.seat)].life,
      doIt: (view) => (view.actor === view.seat ? run(act, view, keepGoing(view)) : null),
    },
    {
      id: "endTurn",
      title: t("guided.endTurn.title"),
      body: t("guided.endTurn.body"),
      target: "flow",
      ready: (view) => yourAction(view) && !chainOpen(view) && has(view, plainEndTurn),
      done: (view) => view.activeSeat !== view.seat,
      doIt: (view) => run(act, view, find(view, plainEndTurn) ?? keepGoing(view)),
    },
    {
      id: "defend",
      title: t("guided.defend.title"),
      body: t("guided.defend.body"),
      target: "hand",
      ready: (view) => !view.ended,
      // Ends at your next turn, whether or not you blocked.
      done: (view, start) => view.activeSeat === view.seat && view.turn > start.turn,
      doIt: (view) => (view.actor === view.seat ? run(act, view, keepGoing(view)) : null),
    },
    { id: "done", title: t("guided.done.title"), body: t("guided.done.body") },
  ];
}

/** The hint line for this moment of a game, or null. */
export function fabHint(t: TFunction<"fab">, view: SeatView): string | null {
  if (view.ended) return null;
  const you = view.seat;
  if (view.actor !== you) return view.combat?.active?.attacker && view.combat.active.attacker !== you ? t("hints.theirAttack") : t("hints.theirTurn");
  if (has(view, (a) => a.move === "defend")) return t("hints.defend");
  if (has(view, isPitch)) return t("hints.pitch");
  if (has(view, (a) => a.move === "answer-decision")) return t("hints.decision");
  if (chainOpen(view)) return t("hints.chain");
  if (has(view, (a) => a.move === "begin-play")) return t("hints.play");
  if (has(view, (a) => a.move === "end-turn" && a.cardIds.length > 0)) return t("hints.arsenal");
  return t("hints.endTurn");
}

export const EXPLAIN_KEYS = ["hero", "life", "points", "counts", "weapons", "equipment", "arena", "arsenal", "pitch", "graveyard", "combat", "hand"] as const;
export type ExplainKey = (typeof EXPLAIN_KEYS)[number];

export function explainText(t: TFunction<"fab">, key: string): string | null {
  return (EXPLAIN_KEYS as readonly string[]).includes(key) ? t(`explain.${key as ExplainKey}`) : null;
}
