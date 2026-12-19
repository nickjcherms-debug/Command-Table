import assert from "node:assert/strict";
import { test } from "node:test";

import { buildCardDatabase } from "./build.mjs";

test("card records carry text, stats and image, sorted by card number", () => {
  const db = buildCardDatabase([
    { cardNumber: "GD01-002", name: "Zaku", displayName: "Zaku II", type: "unit", rulesText: "【Deploy】Draw 1.", effects: [], level: 2, cost: 1, ap: 2, hp: 2, color: "green", set: { code: "GD01" }, imageUrl: "https://img/zaku.webp", legality: "legal" },
    { cardNumber: "GD01-001", name: "Gundam", type: "unit", rulesText: "【Deploy】Draw 1.", effects: [{ type: "triggered" }], set: { code: "GD01" } },
    { cardNumber: "R-001", name: "Resource", type: "resource" },
  ]);
  assert.equal(db.game, "gundam");
  assert.deepEqual(db.cards.map((c) => c.id), ["GD01-001", "GD01-002", "R-001"]);
  assert.deepEqual(db.cards[1], {
    id: "GD01-002", name: "Zaku II", type: "unit", text: "【Deploy】Draw 1.", level: 2, cost: 1, ap: 2, hp: 2, color: "green",
    set: "GD01", image: "https://img/zaku.webp", legality: "legal", scripted: false,
  });
  assert.equal(db.cards[0].scripted, true, "has engine effects");
  assert.equal(db.cards[2].scripted, true, "no rules text needs no script");
  assert.equal(db.cards[2].image, null);
});
