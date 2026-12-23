import type { CardDefinition, DeckIssue, DeckList } from "./types";

/** The deck builder's own check, for its messages. The engine checks the deck again before a match. */
export function validateDeck(deck: DeckList, catalog: ReadonlyMap<string, CardDefinition>): DeckIssue[] {
  const issues: DeckIssue[] = [];
  const leader = deck.leaderId ? catalog.get(deck.leaderId) : undefined;
  if (!leader) issues.push({ code: "leader_missing" });
  else if (leader.type !== "Leader") issues.push({ code: "leader_type", cardId: leader.id });
  const count = Object.values(deck.cards).reduce((sum, n) => sum + (Number.isInteger(n) && n > 0 ? n : 0), 0);
  if (count !== 50) issues.push({ code: "count", count });
  const copiesByCardNumber = new Map<string, { total: number; cardId: string }>();
  for (const [cardId, n] of Object.entries(deck.cards)) {
    const card = catalog.get(cardId);
    if (!card) { issues.push({ code: "unknown_card", cardId }); continue; }
    if (!Number.isInteger(n) || n < 1) issues.push({ code: "copies", cardId, count: n });
    if (card.type === "Leader") issues.push({ code: "leader_type", cardId });
    const copies = copiesByCardNumber.get(card.cardNumber) ?? { total: 0, cardId };
    copies.total += Number.isInteger(n) && n > 0 ? n : 0;
    copiesByCardNumber.set(card.cardNumber, copies);
    if (leader && card.colors.some((color) => !leader.colors.includes(color))) issues.push({ code: "color", cardId });
  }
  for (const copies of copiesByCardNumber.values()) if (copies.total > 4) issues.push({ code: "copies", cardId: copies.cardId, count: copies.total });
  return issues;
}
