import assert from "node:assert/strict";
import { test } from "node:test";

import { buildCardDatabase } from "./build.mjs";

test("card records carry text, stats, the first English image and playability", () => {
  const cardData = {
    provenance: { source: "fab-cube" },
    cards: [
      { canonicalId: "a", name: "Wounding Blow", types: ["Generic", "Action", "Attack"], typeText: "Generic Action - Attack", functionalTextPlain: "", cardKeywords: [], pitch: "1", cost: 0, power: 4, defense: 3, legalities: { cc: { legal: true } } },
      { canonicalId: "b", name: "Rhinar", types: ["Brute", "Hero"], typeText: "Brute Hero", cardKeywords: ["Intimidate"], health: 20 },
    ],
  };
  const printings = {
    a: [
      { locale: "ja-JP", imageUrl: "https://img/ja.webp", setCode: "WTR", collectorNumber: "WTR1" },
      { locale: "en-US", imageUrl: "https://img/en.webp", setCode: "WTR", collectorNumber: "WTR2" },
    ],
  };
  const db = buildCardDatabase(cardData, printings, new Set(["a"]));
  assert.equal(db.game, "fab");
  assert.deepEqual(db.cards[0], {
    id: "a",
    name: "Wounding Blow",
    types: ["Generic", "Action", "Attack"],
    typeText: "Generic Action - Attack",
    text: "",
    keywords: [],
    pitch: "1",
    cost: 0,
    power: 4,
    defense: 3,
    legalities: { cc: { legal: true } },
    image: "https://img/en.webp",
    printing: "WTR WTR2",
    playable: true,
  });
  assert.equal(db.cards[1].image, null);
  assert.equal(db.cards[1].playable, false);
  assert.equal(db.cards[1].health, 20);
  assert.equal("power" in db.cards[1], false);
});
