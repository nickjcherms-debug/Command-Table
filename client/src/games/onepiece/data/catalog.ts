import type { CardDefinition, DeckList } from "../engine/types";

// Synthetic effectless records let the builder and rules loop run before an
// approved card-data provider is selected. They are not Bandai cards.
const red = (n: number, cost: number, power: number, counter: number): CardDefinition => ({
  id: `DEMO-R-${String(n).padStart(3, "0")}`, cardNumber: `DEMO-R-${String(n).padStart(3, "0")}`, name: `Training Crew ${String(n).padStart(2, "0")}`,
  type: "Character", colors: ["Red"], cost, power, counter, life: null, keywords: n === 13 ? ["Rush"] : [], set: "Demo fixtures",
  text: null, imageUrl: null, dataSource: "fixture",
});
const blue = (n: number, cost: number, power: number, counter: number): CardDefinition => ({
  id: `DEMO-B-${String(n).padStart(3, "0")}`, cardNumber: `DEMO-B-${String(n).padStart(3, "0")}`, name: `Practice Fleet ${String(n).padStart(2, "0")}`,
  type: "Character", colors: ["Blue"], cost, power, counter, life: null, keywords: n === 13 ? ["Blocker"] : [], set: "Demo fixtures",
  text: null, imageUrl: null, dataSource: "fixture",
});

export const CARD_CATALOG: CardDefinition[] = [
  { id: "DEMO-LEADER-R", cardNumber: "DEMO-LEADER-R", name: "Training Captain", type: "Leader", colors: ["Red"], cost: null, power: 5000, counter: null, life: 5, keywords: [], set: "Demo fixtures", text: null, imageUrl: null, dataSource: "fixture" },
  { id: "DEMO-LEADER-B", cardNumber: "DEMO-LEADER-B", name: "Practice Admiral", type: "Leader", colors: ["Blue"], cost: null, power: 5000, counter: null, life: 4, keywords: [], set: "Demo fixtures", text: null, imageUrl: null, dataSource: "fixture" },
  red(1, 1, 2000, 2000), red(2, 2, 3000, 2000), red(3, 3, 5000, 1000), red(4, 4, 6000, 1000),
  red(5, 5, 7000, 1000), red(6, 6, 8000, 0), red(7, 2, 4000, 1000), red(8, 3, 4000, 2000),
  red(9, 4, 5000, 2000), red(10, 5, 6000, 2000), red(11, 1, 1000, 2000), red(12, 2, 5000, 0),
  red(13, 3, 6000, 0),
  blue(1, 1, 2000, 2000), blue(2, 2, 3000, 2000), blue(3, 3, 5000, 1000), blue(4, 4, 6000, 1000),
  blue(5, 5, 7000, 1000), blue(6, 6, 8000, 0), blue(7, 2, 4000, 1000), blue(8, 3, 4000, 2000),
  blue(9, 4, 5000, 2000), blue(10, 5, 6000, 2000), blue(11, 1, 1000, 2000), blue(12, 2, 5000, 0),
  blue(13, 3, 6000, 0),
];

const ids = CARD_CATALOG.map((card) => card.id);
export const DEFAULT_DECK: DeckList = {
  leaderId: "DEMO-LEADER-R",
  cards: Object.fromEntries(ids.filter((id) => id.startsWith("DEMO-R-")).map((id, index) => [id, index < 12 ? 4 : 2])),
};
export const OPPONENT_DECK: DeckList = {
  leaderId: "DEMO-LEADER-B",
  cards: Object.fromEntries(ids.filter((id) => id.startsWith("DEMO-B-")).map((id, index) => [id, index < 12 ? 4 : 2])),
};
