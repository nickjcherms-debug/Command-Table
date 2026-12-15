import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { check, report, signatureOf } from "./watch-rules.mjs";

const links = { watch: "links", pattern: "comprehensiverules_en\\.pdf\\?\\d+", signature: null };
const page = (v) => `<a href="/en/pdf/comprehensiverules_en.pdf?${v}">DOWNLOAD</a><a href="/en/pdf/comprehensiverules_en.pdf?${v}">again</a>`;

test("a link signature is the unique, sorted matches", () => {
  assert.equal(signatureOf(links, page("261016")), "comprehensiverules_en.pdf?261016");
});

test("first run records a baseline, then reports changes", () => {
  const game = { name: "Gundam", rules: { ...links } };
  const first = check(game, page("260713"));
  assert.equal(first.status, "baseline");
  game.rules.signature = first.signature;
  assert.equal(check(game, page("260713")).status, "unchanged");
  assert.equal(check(game, page("261016")).status, "changed");
});

test("a page that stops matching is broken, not unchanged", () => {
  assert.equal(check({ name: "x", rules: { ...links, signature: "old" } }, "<html>redesigned</html>").status, "broken");
});

test("hash watches change when the document changes", () => {
  const rules = { watch: "hash", signature: null };
  assert.notEqual(signatureOf(rules, "CR 2.13.0"), signatureOf(rules, "CR 2.14.0"));
});

test("manual watches report what is known", () => {
  const result = check({ name: "SWU", rules: { watch: "manual", known: "v8.0", why: "Built in the browser." } }, "");
  assert.equal(result.status, "manual");
  assert.match(report([{ game: { name: "SWU", rules: { page: "p" } }, ...result }]), /\| SWU \| manual \| v8\.0/);
});

test("every registry pattern compiles and every game has a known watch mode", () => {
  const registry = JSON.parse(readFileSync(new URL("../../games/registry.json", import.meta.url), "utf8"));
  assert.equal(registry.games.length, 7);
  for (const { rules } of registry.games) {
    assert.ok(["links", "hash", "manual"].includes(rules.watch), rules.page);
    if (rules.watch === "links") new RegExp(rules.pattern);
  }
});
