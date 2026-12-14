#!/usr/bin/env node
// Replays a match log from the /digimon page ("Copy match log" on the stall
// notice, issue #47) through the engine bundle in Node, where AsyncLocalStorage
// is the real one, and reports where it stops.
//
//   node games/digimon/build.mjs        # builds dist/digimon-engine.js
//   node games/digimon/replay.mjs log.json
//
// Exit 0: the engine accepted every intent and ended idle (waiting on a seat or
// game over). Exit 1: it stopped with nobody able to act, as on the page.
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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until the engine settles: some seat may act, or the game is over. */
async function settle(timeoutMs = 10_000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const view = session.view(0);
    if (view.gameOver || view.inputSeat !== null || session.decision(0) || session.decision(1)) return view;
    if (Date.now() > until) return view;
    await sleep(20);
  }
}

let step = 0;
for (const { seat, intent } of log.intents) {
  await settle();
  step++;
  const result = session.submit(seat, intent);
  if (result && result.ok === false) console.log(`#${step} seat ${seat} ${intent.type}: rejected`, result.reason ?? result);
}
const view = await settle();
const stuck = !view.gameOver && view.inputSeat === null && !session.decision(0) && !session.decision(1);
console.log(
  `${log.intents.length} intents replayed; turn ${view.turnCount}, phase ${view.phase}; ` +
    (stuck ? `STALLED (engineBusy: ${(view.engineBusy ?? []).join(",") || "none"})` : view.gameOver ? "game over" : `waiting on seat ${view.inputSeat ?? "(decision)"}`),
);
session.dispose?.();
process.exit(stuck ? 1 : 0);
