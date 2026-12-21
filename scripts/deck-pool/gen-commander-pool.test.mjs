import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

import { buildPool, poolRow } from "./gen-commander-pool.mjs";

const card = (over) => ({
  object: "card",
  name: "Test Card",
  layout: "normal",
  type_line: "Sorcery",
  oracle_text: "",
  cmc: 2,
  color_identity: ["B"],
  legalities: { commander: "legal" },
  edhrec_rank: 120,
  set_type: "expansion",
  ...over,
});

const [NAME, CMC, IDENTITY, TYPES, ROLES, RANK, FLAGS] = [0, 1, 2, 3, 4, 5, 6];

test("keeps a legal legendary creature as a possible commander", () => {
  const row = poolRow(card({ name: "K'rrik, Son of Yawgmoth", type_line: "Legendary Creature — Phyrexian Horror Minion", cmc: 7, color_identity: ["B"], edhrec_rank: 900 }));
  assert.deepEqual([row[NAME], row[CMC], row[IDENTITY], row[RANK]], ["K'rrik, Son of Yawgmoth", 7, "B", 900]);
  assert.equal(row[TYPES] & 1, 1);
  assert.equal(row[FLAGS] & 1, 1);
});

test("keeps a planeswalker that says it can be your commander", () => {
  const row = poolRow(card({ type_line: "Legendary Planeswalker — Teferi", oracle_text: "Teferi can be your commander." }));
  assert.equal(row[FLAGS] & 1, 1);
});

test("drops multi-faced cards, tokens, art cards and cards not legal in Commander", () => {
  assert.equal(poolRow(card({ card_faces: [{}, {}] })), null);
  assert.equal(poolRow(card({ layout: "token" })), null);
  assert.equal(poolRow(card({ layout: "art_series" })), null);
  assert.equal(poolRow(card({ legalities: { commander: "banned" } })), null);
  assert.equal(poolRow(card({ set_type: "funny" })), null);
});

test("orders colour identity WUBRG and reads Game Changers", () => {
  const row = poolRow(card({ color_identity: ["G", "W", "B"], game_changer: true }));
  assert.equal(row[IDENTITY], "WBG");
  assert.equal(row[FLAGS] & 2, 2);
});

test("marks roles from Oracle text", () => {
  const role = (over) => poolRow(card(over))[ROLES];
  assert.equal(role({ name: "Rock", type_line: "Artifact", oracle_text: "{T}: Add {C}{C}." }) & 1, 1);
  assert.equal(role({ oracle_text: "Search your library for a basic land card, put it onto the battlefield tapped." }) & 1, 1);
  assert.equal(role({ oracle_text: "Draw two cards." }) & 2, 2);
  assert.equal(role({ oracle_text: "Destroy target creature." }) & 4, 4);
  assert.equal(role({ oracle_text: "Exile target nonland permanent." }) & 4, 4);
  assert.equal(role({ oracle_text: "Destroy all creatures." }) & 8, 8);
  assert.equal(role({ oracle_text: "Search your library for a card, put that card into your hand." }) & 16, 16);
  assert.equal(role({ oracle_text: "Take an extra turn after this one." }) & 32, 32);
  assert.equal(role({ oracle_text: "Destroy all lands." }) & 64, 64);
  assert.equal(role({ oracle_text: "Search your library for a basic land card." }) & 16, 0, "a land search is ramp, not a tutor");
});

test("marks basic lands and gives unranked cards the last rank", () => {
  const row = poolRow(card({ name: "Forest", type_line: "Basic Land — Forest", color_identity: ["G"], edhrec_rank: undefined }));
  assert.equal(row[FLAGS] & 4, 4);
  assert.equal(row[TYPES] & 64, 64);
  assert.equal(row[RANK], 999999);
});

test("builds a versioned pool from the cards it keeps", () => {
  const pool = buildPool([card({ name: "A" }), card({ name: "B", layout: "token" })]);
  assert.equal(pool.v, 1);
  assert.deepEqual(pool.cards.map((row) => row[NAME]), ["A"]);
});


test("the generated pool is gitignored, so deploys pack it with the other generated data", () => {
  const out = execFileSync("git", ["check-ignore", "client/public/commander-pool.json"], { encoding: "utf8" });
  assert.equal(out.trim(), "client/public/commander-pool.json");
});

test("the deploy data cache is keyed on the pool generator", () => {
  const workflow = readFileSync(".github/workflows/commandtable-deploy.yml", "utf8");
  const key = workflow.split("\n").find((line) => line.includes("key=data-"));
  assert.ok(key?.includes("'scripts/deck-pool/**'"), key);
});
