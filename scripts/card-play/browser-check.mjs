// Level 3 of the nightly card play check: each card, mounted in its game's real
// table from the snapshot level 1 saved, must appear and offer a play when clicked.
// No screenshots are kept.
//
//   node scripts/card-play/browser-check.mjs --results a.jsonl,b.jsonl --out results3.jsonl
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** Games whose table the visual page can mount (client/visual/card-play.tsx). */
export const TABLE_GAMES = new Set(["lorcana", "onepiece", "gundam"]);

const result = (game, card, fields) => ({ game, card, level: 3, error: null, ...fields });

export async function checkInBrowser(page, { game, card, url }) {
  if (!url) return result(game, card, { status: "look", error: "no snapshot: the card was never seen playable" });
  await page.goto(url);
  await page.waitForFunction(() => window.ready === true, null, { timeout: 30_000 }).catch(() => {});
  const target = page.locator(`[aria-label^="${card.replace(/"/g, '\\"')}"]`).first();
  if (!(await target.isVisible().catch(() => false))) {
    return result(game, card, { status: "fail", error: `${card} does not appear on its table` });
  }
  const buttons = await page.getByRole("button").count();
  await target.click();
  await page.waitForTimeout(300);
  const sent = await page.evaluate(() => (window.sent ?? []).length);
  if (sent > 0 || (await page.getByRole("button").count()) > buttons) return result(game, card, { status: "pass" });
  return result(game, card, { status: "fail", error: `clicking ${card} offered no play` });
}

async function waitForServer(url, ms = 120_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  throw new Error(`vite did not start at ${url}`);
}

async function main() {
  const { values: a } = parseArgs({ options: { results: { type: "string" }, out: { type: "string" } } });
  const lines = a.results.split(",").filter(existsSync).flatMap((f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
  const todo = lines.filter((r) => r.status === "pass" && TABLE_GAMES.has(r.game));
  writeFileSync(a.out, "");
  if (!todo.length) return console.log("browser-check: nothing to check");
  const client = join(root, "client");
  const vite = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "4180", "--strictPort"], { cwd: client, env: { ...process.env, VITE_VISUAL: "1" }, stdio: "ignore", detached: true });
  const require = createRequire(join(client, "package.json"));
  const { chromium } = require("@playwright/test");
  const browser = await chromium.launch({ executablePath: process.env.CARD_PLAY_CHROME || undefined });
  try {
    await waitForServer("http://127.0.0.1:4180/visual/card-play.html");
    const page = await browser.newPage();
    // Card images come from publishers' CDNs: don't fetch them, nothing is shown to anyone.
    await page.route(/\.(png|jpe?g|webp|avif)(\?|$)/i, (route) => route.abort());
    let current = null;
    // The snapshot can live anywhere on disk; the page fetches it from this route.
    await page.route((url) => url.pathname === "/__card-play/snapshot.json", (route) => route.fulfill({ contentType: "application/json", body: readFileSync(current, "utf8") }));
    for (const r of todo) {
      current = r.snapshot;
      const url = r.snapshot && existsSync(r.snapshot) ? `http://127.0.0.1:4180/visual/card-play.html?game=${r.game}&snapshot=/__card-play/snapshot.json` : null;
      const checked = await checkInBrowser(page, { game: r.game, card: r.card, url });
      console.error(`browser-check: ${r.game} ${r.card} -> ${checked.status}`);
      appendFileSync(a.out, `${JSON.stringify(checked)}\n`);
    }
  } finally {
    await browser.close();
    // npx starts vite as a child: stop the whole group.
    process.kill(-vite.pid);
  }
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) await main();
