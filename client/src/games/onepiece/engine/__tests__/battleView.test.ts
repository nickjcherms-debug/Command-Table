import { describe, expect, it } from "vitest";

import { DEFAULT_DECK, OPPONENT_DECK } from "../../data/catalog";
import { OnePieceSession } from "../OnePieceSession";
import type { GameAction, GameSnapshot } from "../types";

/** Plays forward until a leader attack starts, attaching DON!! first so the attacker has a bonus. */
function untilBattle(session: OnePieceSession): GameSnapshot {
  let snapshot = session.snapshot();
  for (let step = 0; step < 400; step++) {
    if (snapshot.battle) return snapshot;
    const pick = (type: GameAction["type"]) => snapshot.legalActions.find((action) => action.type === type);
    const attack = snapshot.legalActions.find((action) => action.type === "attack" && action.attacker === "leader" && action.target.kind === "leader");
    const attach = snapshot.legalActions.find((action) => action.type === "attachDon" && action.target === "leader");
    const next = (attack && attach) ? attach : attack ?? pick("keep") ?? pick("advance");
    if (!next) throw new Error(`stuck in ${snapshot.phase}`);
    snapshot = session.submit(next);
  }
  throw new Error("no battle within 400 actions");
}

describe("One Piece battle view", () => {
  it("reports attack and defense power from the engine, and updates with counters", () => {
    const session = new OnePieceSession([structuredClone(DEFAULT_DECK), structuredClone(OPPONENT_DECK)], 0, 7);
    let snapshot = untilBattle(session);
    const battle = snapshot.battle!;
    const attacker = snapshot.players[battle.attackerSeat];
    const defender = snapshot.players[battle.attackerSeat === 0 ? 1 : 0];

    expect(battle.attacker.instanceId).toBe(attacker.leader.card.instanceId);
    expect(battle.attackPower).toBe(attacker.leader.power);
    expect(battle.attacker.attachedDon).toBeGreaterThan(0);
    expect(battle.defender.instanceId).toBe(defender.leader.card.instanceId);
    expect(battle.defenderPower).toBe(defender.leader.power);
    expect(battle.counterPower).toBe(0);
    expect(battle.defensePower).toBe(battle.defenderPower);
    expect(battle.attackLead).toBe(battle.attackPower - battle.defensePower);
    expect(battle.attackerWins).toBe(battle.attackPower >= battle.defensePower);

    // Both seats see the battle; only the defender gets choices.
    expect(session.snapshot(battle.attackerSeat).battle).toEqual(battle);

    while (snapshot.phase === "Blocker") snapshot = session.submit(snapshot.legalActions.find((a) => a.type === "passBlock")!);
    const counter = snapshot.legalActions.find((action) => action.type === "counter");
    if (counter) {
      snapshot = session.submit(counter);
      expect(snapshot.battle!.counterPower).toBeGreaterThan(0);
      expect(snapshot.battle!.defensePower).toBe(snapshot.battle!.defenderPower + snapshot.battle!.counterPower);
    }
    snapshot = session.submit(snapshot.legalActions.find((action) => action.type === "passCounter")!);
    expect(snapshot.battle).toBeNull();
  });
});
