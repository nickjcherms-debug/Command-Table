// node --test scripts/card-reports/nightly.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { statusFromIssue } from "./nightly.mjs";

test("report status follows its issue", () => {
  const issue = (state, labels = [], state_reason = null) => ({ state, state_reason, labels: labels.map((name) => ({ name })) });
  assert.equal(statusFromIssue(issue("open")), "confirmed");
  assert.equal(statusFromIssue(issue("open", ["card-report", "fixing"])), "fixing");
  assert.equal(statusFromIssue(issue("open", ["fixing", "needs-owner"])), "needs_owner");
  assert.equal(statusFromIssue(issue("closed", [], "completed")), "fixed");
  assert.equal(statusFromIssue(issue("closed", [], "not_planned")), "not_a_bug");
});
