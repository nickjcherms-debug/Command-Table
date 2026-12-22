// node --test scripts/card-reports/nightly.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { issueFor, statusFromIssue } from "./nightly.mjs";

test("report status follows its issue", () => {
  const issue = (state, labels = [], state_reason = null) => ({ state, state_reason, labels: labels.map((name) => ({ name })) });
  assert.equal(statusFromIssue(issue("open")), "confirmed");
  assert.equal(statusFromIssue(issue("open", ["card-report", "fixing"])), "fixing");
  assert.equal(statusFromIssue(issue("open", ["fixing", "needs-owner"])), "needs_owner");
  assert.equal(statusFromIssue(issue("closed", [], "completed")), "fixed");
  assert.equal(statusFromIssue(issue("closed", [], "not_planned")), "not_a_bug");
});

test("Magic reports keep the nightly fixer's label; other games get their own, for the weekly fixer", () => {
  assert.deepEqual(issueFor("mtg", "Mana Drain"), { title: "Card report: Mana Drain", labels: ["card-report"], source: "Scryfall" });
  assert.deepEqual(issueFor("lorcana", "Elsa - Spirit of Winter"), {
    title: "Card report (Lorcana): Elsa - Spirit of Winter",
    labels: ["game-card-report", "game:lorcana"],
    source: "the game's card data, as sent with the report",
  });
});
