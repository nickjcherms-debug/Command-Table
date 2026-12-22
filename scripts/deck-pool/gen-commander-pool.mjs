#!/usr/bin/env node
// Builds client/public/commander-pool.json for the random deck generator from
// Scryfall's oracle-cards bulk file (downloaded by gen-scryfall-images.sh).
//
// One row per single-faced, Commander-legal paper card:
//   [name, cmc, identity, types, roles, rank, flags, themes, subtypes, price]
// identity: colour identity in WUBRG order ("" = colourless)
// types: 1 creature, 2 artifact, 4 enchantment, 8 instant, 16 sorcery,
//        32 planeswalker, 64 land, 128 battle
// roles: 1 ramp, 2 draw, 4 removal, 8 wipe, 16 tutor, 32 extra turn,
//        64 mass land denial. Oracle-text heuristics: they only bias the
//        generator's first build; the engine's bracket estimate has the last word.
// rank:  Scryfall's edhrec_rank (999999 when absent)
// flags: 1 can be a commander, 2 Game Changer, 4 basic land
// themes: EDHREC-style theme tags from Oracle text and type line, for the
//        generator's theme prompt: 1 tokens, 2 +1/+1 counters, 4 lifegain,
//        8 sacrifice, 16 graveyard, 32 artifacts, 64 enchantments,
//        128 spellslinger, 256 landfall, 512 voltron, 1024 flying, 2048 chaos,
//        4096 blink, 8192 treasure, 16384 wheels, 32768 mill. Heuristics, like roles.
// subtypes: creature or kindred types, lower case, space separated ("" for none)
// price: Scryfall's USD price in cents (foil when there is no regular one), -1 when absent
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

const THEME_PATTERNS = [
  [1, /\bcreates? [^.]*\btokens?\b/i],
  [2, /\+1\/\+1 counter/i],
  [4, /\bgains? (?:\d+|x|that much|life)\b|\blifelink\b|whenever you gain life/i],
  [8, /\bsacrifice (?:a|another|an?)\b|\bdies\b/i],
  [16, /\bfrom (?:your|a|their) graveyard\b|\bcards? in (?:your|a) graveyard\b/i],
  [32, /\bartifacts?\b/i],
  [64, /\benchantments?\b/i],
  [128, /\binstant (?:or|and) sorcery\b|whenever you cast (?:a|an) (?:instant|noncreature)/i],
  [256, /\blandfall\b|whenever a land (?:you control )?enters/i],
  [512, /\bequip(?:ped)?\b|\benchanted creature\b/i],
  [1024, /\bflying\b/i],
  [2048, /\bflip a coin\b|\broll (?:a|the) (?:d\d+|die|dice)\b|\bat random\b|\bchaos\b/i],
  [4096, /\bexile [^.]*,? then return (?:it|that card|them|those cards) to the battlefield\b|\bflicker\b/i],
  [8192, /\btreasure\b/i],
  [16384, /\b(?:each player|all players) (?:discards? (?:their|his or her) hand|draws seven)\b|discards? (?:their|his or her) hand, then draws/i],
  [32768, /\bmills?\b/i],
];

function cents(prices) {
  const usd = prices?.usd ?? prices?.usd_foil;
  return usd ? Math.round(Number(usd) * 100) : -1;
}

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
  const themeText = `${typeLine}\n${text}`;
  const themes = THEME_PATTERNS.reduce((bits, [bit, pattern]) => (pattern.test(themeText) ? bits | bit : bits), 0);
  const subtypes = /\b(?:Creature|Kindred|Tribal)\b/.test(typeLine) ? (typeLine.split(" — ")[1] ?? "").toLowerCase().trim() : "";
  return [card.name, card.cmc ?? 0, identity, types, roles, card.edhrec_rank ?? 999999, flags, themes, subtypes, cents(card.prices)];
}

export function buildPool(cards) {
  return { v: 2, cards: cards.map(poolRow).filter(Boolean) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = process.argv[2] ?? "data/scryfall/oracle-cards.json";
  const output = process.argv[3] ?? "client/public/commander-pool.json";
  const pool = buildPool(JSON.parse(readFileSync(input, "utf8")));
  writeFileSync(output, JSON.stringify(pool));
  console.log(`commander-pool: ${pool.cards.length} cards, ${pool.cards.filter((row) => row[6] & 1).length} possible commanders -> ${output}`);
}
