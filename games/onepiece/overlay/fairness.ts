// Upstream's bots read the whole match state, hidden cards included. Before a
// bot decides, the cards its seat can't see trade identities at random, so it
// still knows how many there are and what could be in the opponent's deck, but
// not what the opponent holds or what it will draw.
import type { MatchSeat, MatchState } from "../src/types.ts";

export function hideFrom(state: MatchState, seat: MatchSeat, random: () => number): MatchState {
  // Cards a pending choice shows this seat (a deck search, a revealed Life card) keep their identity.
  const shown = new Set(
    state.promptQueue
      .filter((prompt) => prompt.status === "pending" && prompt.seat === seat)
      .flatMap((prompt) => [prompt.sourceInstanceId, ...prompt.options.flatMap((option) => [option.id, option.value, option.targetId])]),
  );
  // As upstream's projection decides it: its own hand, and cards made public.
  const canSee = (id: string) => state.cards[id]!.publicKnowledge || (state.cards[id]!.zone === "hand" && state.cards[id]!.controller === seat);
  const cards = { ...state.cards };
  for (const player of Object.values(state.players)) {
    const hidden = [...player.hand, ...player.deck, ...player.life].filter((id) => !shown.has(id) && !canSee(id));
    const identities = hidden.map((id) => state.cards[id]!.cardId);
    for (let i = identities.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [identities[i], identities[j]] = [identities[j]!, identities[i]!];
    }
    hidden.forEach((id, i) => {
      cards[id] = { ...state.cards[id]!, cardId: identities[i]! };
    });
  }
  return { ...state, cards };
}
