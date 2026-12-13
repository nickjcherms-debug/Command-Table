import type { PrintingEntry } from "./scryfall";

/**
 * Builder-only organization of a saved deck: custom categories, per-card
 * labels, owned flags and notes, plus the deck's default printing policy.
 *
 * It is stored as the `organizer` sidecar beside a saved deck's card lists
 * (like `bracket` and `combo_declaration`) and never reaches the engine, so it
 * carries no game meaning. Card metadata is keyed by card name: every printing
 * of a card shares its categories, label, owned flag and notes.
 */

export const DECK_LABEL_COLORS = ["red", "orange", "yellow", "green", "blue", "purple"] as const;
export type DeckLabelColor = (typeof DECK_LABEL_COLORS)[number];

export interface DeckCardLabel {
  color: DeckLabelColor;
  text: string;
}

export interface DeckCardMeta {
  /** The first category is the card's primary one: the column it shows in. */
  categories: string[];
  label?: DeckCardLabel;
  owned?: boolean;
  notes?: string;
}

export type DefaultPrintingPolicy =
  | { kind: "newest" }
  | { kind: "oldest" }
  | { kind: "set"; setCode: string };

export interface DeckOrganizer {
  /** The deck's category list, in column order. */
  categories: string[];
  cards: Record<string, DeckCardMeta>;
  defaultPrinting?: DefaultPrintingPolicy;
}

export const EMPTY_ORGANIZER: DeckOrganizer = Object.freeze({ categories: [], cards: {} }) as DeckOrganizer;

export const MAX_CATEGORY_LENGTH = 40;
export const MAX_CATEGORIES = 60;
export const MAX_LABEL_LENGTH = 30;
export const MAX_NOTES_LENGTH = 2000;
const MAX_CARD_ENTRIES = 1000;

/** Trims and collapses whitespace; empty when nothing usable is left. */
export function normalizeCategoryName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, MAX_CATEGORY_LENGTH);
}

function sameName(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function uniqueCategories(names: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const raw of names) {
    if (typeof raw !== "string") continue;
    const name = normalizeCategoryName(raw);
    if (name && !out.some((existing) => sameName(existing, name))) out.push(name);
    if (out.length >= MAX_CATEGORIES) break;
  }
  return out;
}

function isLabelColor(value: unknown): value is DeckLabelColor {
  return typeof value === "string" && (DECK_LABEL_COLORS as readonly string[]).includes(value);
}

function parseLabel(value: unknown): DeckCardLabel | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { color, text } = value as Record<string, unknown>;
  if (!isLabelColor(color)) return undefined;
  return { color, text: typeof text === "string" ? text.trim().slice(0, MAX_LABEL_LENGTH) : "" };
}

function parsePolicy(value: unknown): DefaultPrintingPolicy | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { kind, setCode } = value as Record<string, unknown>;
  if (kind === "newest" || kind === "oldest") return { kind };
  if (kind === "set" && typeof setCode === "string" && /^[a-z0-9]{2,8}$/i.test(setCode.trim())) {
    return { kind, setCode: setCode.trim().toLowerCase() };
  }
  return undefined;
}

function compactMeta(meta: DeckCardMeta): DeckCardMeta | undefined {
  const notes = meta.notes?.slice(0, MAX_NOTES_LENGTH);
  const next: DeckCardMeta = {
    categories: uniqueCategories(meta.categories),
    ...(meta.label ? { label: meta.label } : {}),
    ...(meta.owned ? { owned: true } : {}),
    ...(notes?.trim() ? { notes } : {}),
  };
  return next.categories.length || next.label || next.owned || next.notes ? next : undefined;
}

/** Reads a persisted `organizer` sidecar, dropping anything malformed. */
export function parseDeckOrganizer(value: unknown): DeckOrganizer {
  if (!value || typeof value !== "object" || Array.isArray(value)) return EMPTY_ORGANIZER;
  const record = value as Record<string, unknown>;
  const cards: Record<string, DeckCardMeta> = {};
  if (record.cards && typeof record.cards === "object" && !Array.isArray(record.cards)) {
    for (const [name, raw] of Object.entries(record.cards).slice(0, MAX_CARD_ENTRIES)) {
      if (!name || !raw || typeof raw !== "object") continue;
      const meta = raw as Record<string, unknown>;
      const compact = compactMeta({
        categories: Array.isArray(meta.categories) ? uniqueCategories(meta.categories) : [],
        label: parseLabel(meta.label),
        owned: meta.owned === true,
        notes: typeof meta.notes === "string" ? meta.notes : undefined,
      });
      if (compact) cards[name] = compact;
    }
  }
  const categories = Array.isArray(record.categories) ? uniqueCategories(record.categories) : [];
  const defaultPrinting = parsePolicy(record.defaultPrinting);
  return withReferencedCategories({ categories, cards, ...(defaultPrinting ? { defaultPrinting } : {}) });
}

/** Appends any category a card uses that the deck list lacks. */
function withReferencedCategories(organizer: DeckOrganizer): DeckOrganizer {
  const referenced = Object.values(organizer.cards).flatMap((meta) => meta.categories);
  const categories = uniqueCategories([...organizer.categories, ...referenced]);
  return categories.length === organizer.categories.length ? organizer : { ...organizer, categories };
}

export function isOrganizerEmpty(organizer: DeckOrganizer): boolean {
  return organizer.categories.length === 0
    && Object.keys(organizer.cards).length === 0
    && organizer.defaultPrinting === undefined;
}

export function cardMeta(organizer: DeckOrganizer, name: string): DeckCardMeta {
  return organizer.cards[name] ?? { categories: [] };
}

export function primaryCategory(organizer: DeckOrganizer, name: string): string | undefined {
  return organizer.cards[name]?.categories[0];
}

/** Applies `update` to each named card's metadata; empty metadata is removed. */
export function updateCardMeta(
  organizer: DeckOrganizer,
  names: readonly string[],
  update: (meta: DeckCardMeta) => DeckCardMeta,
): DeckOrganizer {
  const cards = { ...organizer.cards };
  for (const name of names) {
    const next = compactMeta(update(cardMeta(organizer, name)));
    if (next) cards[name] = next;
    else delete cards[name];
  }
  return withReferencedCategories({ ...organizer, cards });
}

export function addCategory(organizer: DeckOrganizer, name: string): DeckOrganizer {
  const category = normalizeCategoryName(name);
  if (!category || organizer.categories.some((existing) => sameName(existing, category))) return organizer;
  if (organizer.categories.length >= MAX_CATEGORIES) return organizer;
  return { ...organizer, categories: [...organizer.categories, category] };
}

/** The list's own spelling of `name`, when the deck already has it. */
export function existingCategory(organizer: DeckOrganizer, name: string): string | undefined {
  return organizer.categories.find((existing) => sameName(existing, name));
}

/** Makes `category` the card's primary category, keeping its others. */
export function setPrimaryCategory(meta: DeckCardMeta, category: string): DeckCardMeta {
  const rest = meta.categories.filter((existing) => !sameName(existing, category));
  return { ...meta, categories: [category, ...rest] };
}

export function removeCategoryFromCard(meta: DeckCardMeta, category: string): DeckCardMeta {
  return { ...meta, categories: meta.categories.filter((existing) => !sameName(existing, category)) };
}

/** Removes a category from the deck and from every card that used it. */
export function deleteCategory(organizer: DeckOrganizer, category: string): DeckOrganizer {
  const cleared = updateCardMeta(organizer, Object.keys(organizer.cards), (meta) => removeCategoryFromCard(meta, category));
  return { ...cleared, categories: cleared.categories.filter((existing) => !sameName(existing, category)) };
}

/** Drops metadata for cards no longer in the deck (the category list stays). */
export function pruneOrganizer(organizer: DeckOrganizer, cardNames: ReadonlySet<string>): DeckOrganizer {
  const stale = Object.keys(organizer.cards).filter((name) => !cardNames.has(name));
  if (stale.length === 0) return organizer;
  const cards = { ...organizer.cards };
  for (const name of stale) delete cards[name];
  return { ...organizer, cards };
}

/**
 * Re-keys card metadata after card names were canonicalized (`renamed` maps an
 * old spelling to its canonical name). Metadata already stored under the
 * canonical name wins over a renamed spelling's.
 */
export function renameOrganizerCards(organizer: DeckOrganizer, renamed: ReadonlyMap<string, string>): DeckOrganizer {
  if (renamed.size === 0 || !Object.keys(organizer.cards).some((name) => renamed.has(name))) return organizer;
  const cards: Record<string, DeckCardMeta> = {};
  for (const [name, meta] of Object.entries(organizer.cards)) {
    if (!renamed.has(name)) cards[name] = meta;
  }
  for (const [name, meta] of Object.entries(organizer.cards)) {
    const canonical = renamed.get(name);
    if (canonical !== undefined && !(canonical in cards)) cards[canonical] = meta;
  }
  return { ...organizer, cards };
}

export function setDefaultPrinting(
  organizer: DeckOrganizer,
  policy: DefaultPrintingPolicy | undefined,
): DeckOrganizer {
  const { defaultPrinting: _previous, ...rest } = organizer;
  return policy ? { ...rest, defaultPrinting: policy } : rest;
}

/**
 * The printing a policy picks from a card's printings: paper printings only,
 * newest or oldest by release date, or the first in the named set. Undefined
 * when none qualifies (a set the card was never printed in).
 */
export function choosePrinting(
  printings: readonly PrintingEntry[],
  policy: DefaultPrintingPolicy,
): PrintingEntry | undefined {
  const paper = printings.filter((printing) => !printing.games || printing.games.includes("paper"));
  switch (policy.kind) {
    case "set":
      return paper.find((printing) => printing.set.toLowerCase() === policy.setCode);
    case "newest":
    case "oldest": {
      const sorted = [...paper].sort((left, right) => left.released_at.localeCompare(right.released_at));
      return policy.kind === "newest" ? sorted[sorted.length - 1] : sorted[0];
    }
  }
}
