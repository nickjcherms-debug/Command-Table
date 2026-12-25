import { test } from "node:test";
import assert from "node:assert/strict";
import { isInfraRun, mergeResults, nextQueue, planIssues, summaryMarkdown } from "./report.mjs";

test("worst status wins", () => {
  const [r] = mergeResults([{ game: "mtg", card: "A", status: "pass" }], [{ game: "mtg", card: "A", status: "fail", level: 3, error: "missing" }]);
  assert.deepEqual([r.status, r.level], ["fail", 3]);
});

test("comments on open issue", () => {
  const p = planIssues([{ game: "mtg", card: "A", status: "fail", level: 1, error: "x", seed: 2 }], new Map([["Card report: A", 41]]));
  assert.equal(p.create.length, 0);
  assert.equal(p.comment[0].number, 41);
});

test("only fail files issues", () => {
  const p = planIssues(["look", "pass", "infra"].map((status, i) => ({ game: "mtg", card: `C${i}`, status })), new Map());
  assert.equal(p.create.length + p.comment.length, 0);
  assert.equal(p.summary, null);
});

test("26 failures make 25 issues and one summary", () => {
  const res = Array.from({ length: 26 }, (_, i) => ({ game: "lorcana", card: `C${i}`, status: "fail", level: 1, error: "e", seed: "s" }));
  const p = planIssues(res, new Map());
  assert.equal(p.create.length, 25);
  assert.match(p.summary.body, /C25/);
});

test("infra run files nothing", () => {
  assert.equal(isInfraRun([{ status: "infra" }, { status: "infra" }, { status: "pass" }]), true);
  assert.equal(isInfraRun([{ status: "infra" }, { status: "pass" }, { status: "pass" }]), false);
  assert.equal(isInfraRun([]), false);
});

test("labels include play-check", () => {
  const p = planIssues([{ game: "mtg", card: "A", status: "fail", level: 2, error: "e", seed: 1 }], new Map());
  assert.ok(p.create[0].labels.includes("play-check"));
  assert.ok(p.create[0].labels.includes("card-report"));
  assert.match(p.create[0].body, /--bin card-play -- --cards/);
});

test("other games get their own labels and replay command", () => {
  const p = planIssues([{ game: "lorcana", card: "Elsa", status: "fail", level: 1, error: "e", seed: "card-play-2" }], new Map());
  assert.equal(p.create[0].title, "Card report (Lorcana): Elsa");
  assert.ok(p.create[0].labels.includes("game:lorcana"));
  assert.match(p.create[0].body, /node games\/card-play\.mjs/);
});

test("summary has a row per game and lists the cards that need a look", () => {
  const md = summaryMarkdown([
    { game: "mtg", card: "A", status: "pass" },
    { game: "lorcana", card: "B", status: "look", error: "never played in any match" },
  ], 3);
  assert.match(md, /\| mtg \| 1 \| 1 \| 0 \| 0 \|/);
  assert.match(md, /B.*never played/);
  assert.match(md, /3 cards queued for tomorrow/);
});

test("a broken run puts every card of the night back on the queue", () => {
  const tonight = [{ game: "mtg", card: "A", since: "2026-12-20" }, { game: "lorcana", card: "B", since: "2026-12-21" }];
  const next = nextQueue({ queue: [{ game: "gundam", card: "C", since: "2026-12-19" }], tonight, results: [], infra: true });
  assert.deepEqual(next.map((e) => e.card), ["C", "A", "B"]);
  assert.equal(next[1].since, "2026-12-20");
});

test("a normal run re-queues only its infra cards", () => {
  const tonight = [{ game: "mtg", card: "A", since: "2026-12-20" }, { game: "mtg", card: "B", since: "2026-12-20" }];
  const results = [{ game: "mtg", card: "A", status: "pass" }, { game: "mtg", card: "B", status: "infra" }];
  assert.deepEqual(nextQueue({ queue: [], tonight, results, infra: false }).map((e) => e.card), ["B"]);
});
