#!/usr/bin/env node
// Replays a match log from the /digimon page ("Copy match log" on the stall
// notice, issue #47) through the engine bundle in Node, where AsyncLocalStorage
// is the real one, and reports where it stops.
//
//   node games/digimon/build.mjs        # builds dist/digimon-engine.js
//   node games/digimon/replay.mjs log.json
//
// Exit 0: the engine accepted every intent and ended idle (waiting on a seat or
// game over). Exit 1: it stopped with nobody able to act, as on the page, or it
// went idle without telling the page (the last update still said "busy").
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2];
if (!file) {
  console.error("usage: node games/digimon/replay.mjs <match-log.json>");
  process.exit(2);
}
const log = JSON.parse(readFileSync(file, "utf8"));
const { createSession } = await import(join(here, "dist", "digimon-engine.js"));
const session = createSession({ seed: log.seed, seats: log.seats });
// What the page would show: the view as of the last update the session sent.
let published;
session.subscribe(() => {
  published = session.view(0);
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Waits until the engine settles: the game is over, or `seat` may act (any
 * seat when none is given). Bots keep playing meanwhile, as on the page.
 */
async function settle(seat, timeoutMs = 30_000) {
  const until = Date.now() + timeoutMs;
  const canAct = (s) => session.view(0).inputSeat === s || Boolean(session.decision(s));
  for (;;) {
    const view = session.view(0);
    if (view.gameOver || (seat === undefined ? canAct(0) || canAct(1) : canAct(seat))) return view;
    if (Date.now() > until) return view;
    await sleep(20);
  }
}

let step = 0;
for (const { seat, intent } of log.intents) {
  await settle(seat);
  step++;
  const result = session.submit(seat, intent);
  if (result && result.ok === false) console.log(`#${step} seat ${seat} ${intent.type}: rejected`, result.reason ?? result);
}
const view = await settle();
await sleep(500); // time for the session's watcher to report the settled state
const stuck = !view.gameOver && view.inputSeat === null && !session.decision(0) && !session.decision(1);
// The engine is idle but the page last heard it was busy: the table would wait forever.
const stale = !stuck && !view.gameOver && published?.inputSeat !== view.inputSeat;
console.log(
  `${log.intents.length} intents replayed; turn ${view.turnCount}, phase ${view.phase}; ` +
    (stuck
      ? `STALLED (engineBusy: ${(view.engineBusy ?? []).join(",") || "none"})`
      : stale
        ? `STALE UPDATE (page last heard inputSeat ${published?.inputSeat}, busy ${(published?.engineBusy ?? []).join(",") || "none"})`
        : view.gameOver
          ? "game over"
          : `waiting on seat ${view.inputSeat ?? "(decision)"}`),
);
session.dispose?.();
process.exit(stuck || stale ? 1 : 0);
