import type { TFunction } from "i18next";

import type { TourStep } from "../../shared/tutorial/types";
import type { ActionView, PromptAnswer, PromptView, Seat, SeatView } from "../engine/types";

/** The guided first game: the starter deck against the AI on easy, always the same shuffle. */
export const GUIDED_SEED = "commandtable-guided-1";
export const GUIDED_DECKS: [string, string] = ["ST01", "red-aggro"];

export interface GuidedHandlers {
  act: (index: number, stateId: number) => void;
  answer: (answer: PromptAnswer, stateId: number) => void;
}

const other = (seat: Seat): Seat => (seat === "south" ? "north" : "south");
const yourMain = (view: SeatView) => view.actor === view.seat && view.activeSeat === view.seat && !view.prompt && view.status === "active";
const has = (view: SeatView, type: string) => view.actions.some((action) => action.type === type);
const first = (view: SeatView, test: (action: ActionView) => boolean) => view.actions.find(test);
const characters = (view: SeatView) => view.players[view.seat].characters.filter(Boolean).length;
const donOnBoard = (view: SeatView) => {
  const you = view.players[view.seat];
  return you.leader.attachedDon + you.characters.reduce((sum, card) => sum + (card?.attachedDon ?? 0), 0);
};
const play = (handlers: GuidedHandlers, view: SeatView, action: ActionView | undefined) => (action ? () => handlers.act(action.index, view.stateId) : null);

/**
 * The steps of the guided first game. Each step names the table element it
 * lights up and the moment it applies to; it ends when the person does what
 * it asks. Every step reads the engine's view and plays the engine's own moves.
 */
export function guidedSteps(t: TFunction<"onepiece">, handlers: GuidedHandlers): TourStep<SeatView>[] {
  return [
    { id: "goal", title: t("guided.goal.title"), body: t("guided.goal.body"), target: "side-them" },
    {
      id: "setup",
      title: t("guided.setup.title"),
      body: t("guided.setup.body"),
      target: "flow",
      ready: (view) => view.status === "setup" ? view.actor === view.seat : true,
      done: (view) => view.status !== "setup",
      doIt: (view) =>
        play(handlers, view, first(view, (a) => a.type === "keepHand") ?? first(view, (a) => a.type === "chooseFirstPlayer" && !/^Let /.test(a.label)) ?? view.actions[0]),
    },
    { id: "leader", title: t("guided.leader.title"), body: t("guided.leader.body"), target: "side-you", ready: (view) => view.status === "active" },
    { id: "don", title: t("guided.don.title"), body: t("guided.don.body"), target: "hud-you", ready: yourMain },
    {
      id: "play",
      title: t("guided.play.title"),
      body: t("guided.play.body"),
      target: "hand",
      ready: (view) => yourMain(view) && has(view, "playCard"),
      done: (view, start) =>
        characters(view) > characters(start) ||
        (view.players[view.seat].stage !== null && start.players[view.seat].stage === null) ||
        view.players[view.seat].trash.length > start.players[view.seat].trash.length,
      doIt: (view) => play(handlers, view, first(view, (a) => a.type === "playCard")),
    },
    {
      id: "giveDon",
      title: t("guided.giveDon.title"),
      body: t("guided.giveDon.body"),
      target: "side-you",
      ready: (view) => yourMain(view) && has(view, "attachDon"),
      done: (view, start) => donOnBoard(view) > donOnBoard(start),
      doIt: (view) => play(handlers, view, first(view, (a) => a.type === "attachDon")),
    },
    {
      id: "endFirst",
      title: t("guided.endFirst.title"),
      body: t("guided.endFirst.body"),
      target: "flow",
      ready: (view) => yourMain(view) && has(view, "endTurn"),
      done: (view) => view.activeSeat !== view.seat,
      doIt: (view) => play(handlers, view, first(view, (a) => a.type === "endTurn")),
    },
    {
      id: "attack",
      title: t("guided.attack.title"),
      body: t("guided.attack.body"),
      target: "side-you",
      ready: (view) => yourMain(view) && has(view, "declareAttack"),
      done: (view, start) => view.battle !== null || view.players[other(view.seat)].lifeCount < start.players[other(view.seat)].lifeCount,
      doIt: (view) => {
        const leader = view.players[other(view.seat)].leader.instanceId;
        return play(handlers, view, first(view, (a) => a.type === "declareAttack" && a.targetId === leader) ?? first(view, (a) => a.type === "declareAttack"));
      },
    },
    {
      id: "defend",
      title: t("guided.defend.title"),
      body: t("guided.defend.body"),
      target: "prompt",
      ready: (view) => view.status === "active",
      // Ends at your next turn, whether or not the AI attacked you.
      done: (view, start) => view.activeSeat === view.seat && view.turn > start.turn && !view.prompt,
      doIt: (view) => (view.prompt && view.actor === view.seat ? () => handlers.answer(simplestAnswer(view.prompt!), view.stateId) : null),
    },
    { id: "done", title: t("guided.done.title"), body: t("guided.done.body") },
  ];
}

/** The plainest answer to a question: pass when passing is allowed, else the first choices. */
export function simplestAnswer(prompt: PromptView): PromptAnswer {
  const enabled = prompt.options.filter((option) => option.enabled !== false);
  if (prompt.choiceKind === "selectCards" || prompt.choiceKind === "selectTargets" || prompt.choiceKind === "costPayment") {
    return { selectedIds: enabled.slice(0, prompt.minSelections).map((option) => option.id) };
  }
  if (prompt.choiceKind === "orderCards") return { selectedIds: enabled.map((option) => option.id) };
  return { optionId: enabled[0]?.id };
}

/** The hint line for this moment of a game, or null. */
export function oneHint(t: TFunction<"onepiece">, view: SeatView): string | null {
  if (view.ended) return null;
  const you = view.seat;
  if (view.prompt && view.actor === you) {
    if (view.battle && view.battle.defendingSeat === you) return t("hints.defend");
    return t("hints.prompt");
  }
  if (view.status === "setup") return t("hints.setup");
  if (view.actor !== you) return view.battle ? t("hints.battle") : t("hints.theirTurn");
  if (!has(view, "declareAttack") && view.turn <= 2) return t("hints.firstTurn");
  if (has(view, "playCard")) return t("hints.play");
  if (has(view, "attachDon")) return t("hints.don");
  if (has(view, "declareAttack")) return t("hints.attack");
  return t("hints.endTurn");
}

/** Table parts the "?" explain mode knows. */
export const EXPLAIN_KEYS = ["leader", "life", "don", "characters", "stage", "trash", "hand", "battle", "log", "deck", "prompt"] as const;
export type ExplainKey = (typeof EXPLAIN_KEYS)[number];

export function explainText(t: TFunction<"onepiece">, key: string): string | null {
  return (EXPLAIN_KEYS as readonly string[]).includes(key) ? t(`explain.${key as ExplainKey}`) : null;
}
