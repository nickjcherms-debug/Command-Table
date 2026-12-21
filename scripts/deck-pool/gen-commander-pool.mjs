#!/usr/bin/env node
// Builds client/public/commander-pool.json for the random deck generator from
// Scryfall's oracle-cards bulk file (downloaded by gen-scryfall-images.sh).
//
// One row per single-faced, Commander-legal paper card:
//   [name, cmc, identity, types, roles, rank, flags]
// identity: colour identity in WUBRG order ("" = colourless)
// types: 1 creature, 2 artifact, 4 enchantment, 8 instant, 16 sorcery,
//        32 planeswalker, 64 land, 128 battle
// roles: 1 ramp, 2 draw, 4 removal, 8 wipe, 16 tutor, 32 extra turn,
//        64 mass land denial. Oracle-text heuristics: they only bias the
//        generator's first build; the engine's bracket estimate has the last word.
// rank:  Scryfall's edhrec_rank (999999 when absent)
// flags: 1 can be a commander, 2 Game Changer, 4 basic land
//
// Usage: node scripts/deck-pool/gen-commander-pool.mjs [oracle-cards.json] [out.json]

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SKIP_LAYOUTS = new Set(["token", "double_faced_token", "emblem", "art_series", "vanguard", "planar", "scheme", "augment", "host"]);
const SKIP_SET_TYPES = new Set(["funny", "token", "memorabilia", "minigame"]);
const TYPE_BITS = [["Creature", 1], ["Artifact", 2], ["Enchantment", 4], ["Instant", 8], ["Sorcery", 16], ["Planeswalker", 32], ["Land", 64], ["Battle", 128]];

const ROLE_PATTERNS = [
  [1, /\{T\}: Add \{|search your library for (?:a|up to \w+) basic land|put (?:a|up to \w+) land cards? from your hand onto the battlefield/i],
  [2, /\bdraws? (?:a|an|one|two|three|four|x|that many) (?:additional )?cards?\b/i],
  [4, /\b(?:destroy|exile) target (?:creature|artifact|enchantment|planeswalker|nonland permanent|permanent)\b|deals? \d+ damage to (?:any target|target creature)/i],
  [8, /\b(?:destroy|exile) all (?:creatures|nonland permanents|other creatures)\b|all creatures get -\d+\/-\d+/i],
  [16, /search your library for (?:a|an) (?!basic land)(?:[a-z]+ )?card/i],
  [32, /take an extra turn/i],
  [64, /\bdestroy all lands\b|each player sacrifices (?:all|half the) lands/i],
];

export function poolRow(card) {
  if (card.card_faces || SKIP_LAYOUTS.has(card.layout) || SKIP_SET_TYPES.has(card.set_type)) return null;
  if (card.legalities?.commander !== "legal") return null;
  const typeLine = card.type_line ?? "";
  const text = card.oracle_text ?? "";
  const types = TYPE_BITS.reduce((bits, [word, bit]) => (typeLine.includes(word) ? bits | bit : bits), 0);
  const roles = (types & 64) ? 0 : ROLE_PATTERNS.reduce((bits, [bit, pattern]) => (pattern.test(text) ? bits | bit : bits), 0);
  const commander = (typeLine.includes("Legendary") && (types & 1)) || /can be your commander/i.test(text);
  const flags = (commander ? 1 : 0) | (card.game_changer ? 2 : 0) | (typeLine.startsWith("Basic Land") ? 4 : 0);
  const identity = "WUBRG".split("").filter((c) => card.color_identity?.includes(c)).join("");
  return [card.name, card.cmc ?? 0, identity, types, roles, card.edhrec_rank ?? 999999, flags];
}

export function buildPool(cards) {
  return { v: 1, cards: cards.map(poolRow).filter(Boolean) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = process.argv[2] ?? "data/scryfall/oracle-cards.json";
  const output = process.argv[3] ?? "client/public/commander-pool.json";
  const pool = buildPool(JSON.parse(readFileSync(input, "utf8")));
  writeFileSync(output, JSON.stringify(pool));
  console.log(`commander-pool: ${pool.cards.length} cards, ${pool.cards.filter((row) => row[6] & 1).length} possible commanders -> ${output}`);
}
