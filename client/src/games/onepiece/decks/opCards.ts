import type { TFunction } from "i18next";

import type { CardInfo, CustomDeck } from "../engine/types";
import type { BuilderCard, DeckGroup } from "../../shared/deckbuilder/types";

/** The six card colors, with the swatch the builder paints for each. */
export const OP_COLORS = ["red", "green", "blue", "purple", "black", "yellow"] as const;
export type OpColor = (typeof OP_COLORS)[number];
const SWATCH: Record<OpColor, string> = {
  red: "#d23b32",
  green: "#2f9a5b",
  blue: "#2f6fcf",
  purple: "#7b4bb5",
  black: "#4a4a4a",
  yellow: "#e2c13b",
};

/** Copies of one card a deck may hold in standard play; the engine's deck check is the authority. */
export const COPY_LIMIT = 4;

/** The deck-builder columns, in order: Characters by cost, then Events and Stages. */
export const OP_GROUPS = ["low", "mid", "high", "events", "stages"] as const;
export type OpGroup = (typeof OP_GROUPS)[number];

export function groupOf(card: CardInfo): OpGroup {
  if (card.cardType === "event") return "events";
  if (card.cardType === "stage") return "stages";
  const cost = card.cost ?? 0;
  return cost <= 2 ? "low" : cost <= 4 ? "mid" : "high";
}

export const isLeader = (card: CardInfo) => card.cardType === "leader";

/** Whether a card shares a color with the Leader (the deck's color identity). */
export function fitsLeader(card: CardInfo, leader: CardInfo | undefined): boolean {
  return !leader || card.colors.some((color) => leader.colors.includes(color));
}

export function toBuilderCard(card: CardInfo, t: TFunction<"onepiece">): BuilderCard {
  const stats = (
    [
      ["cost", card.cost],
      ["power", card.power],
      ["counter", card.counter],
      ["life", card.life],
    ] as const
  )
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => t(`stat.${key}`, { n: value }))
    .join(" · ");
  const color = card.colors.find((each): each is OpColor => (OP_COLORS as readonly string[]).includes(each));
  return {
    id: card.id,
    name: card.name,
    image: card.image,
    typeText: [t(`cardType.${card.cardType}`), ...card.traits].join(" · "),
    text: [card.text, card.trigger ? t("card.trigger", { text: card.trigger }) : ""].filter(Boolean).join("\n"),
    stats,
    mark: color ? { color: SWATCH[color], label: card.colors.map((each) => t(`colors.${each as OpColor}`, { defaultValue: each })).join(" / ") } : null,
    playable: card.playable,
  };
}

/** The deck as builder columns, cards sorted by cost then name inside each. */
export function deckGroups(deck: CustomDeck, cards: ReadonlyMap<string, CardInfo>, t: TFunction<"onepiece">): DeckGroup[] {
  const columns = new Map<OpGroup, DeckGroup>(OP_GROUPS.map((key) => [key, { key, title: t(`decks.groups.${key}`), rows: [] }]));
  for (const { id, count } of deck.cards) {
    const info = cards.get(id);
    if (!info || count <= 0) continue;
    columns.get(groupOf(info))!.rows.push({ card: toBuilderCard(info, t), count, canAdd: count < COPY_LIMIT });
  }
  for (const column of columns.values()) {
    column.rows.sort((a, b) => (cards.get(a.card.id)?.cost ?? 0) - (cards.get(b.card.id)?.cost ?? 0) || a.card.name.localeCompare(b.card.name));
  }
  return [...columns.values()];
}

/** Adds `delta` copies of a card (removing it at zero, never past the copy limit). */
export function changeCount(deck: CustomDeck, id: string, delta: number): CustomDeck {
  const current = deck.cards.find((card) => card.id === id)?.count ?? 0;
  const next = Math.min(COPY_LIMIT, Math.max(0, current + delta));
  const others = deck.cards.filter((card) => card.id !== id);
  return { ...deck, cards: next > 0 ? [...others, { id, count: next }] : others };
}
