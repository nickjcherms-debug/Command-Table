import assert from "node:assert/strict";
import { test } from "node:test";

import { buildCardDatabase } from "./build.mjs";

test("card records carry text, stats and image, sorted by card number", () => {
  const db = buildCardDatabase([
    { id: "OP01-002", cardType: "character", color: ["red"], cost: 2, power: 3000, counter: 1000, effect: "[On Play] Draw 1 card.", effects: {}, i18n: { en: { name: "Deckhand", imageUrl: "https://img/2.png" } } },
    { id: "OP01-001", cardType: "leader", color: ["red"], power: 5000, life: 5, trigger: "[Trigger] Draw 1 card.", effects: { trigger: [] }, i18n: { en: { name: "Captain" } } },
    { id: "DON", cardType: "don" },
  ]);
  assert.equal(db.game, "onepiece");
  assert.deepEqual(db.cards.map((card) => card.id), ["OP01-001", "OP01-002"], "sorted, without DON!! cards");
  assert.deepEqual(db.cards[1], {
    id: "OP01-002", name: "Deckhand", type: "character", colors: ["red"], cost: 2, power: 3000, counter: 1000,
    text: "[On Play] Draw 1 card.", image: "https://img/2.png", playable: false,
  });
  assert.equal(db.cards[0].playable, true, "has engine effects");
  assert.equal(db.cards[0].image, null);
});
