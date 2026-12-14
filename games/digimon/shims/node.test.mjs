// node --test games/digimon/shims/node.test.mjs
// The browser AsyncLocalStorage must follow awaits once the bundle's async/await
// is lowered the way build.mjs lowers it (Aegis tags continuous-effect passes with
// scopes that span awaits; losing them wedged matches, issue #47).
import assert from "node:assert/strict";
import { test } from "node:test";

import esbuild from "esbuild";

import { BrowserAsyncLocalStorage, installContextPropagation } from "./node.mjs";

installContextPropagation();

// Compiled exactly like the bundle, then loaded as a module.
const { code } = esbuild.transformSync(
  `
  export async function readAfterAwaits(als) {
    await null;
    await new Promise((resolve) => setTimeout(resolve, 1));
    for await (const _ of [1]) {}
    return als.getStore();
  }
  export function deferredPass(als) {
    // Aegis's shape: recomputeScope.run(true, () => Promise.resolve().then(async () => ...)).
    return als.run(true, () => Promise.resolve().then(async () => {
      await null;
      return als.getStore();
    }));
  }`,
  { format: "esm", target: "es2022", supported: { "async-await": false, "async-generator": false, "for-await": false } },
);
const lowered = await import(`data:text/javascript,${encodeURIComponent(code)}`);

test("a scope follows its awaits, timers and for-await", async () => {
  const als = new BrowserAsyncLocalStorage();
  assert.equal(await als.run("tier", () => lowered.readAfterAwaits(als)), "tier");
  assert.equal(als.getStore(), undefined, "run restores the outer context");
});

test("a scope set around a deferred async pass reaches the pass", async () => {
  const als = new BrowserAsyncLocalStorage();
  assert.equal(await lowered.deferredPass(als), true);
});

test("concurrent flows keep their own scopes", async () => {
  const als = new BrowserAsyncLocalStorage();
  const results = await Promise.all([
    als.run("continuous", () => lowered.readAfterAwaits(als)),
    als.run("window", () => lowered.readAfterAwaits(als)),
    lowered.readAfterAwaits(als),
  ]);
  assert.deepEqual(results, ["continuous", "window", undefined]);
});

test("separate storages and nesting don't interfere", async () => {
  const tier = new BrowserAsyncLocalStorage();
  const recompute = new BrowserAsyncLocalStorage();
  const seen = await recompute.run(true, () =>
    tier.run(false, async () => [recompute.getStore(), tier.getStore(), await lowered.readAfterAwaits(tier)]),
  );
  assert.deepEqual(seen, [true, false, false]);
  assert.equal(tier.exit(() => tier.run("x", () => tier.exit(() => tier.getStore()))), undefined);
});
