// Run with the repository's pinned build: node games/digimon/build.mjs --test
import "#api/cards/index";
import { BLUE_DECK, RED_DECK } from "#api/engine/testDecks";
import { expect, it } from "vitest";
import { createSession } from "./session.js";

it("two human seats can keep, pass to deck exhaustion and finish without revealing hands", async () => {
  const session = createSession({
    seed: 27, firstSeat: 0,
    seats: [
      {kind: "human", name: "North", deck: RED_DECK},
      {kind: "human", name: "South", deck: BLUE_DECK},
    ],
  });
  const moved = new Set<number>();
  try {
    let last = "";
    for (let tick = 0; tick < 4000; tick++) {
      await new Promise<void>(resolve => setTimeout(resolve, 10));
      const view = session.view(0);
      if (view.gameOver) {
        expect(moved.size).toBe(2);
        expect([0,1]).toContain(view.winnerSeat);
        expect(session.view(1).winnerSeat).toBe(view.winnerSeat);
        return;
      }
      const pending = view.pendingDecision as {seat:0|1; kind:string; decisionId:string} | undefined;
      const seat = pending?.seat ?? session.inputSeat();
      if (seat !== 0 && seat !== 1) continue;
      const current = session.view(seat);
      const players = current.players as {hand?: unknown[];security?: unknown[]}[];
      expect(players[1-seat]!.hand ?? []).toHaveLength(0);
      expect(players[1-seat]!.security ?? []).toHaveLength(0);
      const key = [current.turnCount,current.phase,seat,pending?.decisionId].join("/");
      if (key === last) continue;
      if (pending && pending.kind !== "mulligan") throw new Error("Unexpected choice "+pending.kind);
      if (!pending && current.phase !== "Breeding" && current.phase !== "Main") continue;
      const result = session.submit(seat, pending ? {type:"mulligan",keep:true} : {type:"endPhase"});
      expect(result.ok, JSON.stringify(result)).toBe(true);
      last = key;
      moved.add(seat);
    }
    throw new Error("No terminal state within the local match budget");
  } finally { session.dispose(); }
}, 90000);
