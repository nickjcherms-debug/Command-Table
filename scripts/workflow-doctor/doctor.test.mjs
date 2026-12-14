// node --test scripts/workflow-doctor/doctor.test.mjs
// The samples are the real messages from this repo's failed runs.
import assert from "node:assert/strict";
import { test } from "node:test";

import { classify, errorExcerpt, supersededBy } from "./doctor.mjs";

test("runner deaths are infra and get re-run", () => {
  assert.equal(classify("The hosted runner lost communication with the server. Anything in your workflow that terminates the runner process, starves it for CPU/Memory, or blocks its network access can cause this error.").kind, "infra");
  assert.equal(classify("The runner has received a shutdown signal.").kind, "infra");
});

test("known code failures carry their fix", () => {
  const precache = classify("Assets exceeding the limit:\n  - digimon/engine-09bbdf46b76d.js is 17.2 MB, and won't be precached.");
  assert.equal(precache.kind, "code");
  assert.match(precache.hint, /globIgnores/);
  assert.match(classify("ERROR: files over the 25 MiB Workers asset limit:").hint, /R2/);
  assert.match(classify(" FAIL  src/components/card/__tests__/ownerPrintingToggle.test.tsx").hint, /test failed/);
});

test("unknown failures are code with no hint", () => {
  assert.deepEqual(classify("Error: something new"), { kind: "code", hint: null });
});

test("the excerpt keeps error lines and drops debug noise and timestamps", () => {
  const log = [
    "2026-12-13T22:59:24.6Z ##[debug]noise",
    "2026-12-13T22:59:24.7Z vite building",
    "2026-12-13T22:59:27.2Z error during build:",
    "2026-12-13T22:59:27.3Z   - digimon/engine.js is 17.2 MB",
  ].join("\n");
  const out = errorExcerpt(log);
  assert.ok(out.includes("error during build:"));
  assert.ok(out.includes("digimon/engine.js is 17.2 MB"));
  assert.ok(!out.includes("##[debug]"));
  assert.ok(!out.includes("2026-12-13T"));
});

test("env dumps are not errors", () => {
  const out = errorExcerpt(["  CACHE_ON_FAILURE: true", "  NODE_OPTIONS: --max-old-space-size=8192", "x", "error during build:"].join("\n"));
  assert.ok(out.includes("error during build:"));
  assert.ok(!out.includes("CACHE_ON_FAILURE: true\n  NODE_OPTIONS"), "env lines are not picked as errors themselves");
});

test("a failure is superseded only by a success of a later run", () => {
  const failed = { id: 1, created_at: "2026-12-13T21:49:11Z" };
  assert.equal(supersededBy(failed, [{ id: 2, created_at: "2026-12-14T00:10:16Z" }]), true);
  assert.equal(supersededBy(failed, [{ id: 3, created_at: "2026-12-13T20:00:00Z" }]), false);
  assert.equal(supersededBy(failed, []), false);
});
