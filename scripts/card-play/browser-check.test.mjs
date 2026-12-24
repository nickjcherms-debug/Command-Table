import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { checkInBrowser } from "./browser-check.mjs";

const require = createRequire(new URL("../../client/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const PAGES = {
  "/found": `<button aria-label="Elsa - Snow Queen" onclick="window.sent=['play']">Elsa</button>`,
  "/menu": `<button aria-label="Elsa - Snow Queen" onclick="document.body.insertAdjacentHTML('beforeend','<button>Play</button>')">Elsa</button>`,
  "/missing": `<p>empty table</p>`,
  "/inert": `<button aria-label="Elsa - Snow Queen">Elsa</button>`,
};
let server, browser, page, base;
before(async () => {
  server = createServer((req, res) => res.end(`<!doctype html><body>${PAGES[req.url] ?? ""}<script>window.ready=true</script></body>`));
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CARD_PLAY_CHROME || undefined });
  page = await browser.newPage();
});
after(async () => { await browser?.close(); server?.close(); });

test("found and clickable passes", async () => {
  const r = await checkInBrowser(page, { game: "lorcana", card: "Elsa - Snow Queen", url: `${base}/found` });
  assert.deepEqual([r.status, r.level], ["pass", 3]);
});
test("a click that opens a play control passes", async () => {
  const r = await checkInBrowser(page, { game: "lorcana", card: "Elsa - Snow Queen", url: `${base}/menu` });
  assert.equal(r.status, "pass");
});
test("missing element fails", async () => {
  const r = await checkInBrowser(page, { game: "lorcana", card: "Elsa - Snow Queen", url: `${base}/missing` });
  assert.equal(r.status, "fail");
  assert.match(r.error, /Elsa - Snow Queen/);
});
test("a click that offers nothing fails", async () => {
  const r = await checkInBrowser(page, { game: "lorcana", card: "Elsa - Snow Queen", url: `${base}/inert` });
  assert.equal(r.status, "fail");
});
test("no snapshot is look", async () => {
  const r = await checkInBrowser(page, { game: "lorcana", card: "Elsa - Snow Queen", url: null });
  assert.equal(r.status, "look");
});
