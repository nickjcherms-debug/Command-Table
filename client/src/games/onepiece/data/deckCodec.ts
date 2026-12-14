import type { CardDefinition, DeckList } from "../engine/types";

export type DeckImportError = { code: "duplicateLeader" | "unknownLeader" | "invalidLine" | "unknownCard" | "missingLeader" | "clipboardUnavailable"; line?: number };

export interface DeckImportResult {
  deck: DeckList;
  errors: DeckImportError[];
}

export function exportDeckText(deck: DeckList, catalog: readonly CardDefinition[]): string {
  const byId = new Map(catalog.map((card) => [card.id, card]));
  const lines = [`Leader: ${deck.leaderId ? byId.get(deck.leaderId)?.cardNumber ?? deck.leaderId : ""}`];
  for (const [cardId, count] of Object.entries(deck.cards)) {
    const card = byId.get(cardId);
    lines.push(`${count}x ${card?.cardNumber ?? cardId}`);
  }
  return lines.join("\n");
}

export function importDeckText(text: string, catalog: readonly CardDefinition[]): DeckImportResult {
  const byNumber = new Map(catalog.map((card) => [card.cardNumber.toLocaleUpperCase(), card]));
  const deck: DeckList = { leaderId: null, cards: {} };
  const errors: DeckImportError[] = [];
  let sawLeader = false;

  for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const leaderLine = /^leader\s*:\s*(\S+)$/i.exec(line);
    if (leaderLine) {
      if (sawLeader) { errors.push({ code: "duplicateLeader", line: index + 1 }); continue; }
      sawLeader = true;
      const card = byNumber.get(leaderLine[1]!.toLocaleUpperCase());
      if (!card || card.type !== "Leader") errors.push({ code: "unknownLeader", line: index + 1 });
      else deck.leaderId = card.id;
      continue;
    }
    const entry = /^(\d+)\s*[x×]?\s+([A-Z0-9-]+)$/i.exec(line);
    if (!entry) { errors.push({ code: "invalidLine", line: index + 1 }); continue; }
    const count = Number(entry[1]);
    const card = byNumber.get(entry[2]!.toLocaleUpperCase());
    if (!card || card.type === "Leader") { errors.push({ code: "unknownCard", line: index + 1 }); continue; }
    deck.cards[card.id] = (deck.cards[card.id] ?? 0) + count;
  }

  if (!sawLeader) errors.push({ code: "missingLeader" });
  return { deck, errors };
}
