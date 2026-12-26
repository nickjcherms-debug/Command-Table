import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { cardImagesOf, keepCardImages, skipUnnumberedCards } from "./build.mjs";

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

test("writes each card's picture links next to the card data, once", () => {
  const file = fixture(`${UPSTREAM}async function mainAsync() {\n    await writeOutputAsync(cards, mockCardNames);\n}\n`);
  skipUnnumberedCards(file);
  keepCardImages(file);
  keepCardImages(file);
  const patched = readFileSync(file, "utf8");
  assert.equal(patched.match(/_cardImages\.json/g)?.length, 1);
  assert.match(patched, /const recordId = printing\.card\.id;\n {8}cardImages\[/);
  assert.match(patched, /writeOutputAsync\(cards, mockCardNames\);\n {4}await writeJsonAsync/);
  assert.throws(() => keepCardImages(fixture(UPSTREAM)), /changed shape/);
});

test("takes the table-size picture, a leader's other side, and copes without one", () => {
  const side = (name) => ({ en: { cardImage: { url: `https://cdn.test/${name}.png`, sizes: { w400: { url: `https://cdn.test/${name}-400.webp` } } } } });
  assert.deepEqual(cardImagesOf({ ...side("Darth Vader"), reverse: side("back") }), {
    image: "https://cdn.test/Darth%20Vader-400.webp",
    backImage: "https://cdn.test/back-400.webp",
  });
  assert.deepEqual(cardImagesOf({ en: { cardImage: { url: "https://cdn.test/x.png", sizes: { w400: { url: null } } } } }), { image: "https://cdn.test/x.png", backImage: null });
  assert.deepEqual(cardImagesOf({}), { image: null, backImage: null });
});
