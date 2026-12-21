// Saved and imported Star Wars: Unlimited decks: SWUDB / Karabast JSON
// ({ leader, base, deck, sideboard }, set codes like "SOR_005"), checked with
// forceteki's own deck validator before a match uses them.
"use strict";

const { DeckValidator } = require("../build/server/utils/deck/DeckValidator.js");

let validator;
const validatorFor = (getter) => (validator ??= DeckValidator.createAsync(getter));

const entry = (value) =>
  value && typeof value === "object" && typeof value.id === "string" && Number.isInteger(value.count ?? 1) ? { id: value.id, count: value.count ?? 1 } : null;

/** A decklist from pasted text, or the reason it isn't one. */
function parseDeckText(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return { error: "notJson" };
  }
  const leader = entry(value?.leader);
  const base = entry(value?.base);
  const deck = Array.isArray(value?.deck) ? value.deck.map(entry) : null;
  const sideboard = Array.isArray(value?.sideboard) ? value.sideboard.map(entry) : [];
  if (!leader || !base || !deck || deck.includes(null) || sideboard.includes(null)) return { error: "shape" };
  return {
    deck: {
      metadata: { name: typeof value?.metadata?.name === "string" ? value.metadata.name.slice(0, 80) : "Deck", author: "" },
      leader,
      base,
      deck,
      sideboard,
    },
  };
}

/**
 * Checks a pasted deck for open play (every released card). Errors make it
 * unplayable; `unimplemented` lists cards the engine doesn't fully support yet.
 */
async function checkDeck(getter, text) {
  const parsed = parseDeckText(text);
  if (!parsed.deck) return { ok: false, cards: 0, errors: [parsed.error], unimplemented: [] };
  const deckValidator = await validatorFor(getter);
  const failures = deckValidator.validateSwuDbDeck(parsed.deck, { format: "open", cardPool: "unlimited" });
  const errors = Object.entries(failures)
    .filter(([, detail]) => detail !== undefined && detail !== false && !(Array.isArray(detail) && detail.length === 0))
    .map(([reason, detail]) => (Array.isArray(detail) ? `${reason}: ${detail.map((d) => d.card?.name ?? d.name ?? d.id ?? "").filter(Boolean).join(", ")}` : reason));
  const unimplemented = deckValidator.getUnimplementedCardsInDeck(parsed.deck).map((card) => card.name);
  const cards = parsed.deck.deck.reduce((sum, card) => sum + card.count, 0);
  return { ok: errors.length === 0, cards, errors, unimplemented, name: parsed.deck.metadata.name };
}

module.exports = { parseDeckText, checkDeck };
