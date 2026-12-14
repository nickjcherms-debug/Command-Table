// Deck building for Command Table's Digimon screens: card search, deck checks,
// and deck-list import/export. The rules come from the pinned Aegis build: its
// card registry, banlist copy limits and server-side deck validator.
import { allCards, CardKind, formatCopyLimit, getCardDefinition, type CardDefinition } from "@aegis/shared";
import { validateDecklist } from "#api/engine/deckValidation";
import { cardInfo, type CardInfo } from "./catalog.js";

export const MAIN_DECK_SIZE = 50;
export const EGG_DECK_MAX = 5;

export interface Decklist {
  mainDeck: string[];
  eggDeck: string[];
}

export interface CardSearch {
  /** Words matched against name, card number, types, traits and effect text. */
  text?: string;
  colors?: string[];
  kinds?: ("Digimon" | "Tamer" | "Option" | "DigiEgg")[];
  levels?: number[];
  /** Set code prefix, e.g. "BT1" or "EX12". */
  set?: string;
  offset?: number;
  limit?: number;
}

export interface CardSearchResult {
  total: number;
  cards: CardInfo[];
}

export interface DeckCheck {
  ok: boolean;
  /** Aegis's reason when the deck is not legal. */
  reason?: string;
  mainCount: number;
  eggCount: number;
  /** Copies of each card id allowed in this deck (banlist-aware). */
  copyLimits: Record<string, number>;
}

export interface DeckImport extends Decklist {
  /** Lines whose card number the engine doesn't know. */
  skipped: number;
  /** Copies dropped because a deck or the copy limit was full. */
  trimmed: number;
}

function kindOf(definition: CardDefinition): "Digimon" | "Tamer" | "Option" | "DigiEgg" {
  if (definition.kinds.includes(CardKind.DigiEgg)) return "DigiEgg";
  if (definition.kinds.includes(CardKind.Tamer)) return "Tamer";
  if (definition.kinds.includes(CardKind.Option)) return "Option";
  return "Digimon";
}

let deckable: CardDefinition[] | undefined;
/** Cards a player can build with: no tokens, nothing with a zero copy limit. Sorted by card number. */
function deckableCards(): CardDefinition[] {
  deckable ??= allCards()
    .filter((definition) => !definition.isToken && definition.maxCountInDeck > 0)
    .sort((a, b) => a.cardId.localeCompare(b.cardId, "en", { numeric: true }));
  return deckable;
}

function searchText(definition: CardDefinition): string {
  return [
    definition.cardId,
    definition.nameEn,
    ...(definition.forms ?? []),
    ...(definition.attributes ?? []),
    ...(definition.types ?? []),
    definition.effectText ?? "",
    definition.inheritedEffectText ?? "",
    definition.securityEffectText ?? "",
  ]
    .join(" ")
    .toLowerCase();
}

/** Cards matching every given filter, in card-number order. */
export function searchCards(query: CardSearch = {}): CardSearchResult {
  const words = (query.text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const set = query.set?.toUpperCase();
  const matches = deckableCards().filter((definition) => {
    if (set && !definition.cardId.toUpperCase().startsWith(`${set}-`)) return false;
    if (query.kinds?.length && !query.kinds.includes(kindOf(definition))) return false;
    if (query.colors?.length && !definition.colors.some((color) => query.colors!.includes(String(color)))) return false;
    if (query.levels?.length && (definition.level == null || !query.levels.includes(definition.level))) return false;
    if (words.length) {
      const text = searchText(definition);
      if (!words.every((word) => text.includes(word))) return false;
    }
    return true;
  });
  const offset = Math.max(0, query.offset ?? 0);
  const limit = Math.min(200, Math.max(1, query.limit ?? 60));
  return {
    total: matches.length,
    cards: matches.slice(offset, offset + limit).flatMap((definition) => cardInfo(definition.cardId) ?? []),
  };
}

/** Whether the deck is legal to play, by Aegis's own server-side validator. */
export function checkDeck(deck: Decklist): DeckCheck {
  const copyLimits: Record<string, number> = {};
  for (const cardId of new Set([...deck.mainDeck, ...deck.eggDeck])) copyLimits[cardId] = copyLimit(cardId);
  const result = validateDecklist(deck);
  return {
    ok: result.ok,
    ...(result.ok ? {} : { reason: result.reason }),
    mainCount: deck.mainDeck.length,
    eggCount: deck.eggDeck.length,
    copyLimits,
  };
}

/** Which part of a deck a card goes in: Digi-Eggs to the egg deck, everything else to the main deck. */
export function deckSection(cardId: string): "eggDeck" | "mainDeck" | null {
  const definition = getCardDefinition(cardId);
  if (!definition) return null;
  return kindOf(definition) === "DigiEgg" ? "eggDeck" : "mainDeck";
}

function copyLimit(cardId: string): number {
  const printed = getCardDefinition(cardId)?.maxCountInDeck ?? 0;
  return Math.min(printed, formatCopyLimit(cardId, "standard"));
}

/** A card number such as BT1-009, ST24-04, P-001 or EX13-076, with an optional _P1 alternate-art suffix. */
const CARD_NUMBER = /\b([A-Z]{1,3}\d{0,2}-\d{2,3})(?:_P\d+)?\b/gi;
const COPY_COUNT = /^x?(\d{1,2})x?$/i;

/** ST01-01 and st1-01 both mean ST1-01. */
function normalizeCardNumber(code: string): string {
  return code.toUpperCase().replace(/_P\d+$/, "").replace(/^([A-Z]+)0+(\d)/, "$1$2");
}

/** Tabletop Simulator codes are a JSON array with one card number per copy (and maybe an "Exported from ..." header). */
function tabletopEntries(text: string): { code: string; count: number }[] | undefined {
  if (!text.startsWith("[")) return undefined;
  const items = [...text.matchAll(/"([^"]*)"/g)].map((match) => match[1]!.trim());
  return items.length ? items.filter((item) => !/^exported from\b/i.test(item)).map((code) => ({ code, count: 1 })) : undefined;
}

/** One card per line with its count before or after, in any column order; lines without a card number are headers or comments. */
function textEntries(text: string): { code: string; count: number }[] {
  const entries: { code: string; count: number }[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("//") || line.startsWith("#")) continue;
    const code = [...line.matchAll(CARD_NUMBER)].at(-1);
    if (!code) continue;
    const tokens = line.replace(code[0], " ").split(/\s+/).filter(Boolean);
    const counts = tokens.flatMap((token) => {
      const match = COPY_COUNT.exec(token);
      return match ? [Number(match[1])] : [];
    });
    const leading = COPY_COUNT.exec(tokens[0] ?? "");
    const count = leading ? Number(leading[1]) : (counts.at(-1) ?? 1);
    if (count >= 1) entries.push({ code: code[0], count });
  }
  return entries;
}

/**
 * Reads a pasted deck list: a text list (DigimonCard.io, digimoncard.app, Untap,
 * DCGO) or a Tabletop Simulator code (Digimon Meta, digimoncard.dev). Digi-Eggs
 * go to the egg deck by card type. Copies are capped at each card's limit, the
 * main deck at 50 and the egg deck at 5.
 */
export function importDeckList(text: string): DeckImport {
  const trimmedText = text.trim();
  const entries = tabletopEntries(trimmedText) ?? textEntries(trimmedText);
  const deck: DeckImport = { mainDeck: [], eggDeck: [], skipped: 0, trimmed: 0 };
  const copies = new Map<string, number>();
  for (const { code, count } of entries) {
    const cardId = normalizeCardNumber(code);
    const section = deckSection(cardId);
    if (!section) {
      deck.skipped += 1;
      continue;
    }
    const target = deck[section];
    const room = section === "eggDeck" ? EGG_DECK_MAX : MAIN_DECK_SIZE;
    const allowed = Math.min(count, Math.max(0, copyLimit(cardId) - (copies.get(cardId) ?? 0)));
    deck.trimmed += count - allowed;
    for (let i = 0; i < allowed; i += 1) {
      if (target.length >= room) {
        deck.trimmed += allowed - i;
        break;
      }
      target.push(cardId);
      copies.set(cardId, (copies.get(cardId) ?? 0) + 1);
    }
  }
  return deck;
}

/** The DigimonCard.io text format ("4 Agumon BT1-010"), which the sites above all import. Eggs first, then by card number. */
export function exportDeckList(deck: Decklist & { name?: string }): string {
  const counts = new Map<string, number>();
  for (const cardId of [...deck.eggDeck, ...deck.mainDeck]) counts.set(cardId, (counts.get(cardId) ?? 0) + 1);
  const byNumber = (ids: string[]) => [...new Set(ids)].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const lines = [`// ${deck.name ?? "Deck"}`];
  for (const cardId of [...byNumber(deck.eggDeck), ...byNumber(deck.mainDeck)]) {
    lines.push(`${counts.get(cardId)} ${getCardDefinition(cardId)?.nameEn ?? cardId} ${cardId}`);
  }
  return lines.join("\n");
}
