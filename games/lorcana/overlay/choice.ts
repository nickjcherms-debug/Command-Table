// The engine's open questions to one seat ("choose a character", "discard 2
// cards", "look at the top 5 cards"), and the move that answers one. Candidates,
// limits and the move come from the engine's own prompt view
// (@tcg/lorcana-interaction), which its official client is built on.
import {
  buildPendingPromptQueue,
  buildPlayerInteractionView,
  type BuildPlayerInteractionViewOptions,
} from "@tcg/lorcana-interaction";
import type { LorcanaProjectedBoardView, PlayerId, ResolutionExecutionOptions } from "@tcg/lorcana-engine";
import type { CardInstanceId } from "@tcg/lorcana-types";
import type { AutomatedActionCandidate } from "#lorcana-automation-types";

/** One place a looked-at card may go. */
export interface ChoicePlace {
  id: string;
  /** "hand", "deck-top", "deck-bottom", "discard", "play", "inkwell", … */
  zone: string;
  min: number;
  /** Null when there is no limit. */
  max: number | null;
  /** Takes every looked-at card not placed elsewhere. */
  remainder: boolean;
  /** The looked-at cards that may go here. */
  cardIds: string[];
}

export interface Choice {
  /** The pending effect or triggered ability this answers. */
  id: string;
  /** The card whose effect asks. */
  sourceId: string;
  kind: "discard" | "target" | "look";
  min: number;
  max: number;
  /** A "may" effect that can still be refused. */
  canDecline: boolean;
  /**
   * What may be picked, cards and players: one list when any order will do, or one list per
   * pick when each has its own role ("move damage from one character to another").
   */
  candidates: string[][];
  /** Each pick's role, when the engine names it: "from", "to", … */
  roles?: string[];
  /** Looked-at cards, top of the deck first, and where they may go. */
  looked?: { cardIds: string[]; places: ChoicePlace[] };
}

/** Picks in order; or each looked-at card's place, nearest the top of the deck first; or a refusal. */
export type ChoiceAnswer =
  | { picks: string[] }
  | { places: { id: string; cardIds: string[] }[] }
  | { decline: true };

const same = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

function choiceFor(board: LorcanaProjectedBoardView, seat: PlayerId, id: string): Choice | undefined {
  const promptWith = (options: BuildPlayerInteractionViewOptions) =>
    buildPlayerInteractionView(board, seat, { pendingRequestId: id, ...options });
  const view = promptWith({});
  const prompt = view.activePrompt;
  if (!prompt || prompt.requestId !== id || view.viewerRole !== "chooser") return undefined;
  const pending = board.pendingEffects.length > 0;
  // "You may discard" is accepted or refused before it asks for the cards; from then on the engine wants them.
  const canDecline = view.submission.cancelPayload?.resolveOptional === false && !(pending && prompt.kind === "discard-choice");
  const base = { id, sourceId: String(prompt.sourceCardId), canDecline };

  if (prompt.kind === "scry-selection") {
    // The engine lists looked-at cards bottom first.
    const looked = [...prompt.scryRevealed!].reverse();
    const places = prompt.scryDestinations!.map(({ id, zone, min, max, remainder }) => ({
      id, zone, min, max, remainder,
      cardIds: looked.filter((card) => card.eligibleDestinationIds.includes(id)).map((card) => String(card.cardId)),
    }));
    return { ...base, kind: "look", min: 0, max: 0, candidates: [], looked: { cardIds: looked.map((card) => String(card.cardId)), places } };
  }

  if (prompt.kind !== "target-selection" && prompt.kind !== "discard-choice") return undefined;
  const discard = prompt.kind === "discard-choice";
  // "Discard until you have 2" waits in the bag without its count. Resolving it makes the engine ask for the exact number.
  if (discard && prompt.minSelections === 0 && !pending) return undefined;
  const max = prompt.maxSelections;
  const candidates = Array.from({ length: Math.max(max, 1) }, (_, picked) =>
    promptWith({ pendingSelectedCardIds: Array<CardInstanceId>(picked).fill("" as CardInstanceId) }).interactions.flatMap((option) =>
      option.kind === "select-card" ? [String(option.cardId)] : option.kind === "select-player" ? [String(option.playerId)] : [],
    ),
  );
  const steps = candidates.every((list) => same(list, candidates[0]!)) ? [candidates[0]!] : candidates;
  // Nothing (or too little) to choose: the planner's own action lets the effect fizzle.
  if (prompt.autoRejected || steps.some((list, i) => i < prompt.minSelections && list.length === 0) || new Set(steps.flat()).size < prompt.minSelections) return undefined;
  const roles = prompt.slots?.filter((slot) => !slot.autoResolved).map((slot) => slot.key);
  // Moving to a location counts only characters in its minimum, but needs the location too.
  const min = prompt.expectedSlottedKind === "move-to-location" ? Math.max(prompt.minSelections, roles!.length) : prompt.minSelections;
  return { ...base, kind: discard ? "discard" : "target", min, max, candidates: steps, roles };
}

/** The questions `seat` may answer now. Triggered abilities can be answered in any order. */
function openEntries(board: LorcanaProjectedBoardView, seat: PlayerId) {
  const queue = buildPendingPromptQueue(board);
  const entries = board.pendingEffects.length > 0 || board.pendingChoice ? (queue.active ? [queue.active] : []) : queue.entries;
  return entries.filter((entry) => entry.selectionContext.chooserId === seat);
}

/** Questions answered by picking cards or players. */
export function openChoices(board: LorcanaProjectedBoardView, seat: PlayerId): Choice[] {
  return openEntries(board, seat).flatMap((entry) => choiceFor(board, seat, entry.requestId) ?? []);
}

/**
 * "You may" and "choose one" questions, every answer as an action, and triggered
 * abilities that ask nothing until they start. The planner leaves out what it cannot
 * plan, sometimes everything, and fills in the rest of the answer itself.
 */
export function openOptions(board: LorcanaProjectedBoardView, seat: PlayerId): { id: string; action: AutomatedActionCandidate; label?: string }[] {
  const starts = board.pendingEffects.length > 0 || board.pendingChoice ? [] : board.bagEffects
    .filter(({ chooserId, selectionContext: asks }) => chooserId === seat && (!asks || (asks.kind === "discard-choice" && asks.minSelections === 0)))
    .map(({ id }) => ({ id, action: { family: "resolveBag" as const, bagId: id } }));
  const answers = openEntries(board, seat).flatMap(({ origin, requestId: id, selectionContext: asks }) => {
    const effect = origin === "bag" ? { family: "resolveBag" as const, bagId: id } : { family: "resolveEffect" as const, effectId: id };
    if (asks.kind === "optional-selection") return [true, false].map((resolveOptional) => ({ id, action: { ...effect, resolveOptional } }));
    if (asks.kind !== "choice-selection") return [];
    return asks.options.filter((option) => option.legal).map(({ index, label }) => ({ id, label, action: { ...effect, choiceIndex: index } }));
  });
  return [...starts, ...answers];
}

/** An answer that fits: as few cards as allowed, the first ones offered. */
export function firstAnswer({ looked, min, candidates }: Choice): ChoiceAnswer {
  if (!looked) {
    const picks = Array<string | undefined>(min).fill(undefined);
    const offered = (i: number) => candidates[i] ?? candidates[0]!;
    // The pick with the fewest cards to choose from goes first, so another pick does not take its only card.
    for (const i of [...picks.keys()].sort((a, b) => offered(a).length - offered(b).length)) picks[i] = offered(i).find((id) => !picks.includes(id));
    return picks.includes(undefined) ? { decline: true } : { picks: picks as string[] };
  }
  const left = new Set(looked.cardIds);
  const take = (place: ChoicePlace, limit?: number) => {
    const cardIds = place.cardIds.filter((id) => left.has(id)).slice(0, limit);
    for (const id of cardIds) left.delete(id);
    return { id: place.id, cardIds };
  };
  const chosen = looked.places.filter((place) => !place.remainder).map((place) => take(place, place.min));
  return { places: [...chosen, ...looked.places.filter((place) => place.remainder).map((place) => take(place, place.max ?? undefined))] };
}

/** The engine move for an answer, or why the answer does not fit the question. */
export function answerParams(
  board: LorcanaProjectedBoardView,
  seat: PlayerId,
  choice: Choice,
  answer: ChoiceAnswer,
): ResolutionExecutionOptions | string {
  let options: BuildPlayerInteractionViewOptions = {};
  if ("places" in answer) {
    const { looked } = choice;
    const placed = answer.places.flatMap((place) => place.cardIds);
    if (!looked || new Set(placed).size !== placed.length || placed.length > looked.cardIds.length) return "Each looked-at card goes to one place";
    if (answer.places.some(({ id, cardIds }) => !cardIds.every((card) => looked.places.find((place) => place.id === id)?.cardIds.includes(card)))) {
      return "A card cannot go there";
    }
    options = {
      // The engine puts cards on top one by one, so the last one ends up on top.
      pendingScryAssignments: looked.places.map(({ id, zone }) => {
        const cards = answer.places.find((place) => place.id === id)?.cardIds ?? [];
        return { id, zone, cards: zone === "deck-top" ? [...cards].reverse() : cards };
      }),
    };
  } else if ("picks" in answer) {
    const { picks } = answer;
    if (choice.looked || picks.length < choice.min || picks.length > choice.max) return `Choose ${choice.min} to ${choice.max}`;
    if (new Set(picks).size !== picks.length) return "Each card can be chosen only once";
    if (!picks.every((id, i) => (choice.candidates[i] ?? choice.candidates[0]!).includes(id))) return "That cannot be chosen";
    const players = new Set(board.playerOrder.map(String));
    options = {
      pendingSelectedCardIds: picks.filter((id) => !players.has(id)) as CardInstanceId[],
      pendingSelectedPlayerIds: picks.filter((id) => players.has(id)) as PlayerId[],
    };
  }
  const { submission, activePrompt } = buildPlayerInteractionView(board, seat, { pendingRequestId: choice.id, ...options });
  const params = "decline" in answer ? submission.cancelPayload : submission.submitPayload;
  if (!params) return "That answer does not fit the question";
  // The moves read chosen players from `targets`, and refuse a role the card fills itself
  // ("move damage to this character"), so both go as a plain list, as the planner sends them.
  const plain = params.playerTargets || activePrompt?.slots?.some((slot) => slot.autoResolved);
  return plain && "picks" in answer ? { targets: answer.picks as PlayerId[] } : params;
}
