// node --test scripts/game-data/gen-onepiece-cards.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { buildCatalog, cardFromProduct } from "./gen-onepiece-cards.mjs";

const product = (name, data, extra = {}) => ({
  productId: 1,
  name,
  imageUrl: "https://tcgplayer-cdn.tcgplayer.com/product/685009_200w.jpg",
  extendedData: Object.entries(data).map(([key, value]) => ({ name: key, displayName: key, value })),
  ...extra,
});

const zeus = product("Zeus", {
  Rarity: "R", Number: "OP11-106", Color: "Yellow", CardType: "Character", Cost: "2", Power: "2000", Counterplus: "2000",
  Subtypes: "Big Mom Pirates;Homies",
  Description: "<strong>[On Play]</strong> You may add 1 card from the top or bottom of your Life cards to your hand:<br>K.O. up to 1 of your opponent&#39;s Characters with a cost of 5 or less.",
});

test("maps a TCGCSV single to a One Piece card", () => {
  assert.deepEqual(cardFromProduct(zeus, "OP11: A Fist of Divine Speed"), {
    id: "OP11-106", cardNumber: "OP11-106", name: "Zeus", type: "Character", colors: ["Yellow"],
    cost: 2, power: 2000, counter: 2000, life: null, keywords: [], set: "OP11: A Fist of Divine Speed",
    text: "[On Play] You may add 1 card from the top or bottom of your Life cards to your hand:\nK.O. up to 1 of your opponent's Characters with a cost of 5 or less.",
    imageUrl: "https://tcgplayer-cdn.tcgplayer.com/product/685009_in_1000x1000.jpg",
    dataSource: "approved-provider",
  });
});

test("reads leaders, multicolour cards, keywords and missing numbers", () => {
  const krieg = cardFromProduct(product("Krieg", { Number: "OP15-001", Color: "Green;Red", CardType: "Leader", Power: "5000", Life: "4", Cost: "-" }), "OP15");
  assert.deepEqual([krieg.type, krieg.colors, krieg.life, krieg.cost, krieg.counter], ["Leader", ["Green", "Red"], 4, null, null]);
  const blocker = cardFromProduct(product("Guard", { Number: "ST01-006", Color: "Red", CardType: "Character", Cost: "4", Power: "5000", Description: "[Blocker] (After your opponent declares an attack, you may rest this card to make it the new target of the attack.)" }), "ST01");
  assert.deepEqual(blocker.keywords, ["Blocker"]);
  const rush = cardFromProduct(product("Fast", { Number: "OP01-025", Color: "Red/Green", CardType: "Character", Cost: "3", Power: "4000", Description: "[Rush] (This card can attack on the turn in which it is played.)" }), "OP01");
  assert.deepEqual([rush.keywords, rush.colors], [["Rush"], ["Red", "Green"]]);
});

test("skips sealed product and cards it can't type", () => {
  assert.equal(cardFromProduct(product("OP15 Booster Box", {}), "OP15"), null);
  assert.equal(cardFromProduct(product("DON!! Card", { Number: "DON-001", CardType: "DON!!" }), "OP15"), null);
});

test("keeps one card per card number, preferring the regular printing", () => {
  const regular = cardFromProduct(zeus, "OP11");
  const sp = cardFromProduct({ ...zeus, name: "Zeus (SP)" }, "OP15-EB04");
  const parallel = cardFromProduct({ ...zeus, name: "Zeus (Parallel)" }, "OP11");
  const cards = buildCatalog([sp, parallel, regular]);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].name, "Zeus");
  assert.equal(cards[0].set, "OP11");
  // With only variants, the variant's name loses its printing tag.
  assert.equal(buildCatalog([sp])[0].name, "Zeus");
});
