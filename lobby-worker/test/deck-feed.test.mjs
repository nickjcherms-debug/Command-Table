import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { handleDeckFeed } from "../src/import-deck.ts";

const originalFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = originalFetch;
});

const ARCHIDEKT_DECK = {
  name: "Weaver of Hope",
  categories: [
    { name: "Commander", includedInDeck: true },
    { name: "Maybeboard", includedInDeck: false },
  ],
  cards: [
    { quantity: 1, categories: ["Commander"], card: { oracleCard: { name: "Arwen, Weaver of Hope" } } },
    { quantity: 1, categories: ["Ramp"], card: { oracleCard: { name: "Llanowar Elves" } } },
    { quantity: 1, categories: ["Maybeboard"], card: { oracleCard: { name: "Elvish Mystic" } } },
  ],
};

function routeFetch(routes) {
  globalThis.fetch = async (url) => {
    for (const [needle, body] of routes) {
      if (String(url).includes(needle)) {
        return body === null
          ? new Response("", { status: 404 })
          : new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
      }
    }
    throw new Error(`unexpected fetch ${url}`);
  };
}

const feedRequest = (query) => new Request(`https://lobby.example/deck-feed?${query}`);

test("single deck url returns a one-deck feed in the client's feed shape", async () => {
  routeFetch([["/api/decks/9220824/", ARCHIDEKT_DECK]]);
  const resp = await handleDeckFeed(
    feedRequest(`url=${encodeURIComponent("https://archidekt.com/decks/9220824/weaver")}`),
    {},
  );
  assert.equal(resp.status, 200);
  const feed = await resp.json();
  assert.equal(feed.id, "deck-archidekt-9220824");
  assert.equal(feed.version, 1);
  assert.ok(feed.updated);
  assert.deepEqual(feed.decks, [
    {
      name: "Weaver of Hope",
      colors: [],
      main: [{ count: 1, name: "Llanowar Elves" }],
      sideboard: [],
      commander: ["Arwen, Weaver of Hope"],
    },
  ]);
});

test("archidekt_user lists the user's decks and skips ones that fail", async () => {
  routeFetch([
    ["ownerUsername=Minik", { results: [
      { id: 1, updatedAt: "2026-01-01T00:00:00Z" },
      { id: 2, updatedAt: "2026-03-01T00:00:00Z" },
    ] }],
    ["/api/decks/1/", ARCHIDEKT_DECK],
    ["/api/decks/2/", null],
  ]);
  const resp = await handleDeckFeed(feedRequest("archidekt_user=Minik"), {});
  assert.equal(resp.status, 200);
  const feed = await resp.json();
  assert.equal(feed.id, "archidekt-user-minik");
  assert.equal(feed.updated, "2026-03-01T00:00:00Z");
  assert.equal(feed.decks.length, 1);
});

test("invalid username is rejected without an upstream call", async () => {
  routeFetch([]);
  const resp = await handleDeckFeed(feedRequest("archidekt_user=bad%2Fname"), {});
  assert.equal(resp.status, 400);
});

test("user with no public decks is a 404", async () => {
  routeFetch([["ownerUsername=Nobody", { results: [] }]]);
  const resp = await handleDeckFeed(feedRequest("archidekt_user=Nobody"), {});
  assert.equal(resp.status, 404);
});
