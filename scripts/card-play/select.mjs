// The nightly card play check's list of cards to play tonight.
// See docs/superpowers/specs/2026-12-24-nightly-card-play-check-design.md (local).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { issueFor } from "../card-reports/nightly.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeName(name) {
  return name.trim().replace(/\s*\/\/\s*/g, " // ").replace(/\s+/g, " ");
}

export function newlyFixedMagic(prevCoverage, currCoverage) {
  const wasSupported = new Map(prevCoverage.cards.map((c) => [normalizeName(c.card_name), c.supported]));
  return currCoverage.cards
    .filter((c) => c.supported && wasSupported.get(normalizeName(c.card_name)) === false)
    .map((c) => normalizeName(c.card_name));
}

/** The card a report issue names, read back from the title `issueFor` gave it. */
function cardFromTitle(game, title) {
  const prefix = issueFor(game, "").title;
  return title.startsWith(prefix) ? normalizeName(title.slice(prefix.length)) : null;
}

export function cardsFromFixPrs(prs, issuesByNumber) {
  const out = [];
  for (const pr of prs) {
    const ref = pr.head?.ref ?? "";
    const game = ref.startsWith("card-fix/") ? "mtg" : ref.match(/^game-fix\/\d+-([a-z]+)-/)?.[1];
    if (!game) continue;
    const issue = issuesByNumber[(pr.body ?? "").match(/\bFixes #(\d+)/i)?.[1]];
    const card = issue && cardFromTitle(game, issue.title);
    if (card) out.push({ game, card, pr: pr.number, since: pr.merged_at });
  }
  return out;
}

export function buildNightList({ magic, reports, queue, cap = 300 }) {
  const byKey = new Map();
  for (const { game, card, since } of [...queue, ...magic, ...reports]) {
    const entry = { game, card: normalizeName(card), since };
    const key = `${game}\u0000${entry.card}`;
    const seen = byKey.get(key);
    if (!seen || since < seen.since) byKey.set(key, entry);
  }
  const all = [...byKey.values()].sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));
  return { tonight: all.slice(0, cap), queue: all.slice(cap) };
}

export function firstRunWindow(now) {
  return new Date(now.getTime() - 7 * DAY_MS);
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const optional = (path) => (path && path !== "missing" && existsSync(path) ? readJson(path) : null);

function main() {
  const { values: a } = parseArgs({
    options: Object.fromEntries(["prev", "curr", "prs", "issues", "queue", "since", "out"].map((k) => [k, { type: "string" }])),
  });
  const now = new Date();
  const prev = optional(a.prev);
  const since = a.since && a.since !== "missing" ? new Date(a.since) : firstRunWindow(now);
  const today = now.toISOString().slice(0, 10);
  // On a first run there is no earlier coverage copy; only the fix PRs of the last 7 days are played.
  const magic = prev ? newlyFixedMagic(prev, readJson(a.curr)).map((card) => ({ game: "mtg", card, since: today })) : [];
  const prs = readJson(a.prs).filter((pr) => pr.merged_at && new Date(pr.merged_at) >= since);
  const reports = cardsFromFixPrs(prs, readJson(a.issues));
  const list = buildNightList({ magic, reports, queue: optional(a.queue) ?? [] });
  mkdirSync(a.out, { recursive: true });
  writeFileSync(join(a.out, "tonight.json"), JSON.stringify(list.tonight, null, 2));
  writeFileSync(join(a.out, "queue.json"), JSON.stringify(list.queue, null, 2));
  console.log(`card-play: ${list.tonight.length} cards tonight, ${list.queue.length} queued`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
