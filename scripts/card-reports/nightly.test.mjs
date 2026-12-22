// node --test scripts/card-reports/nightly.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { issueFor, statusFromIssue } from "./nightly.mjs";

test("report status follows its issue", () => {
  const issue = (state, labels = [], state_reason = null) => ({ state, state_reason, labels: labels.map((name) => ({ name })) });
  assert.equal(statusFromIssue(issue("open")), "confirmed");
  assert.equal(statusFromIssue(issue("open", ["card-report", "fixing"])), "fixing");
  assert.equal(statusFromIssue(issue("open", ["fixing", "needs-owner"])), "needs_owner");
  assert.equal(statusFromIssue(issue("closed", [], "completed")), "needs_owner");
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
import { verifiedRepair } from "./proof.mjs";

test("closing issue 98 with needs-owner cannot mark Sower fixed", () => {
  const issue = { state: "closed", state_reason: "completed", labels: ["needs-owner"] };
  assert.equal(statusFromIssue(issue, 123), "needs_owner");
  assert.equal(statusFromIssue({ ...issue, labels: [] }, 123), "fixed");
});

test("requires exact PR, merged head, successful regression, scope and all six shards", async () => {
  const issue = { number: 98, created_at: "2026-12-01" };
  const head = { sha: "abc", ref: "card-fix/98-sower", repo: { full_name: "owner/repo" } };
  const pr = { head, number: 123, merged_at: "2026-12-02", body: "Fixes #98" };
  const runs = ["Card regression proof", "Card fix scope", ...[1,2,3,4,5,6].map(i => "Rust (tests " + i + "/6)")]
    .map(name => ({ name, conclusion: "success", app: { slug: "github-actions" } }));
  const verify = (patch = {}, checks = runs) => verifiedRepair(issue, async path => {
    if (path.startsWith("/pulls?")) return [{ ...pr, ...patch }];
    assert.equal(path, "/commits/abc/check-runs?per_page=100");
    return { check_runs: checks, total_count: checks.length };
  }, "owner/repo");
  assert.equal(await verify(), 123);
  for (const patch of [{ merged_at: null }, { body: "Fixes #980" }, { head: { ...head, ref: "other" } }])
    assert.equal(await verify(patch), null);
  for (const check of runs) assert.equal(await verify({}, runs.filter(c => c !== check)), null);
  for (const conclusion of ["failure","skipped",null,"cancelled"])
    assert.equal(await verify({}, [{ ...runs[0], conclusion }, ...runs.slice(1)]), null);
});

test("other games need matching game branch, regression and smoke check", async () => {
  const issue = { number: 12, labels: ["game-card-report","game:lorcana"], created_at: "2026-01-01" };
  const pr = { head: { ref: "game-fix/12-lorcana-elsa", repo: { full_name: "example" }, sha: "abc" },
    number: 15, body: "Fixes #12", merged_at: "2026-01-02" };
  const checks = ["Game regression proof","Build and smoke match"];
  const get = async path => path.startsWith("/pulls") ? [pr] : { check_runs: checks.map(name =>
    ({ name, app: { slug: "github-actions" }, conclusion: "success" })) };
  assert.equal(await verifiedRepair(issue, get, "example"), 15);
  checks.pop();
  assert.equal(await verifiedRepair(issue, get, "example"), null);
});
