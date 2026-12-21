import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { skipUnnumberedCards } from "./build.mjs";

// The loop in forceteki's scripts/cardData/fetchCardData.ts that the patch extends.
const UPSTREAM = [
  "function buildOfficialCards(printings) {",
  "    for (const printing of sortedPrintings) {",
  "        const recordId = printing.card.id;",
  "    }",
  "}",
  "",
].join("\n");

function fixture(source) {
  const file = join(mkdtempSync(join(tmpdir(), "swu-")), "fetchCardData.ts");
  writeFileSync(file, source);
  return file;
}

test("skips printings with no cardUID, once", () => {
  const file = fixture(UPSTREAM);
  skipUnnumberedCards(file);
  skipUnnumberedCards(file);
  const patched = readFileSync(file, "utf8");
  assert.equal(patched.match(/no cardUID yet/g)?.length, 1);
  assert.match(patched, /for \(const printing of sortedPrintings\) \{\n {8}if \(printing\.card\.cardUID == null \|\| printing\.card\.cardUID === ''\) \{[^\n]*continue; \}\n {8}const recordId/);
});

test("fails loudly when upstream's loop changes shape", () => {
  assert.throws(() => skipUnnumberedCards(fixture("for (const p of printings) {}\n")), /changed shape/);
});
