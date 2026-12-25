import { test } from "node:test";
import assert from "node:assert/strict";
import { adapters, playCard } from "./card-play.mjs";

/** A stand-in engine: the watched match plays as told, the control match finishes unless told otherwise. */
function fake({ played = false, effects = [], throws, controlOk = true, cardId = "id-1" }) {
  return {
    game: "fake",
    load: async () => ({}),
    cardId: () => cardId,
    deckFor: (_engine, id) => ["deck-with", id],
    fillerDeck: () => ["filler"],
    match: (_engine, { watch }) => {
      if (watch) {
        if (throws) throw new Error(throws);
        return { winner: "p1", watched: { played, effects, snapshot: played ? { view: 1 } : undefined } };
      }
      if (!controlOk) throw new Error("upstream trip");
      return { winner: "p1" };
    },
  };
}

test("played with effects passes", async () => {
  const r = await playCard(fake({ played: true, effects: ["Elsa exerts"] }), "Elsa", { seeds: 2 });
  assert.equal(r.status, "pass");
  assert.equal(r.game, "fake");
});

test("watched match crash fails at level 1", async () => {
  const r = await playCard(fake({ throws: "boom", controlOk: true }), "X", { seeds: 1 });
  assert.deepEqual([r.status, r.level, r.error], ["fail", 1, "boom"]);
});

test("control match error is infra", async () => {
  const r = await playCard(fake({ throws: "boom", controlOk: false }), "X", { seeds: 1 });
  assert.equal(r.status, "infra");
});

test("never played is look", async () => {
  const r = await playCard(fake({ played: false }), "X", { seeds: 3 });
  assert.equal(r.status, "look");
});

test("played without effect lines is look", async () => {
  const r = await playCard(fake({ played: true, effects: [] }), "X", { seeds: 1 });
  assert.equal(r.status, "look");
});

test("card missing from the engine is look", async () => {
  const r = await playCard(fake({ cardId: null }), "X", { seeds: 1 });
  assert.deepEqual([r.status, r.error], ["look", "not in engine"]);
});

test("a stalled watched match fails when its control match finishes", async () => {
  const adapter = fake({ played: true, effects: ["x"] });
  const base = adapter.match;
  adapter.match = (engine, opts) => (opts.watch ? { winner: null, stalled: true, watched: { played: true, effects: ["x"] } } : base(engine, opts));
  const r = await playCard(adapter, "X", { seeds: 1 });
  assert.deepEqual([r.status, r.level], ["fail", 1]);
});

test("no legal test deck is look, not fail", async () => {
  const adapter = fake({ played: true, effects: ["x"] });
  adapter.deckFor = () => { throw new Error("no legal test deck: off colour"); };
  const r = await playCard(adapter, "X", { seeds: 1 });
  assert.deepEqual([r.status, r.error], ["look", "no legal test deck: off colour"]);
});

test("a game with no adapter yet is look", async () => {
  const r = await playCard(adapters.digimon, "Agumon", { seeds: 1 });
  assert.deepEqual([r.status, r.error], ["look", "no play adapter for Digimon yet"]);
});
