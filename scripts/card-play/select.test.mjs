import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildNightList, cardsFromFixPrs, firstRunWindow, newlyFixedMagic, normalizeName } from "./select.mjs";

test("newly fixed Magic cards", () => {
  const prev = { cards: [{ card_name: "A", supported: false }, { card_name: "B", supported: true }] };
  const curr = { cards: [{ card_name: "A", supported: true }, { card_name: "B", supported: true }, { card_name: "C", supported: false }] };
  assert.deepEqual(newlyFixedMagic(prev, curr), ["A"]);
});

test("cards from fix PRs", () => {
  const prs = [
    { number: 7, head: { ref: "card-fix/98-sower" }, body: "Fixes #98", merged_at: "2026-12-23T01:00:00Z" },
    { number: 8, head: { ref: "game-fix/120-lorcana-elsa" }, body: "Fixes #120", merged_at: "2026-12-23T02:00:00Z" },
    { number: 9, head: { ref: "hud-menus" }, body: "Fixes #5", merged_at: "2026-12-23T03:00:00Z" },
  ];
  const issues = { 98: { title: "Card report: Sower of Discord" }, 120: { title: "Card report (Lorcana): Elsa - Snow Queen" } };
  assert.deepEqual(
    cardsFromFixPrs(prs, issues).map(({ game, card }) => [game, card]),
    [["mtg", "Sower of Discord"], ["lorcana", "Elsa - Snow Queen"]],
  );
});

test("dedupes queue and tonight", () => {
  const out = buildNightList({
    magic: [{ game: "mtg", card: "A", since: "2026-12-23" }],
    reports: [],
    queue: [{ game: "mtg", card: "A", since: "2026-12-20" }],
    cap: 300,
  });
  assert.equal(out.tonight.length, 1);
  assert.equal(out.tonight[0].since, "2026-12-20");
});

test("cap carries the rest, oldest first", () => {
  const magic = Array.from({ length: 305 }, (_, i) => ({ game: "mtg", card: `C${i}`, since: `2026-12-${String(1 + (i % 20)).padStart(2, "0")}` }));
  const out = buildNightList({ magic, reports: [], queue: [], cap: 300 });
  assert.equal(out.tonight.length, 300);
  assert.equal(out.queue.length, 5);
  assert.ok(out.queue.every((e) => e.since >= out.tonight.at(-1).since));
});

test("normalizes multi-face names", () => {
  assert.equal(normalizeName(" Fire  //  Ice "), "Fire // Ice");
  assert.equal(normalizeName("SP//dr, Piloted by Peni"), "SP//dr, Piloted by Peni");
});

test("first run uses last 7 days", () => {
  assert.equal(firstRunWindow(new Date("2026-12-24T11:00:00Z")).toISOString(), "2026-12-17T11:00:00.000Z");
});

test("first run plays only PR-named cards, never the whole coverage file", () => {
  const dir = mkdtempSync(join(tmpdir(), "card-play-"));
  const curr = { cards: Array.from({ length: 30110 }, (_, i) => ({ card_name: `C${i}`, supported: true })) };
  writeFileSync(join(dir, "curr.json"), JSON.stringify(curr));
  writeFileSync(join(dir, "prs.json"), JSON.stringify([
    { number: 7, head: { ref: "card-fix/98-sower" }, body: "Fixes #98", merged_at: new Date().toISOString() },
  ]));
  writeFileSync(join(dir, "issues.json"), JSON.stringify({ 98: { title: "Card report: Sower of Discord" } }));
  execFileSync(process.execPath, [
    new URL("./select.mjs", import.meta.url).pathname,
    "--prev", "missing", "--curr", join(dir, "curr.json"), "--prs", join(dir, "prs.json"),
    "--issues", join(dir, "issues.json"), "--queue", "missing", "--out", dir,
  ]);
  const tonight = JSON.parse(readFileSync(join(dir, "tonight.json"), "utf8"));
  assert.deepEqual(tonight.map((e) => e.card), ["Sower of Discord"]);
});
