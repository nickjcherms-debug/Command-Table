import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

import { buildPool, landsFetched, poolRow, tribesNamed } from "./gen-commander-pool.mjs";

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

const [NAME, CMC, IDENTITY, TYPES, ROLES, RANK, FLAGS, THEMES, SUBTYPES, PRICE] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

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

test("tags EDHREC-style themes from Oracle text and type line", () => {
  const themes = (over) => poolRow(card(over))[THEMES];
  assert.equal(themes({ oracle_text: "Create two 1/1 white Soldier creature tokens." }) & 1, 1);
  assert.equal(themes({ oracle_text: "Put a +1/+1 counter on target creature." }) & 2, 2);
  assert.equal(themes({ oracle_text: "Whenever you gain life, draw a card." }) & 4, 4);
  assert.equal(themes({ oracle_text: "Whenever another creature you control dies, each opponent loses 1 life." }) & 8, 8);
  assert.equal(themes({ oracle_text: "Return target creature card from your graveyard to the battlefield." }) & 16, 16);
  assert.equal(themes({ type_line: "Artifact Creature — Thopter" }) & 32, 32);
  assert.equal(themes({ type_line: "Enchantment" }) & 64, 64);
  assert.equal(themes({ oracle_text: "Whenever you cast an instant or sorcery spell, scry 1." }) & 128, 128);
  assert.equal(themes({ oracle_text: "Landfall — Whenever a land you control enters, gain 2 life." }) & 256, 256);
  assert.equal(themes({ type_line: "Artifact — Equipment", oracle_text: "Equipped creature gets +2/+2. Equip {2}" }) & 512, 512);
  assert.equal(themes({ type_line: "Creature — Bird", oracle_text: "Flying" }) & 1024, 1024);
  assert.equal(themes({ oracle_text: "Flip a coin. If you win the flip, draw a card." }) & 2048, 2048);
  assert.equal(themes({ oracle_text: "Exile target creature you control, then return it to the battlefield under its owner's control." }) & 4096, 4096);
  assert.equal(themes({ oracle_text: "Create a Treasure token." }) & 8192, 8192);
  assert.equal(themes({ oracle_text: "Each player discards their hand, then draws seven cards." }) & 16384, 16384);
  assert.equal(themes({ oracle_text: "Target player mills three cards." }) & 32768, 32768);
  assert.equal(themes({ oracle_text: "Draw a card." }), 0);
});

test("keeps creature types for tribal decks", () => {
  assert.equal(poolRow(card({ type_line: "Legendary Creature — Elf Druid" }))[SUBTYPES], "elf druid");
  assert.equal(poolRow(card({ type_line: "Kindred Instant — Goblin" }))[SUBTYPES], "goblin");
  assert.equal(poolRow(card({ type_line: "Artifact — Equipment" }))[SUBTYPES], "");
});

test("keeps a price in US cents, or -1 when Scryfall has none", () => {
  assert.equal(poolRow(card({ prices: { usd: "1.25" } }))[PRICE], 125);
  assert.equal(poolRow(card({ prices: { usd: null, usd_foil: "3.00" } }))[PRICE], 300);
  assert.equal(poolRow(card({}))[PRICE], -1);
});

test("marks basic lands and gives unranked cards the last rank", () => {
  const row = poolRow(card({ name: "Forest", type_line: "Basic Land — Forest", color_identity: ["G"], edhrec_rank: undefined }));
  assert.equal(row[FLAGS] & 4, 4);
  assert.equal(row[TYPES] & 64, 64);
  assert.equal(row[RANK], 999999);
});

test("names the creature types a commander's text asks for, not the tokens it makes", () => {
  const types = new Set(["goblin", "elf", "human", "vampire", "krenko"]);
  const named = (name, oracle_text) => tribesNamed(card({ name, oracle_text }), types);
  assert.equal(named("Krenko, Mob Boss", "{T}: Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control."), "goblin");
  assert.equal(named("Ezuri, Renegade Leader", "{G}: Regenerate another target Elf.\nElves you control get +3/+3."), "elf");
  assert.equal(named("Edgar", "Create a 1/1 black Vampire creature token."), "");
  assert.equal(named("Winota", "Whenever a non-Human creature you control attacks, draw a card."), "");
});

test("reads the basic land types a colourless land looks for", () => {
  const fetched = (oracle_text) => landsFetched(card({ type_line: "Land", oracle_text }));
  assert.equal(fetched("{T}, Pay 1 life, Sacrifice this land: Search your library for a Forest or Island card, put it onto the battlefield, then shuffle."), "UG");
  assert.equal(fetched("{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle."), "");
});

test("keeps both beside the rows, for the cards that have them", () => {
  const pool = buildPool([
    card({ name: "Krenko, Mob Boss", type_line: "Legendary Creature — Goblin Warrior", oracle_text: "Other Goblins you control have haste." }),
    card({ name: "Mogg", type_line: "Creature — Goblin", oracle_text: "Goblins are great." }),
    card({ name: "Arid Mesa", type_line: "Land", color_identity: [], oracle_text: "Search your library for a Mountain or Plains card." }),
  ]);
  assert.deepEqual(pool.tribes, { "Krenko, Mob Boss": "goblin" });
  assert.deepEqual(pool.fetches, { "Arid Mesa": "WR" });
});

test("builds a versioned pool from the cards it keeps", () => {
  const pool = buildPool([card({ name: "A" }), card({ name: "B", layout: "token" })]);
  assert.equal(pool.v, 2);
  assert.equal(pool.cards[0].length, 10);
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
