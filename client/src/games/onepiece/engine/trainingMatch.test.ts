import { expect, it } from "vitest";
import { TrainingMatch } from "./trainingMatch";
import type { Seat } from "./types";

it("plays both fixture decks to a winner without leaking trigger choices", () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 20; seed++) {
    const match = new TrainingMatch(seed, seed % 2 as Seat);
    for (let step = 0; step < 600; step++) {
      const seat = match.view(0).activeSeat;
      const other = seat === 0 ? 1 : 0;
      const v = match.view(seat);
      if (v.status === "finished") break;
      const options = v.legalActions;
      if (v.turn <= 2 && options.some(a => a.type === "attack")) throw Error("opening attack");
      for (const p of v.players) {
        const attached = p.leader.card.attachedDon + p.characters.reduce((n,c) => n + c.card.attachedDon, 0);
        if (attached + p.don.ready + p.don.rested !== p.don.total || p.don.total > 10) throw Error("DON!! lost");
      }
      if (v.phase === "Trigger") {
        expect(match.view(other).trigger).toBeNull();
        expect(match.view(other).legalActions).toEqual([]);
      }
      const order = ["keep", seed % 2 ? "activate" : "take", "block", "attack", "play", "attachDon", "advance", "passCounter"];
      if (seed % 3 === 0) order.unshift("counter");
      const action = order.flatMap(t => options.filter(a => a.type === t))[0] ?? options[0]!;
      if (!action || match.play(other, v.revision, action) || !match.play(seat, v.revision, action)) throw Error("invalid decision");
      if (match.play(seat, v.revision, action)) throw Error("stale action");
      seen.add(action.type);
    }
    const end = match.view(0);
    expect(end.status).toBe("finished");
    expect([0,1]).toContain(end.winner);
    expect(match.view(1).winner).toBe(end.winner);
    expect(end.players[1].hand).toBeNull();
  }
  for (const key of ["block","play","activate","take","attack","counter","attachDon"]) expect(seen.has(key)).toBe(true);
}, 30000);
