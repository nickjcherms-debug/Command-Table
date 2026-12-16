import type { TFunction } from "i18next";

import type { CardInfo, CustomDeck } from "../engine/types";
import type { BuilderCard, DeckGroup } from "../../shared/deckbuilder/types";

/** Pitch colors as printed: red 1, yellow 2, blue 3. */
const PITCH_COLOR: Record<number, { color: string; key: "red" | "yellow" | "blue" }> = {
  1: { color: "#d1392f", key: "red" },
  2: { color: "#e2b93b", key: "yellow" },
  3: { color: "#3f7fd6", key: "blue" },
};

/** The deck-builder columns, in order, and which type words put a card in each. */
export const FAB_GROUPS = ["weapons", "equipment", "attacks", "actions", "reactions", "instants", "other"] as const;
export type FabGroup = (typeof FAB_GROUPS)[number];

/** Which column a card sits in, from its printed types. */
export function groupOf(card: CardInfo): FabGroup {
  const types = new Set(card.types);
  if (types.has("Weapon")) return "weapons";
  if (types.has("Equipment")) return "equipment";
  if (types.has("Attack Reaction") || types.has("Defense Reaction")) return "reactions";
  if (types.has("Instant")) return "instants";
  if (types.has("Action") && types.has("Attack")) return "attacks";
  if (types.has("Action")) return "actions";
  return "other";
}

export function isHero(card: CardInfo): boolean {
  return card.types.includes("Hero");
}

/** The class and talent words on a hero's type line (e.g. Brute, Earth). */
export function heroIdentity(hero: CardInfo): string[] {
  return hero.types.filter((type) => type !== "Hero" && type !== "Young");
}

/** Whether a card shares a class or talent with the hero, or is Generic. */
export function fitsHero(card: CardInfo, identity: readonly string[]): boolean {
  return card.types.includes("Generic") || card.types.some((type) => identity.includes(type));
}

export function toBuilderCard(card: CardInfo, t: TFunction<"fab">): BuilderCard {
  const stats = (
    [
      ["cost", card.cost],
      ["pitch", card.pitch],
      ["power", card.power],
      ["defense", card.defense],
      ["life", card.health],
      ["intellect", card.intelligence],
    ] as const
  )
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => t(`stat.${key}`, { n: value }))
    .join(" · ");
  const pitch = card.pitch !== undefined ? PITCH_COLOR[card.pitch] : undefined;
  return {
    id: card.id,
    name: card.name,
    image: card.image,
    typeText: card.typeText,
    text: card.text,
    stats,
    mark: pitch ? { color: pitch.color, label: t(`decks.pitch.${pitch.key}`) } : null,
    playable: card.playable,
  };
}

/** The deck as builder columns, cards sorted by pitch then name inside each. */
export function deckGroups(
  deck: CustomDeck,
  cards: ReadonlyMap<string, CardInfo>,
  t: TFunction<"fab">,
): DeckGroup[] {
  const columns = new Map<FabGroup, DeckGroup>(FAB_GROUPS.map((key) => [key, { key, title: t(`decks.groups.${key}`), rows: [] }]));
  for (const { id, count } of deck.cards) {
    const info = cards.get(id);
    if (!info || count <= 0) continue;
    columns.get(groupOf(info))!.rows.push({ card: toBuilderCard(info, t), count, canAdd: true });
  }
  for (const column of columns.values()) {
    column.rows.sort((a, b) => {
      const pa = cards.get(a.card.id)?.pitch ?? 0;
      const pb = cards.get(b.card.id)?.pitch ?? 0;
      return pa - pb || a.card.name.localeCompare(b.card.name);
    });
  }
  return [...columns.values()];
}

/** Adds `delta` copies of a card (removing it at zero). */
export function changeCount(deck: CustomDeck, id: string, delta: number): CustomDeck {
  const current = deck.cards.find((card) => card.id === id)?.count ?? 0;
  const next = Math.max(0, current + delta);
  const others = deck.cards.filter((card) => card.id !== id);
  return { ...deck, cards: next > 0 ? [...others, { id, count: next }] : others };
}
