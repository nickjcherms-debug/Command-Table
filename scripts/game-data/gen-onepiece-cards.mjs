#!/usr/bin/env node
// Builds the One Piece card list from TCGCSV (https://tcgcsv.com), the public
// daily mirror of TCGplayer's catalog (category 68, "One Piece Card Game").
//
//   node scripts/game-data/gen-onepiece-cards.mjs [outDir]
//
// Writes <outDir>/cards-<hash>.json and <outDir>/engine.json ({ cards }), default
// client/public/onepiece/. The deploy runs it and deploy-cf.sh moves the card
// file to R2, as for the other games: card text and art belong to Bandai and
// are loaded at runtime, never committed. Images stay on TCGplayer's CDN.

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://tcgcsv.com/tcgplayer/68";
const TYPES = new Set(["Leader", "Character", "Event", "Stage"]);
const COLORS = new Set(["Red", "Blue", "Green", "Purple", "Black", "Yellow"]);
// Alternate printings carry a tag in the product name: "Zeus (SP)", "(Parallel)", "(Alternate Art)".
const PRINTING_TAG = /\s*\((?:SP|Parallel|Alternate Art|Manga|Full Art|[^)]*Art[^)]*|[^)]*Foil[^)]*|Special[^)]*|Gold[^)]*|Red Super Rare|Treasure Rare|Pre-Release|Box Topper|Jolly Roger Foil)\)\s*$/i;

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };

/** TCGplayer's card text is light HTML: <br> for line breaks, <strong>/<em> around brackets. */
function plainText(html) {
  if (!html) return null;
  const text = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp);/g, (entity) => ENTITIES[entity])
    .replace(/[ \t]+\n/g, "\n")
    .trim();
  return text || null;
}

function number(value) {
  const n = Number.parseInt(String(value ?? "").replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

/** One TCGCSV product as a One Piece card, or null for sealed product, DON!! and the like. */
export function cardFromProduct(product, set) {
  const data = Object.fromEntries((product.extendedData ?? []).map((entry) => [entry.name, entry.value]));
  const cardNumber = data.Number?.trim();
  const type = data.CardType?.trim();
  if (!cardNumber || !TYPES.has(type)) return null;
  const text = plainText(data.Description);
  return {
    id: cardNumber,
    cardNumber,
    name: product.name.trim(),
    type,
    colors: String(data.Color ?? "").split(/[;/,]|\s+and\s+/).map((color) => color.trim()).filter((color) => COLORS.has(color)),
    cost: number(data.Cost),
    power: number(data.Power),
    counter: number(data.Counterplus),
    life: number(data.Life),
    keywords: ["Rush", "Blocker"].filter((keyword) => text?.includes(`[${keyword}]`)),
    set,
    text,
    imageUrl: product.imageUrl ? product.imageUrl.replace(/_200w\.jpg$/, "_in_1000x1000.jpg") : null,
    dataSource: "approved-provider",
  };
}

/** One card per card number: the regular printing when there is one, named without a printing tag. */
export function buildCatalog(cards) {
  const byNumber = new Map();
  for (const card of cards) {
    if (!card) continue;
    const variant = PRINTING_TAG.test(card.name);
    const current = byNumber.get(card.cardNumber);
    if (!current || (current.variant && !variant)) byNumber.set(card.cardNumber, { variant, card: { ...card, name: card.name.replace(PRINTING_TAG, "") } });
  }
  return [...byNumber.values()].map((entry) => entry.card).sort((a, b) => a.cardNumber.localeCompare(b.cardNumber));
}

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": "CommandTable/1.0 (commandtable.win)" } });
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      return await res.json();
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
}

async function main(outDir) {
  const { results: groups } = await getJson(`${BASE}/groups`);
  const cards = [];
  for (const group of groups) {
    const { results: products } = await getJson(`${BASE}/${group.groupId}/products`);
    for (const product of products) cards.push(cardFromProduct(product, group.name));
  }
  const catalog = buildCatalog(cards);
  // A run that finds almost nothing means TCGCSV changed shape: fail the deploy rather than ship an empty list.
  if (catalog.length < 1000) throw new Error(`Only ${catalog.length} One Piece cards found; TCGCSV may have changed`);
  const json = JSON.stringify(catalog);
  const file = `cards-${createHash("sha256").update(json).digest("hex").slice(0, 12)}.json`;
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, file), json);
  writeFileSync(join(outDir, "engine.json"), JSON.stringify({ cards: file }));
  console.log(`One Piece: ${catalog.length} cards from ${groups.length} TCGCSV groups -> ${file}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main(process.argv[2] ?? fileURLToPath(new URL("../../client/public/onepiece", import.meta.url)));
}
