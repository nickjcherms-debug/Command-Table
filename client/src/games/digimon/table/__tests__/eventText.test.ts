import { describe, expect, it } from "vitest";

import { eventLine } from "../eventText";

const names: Record<string, string> = { "BT1-010": "Agumon", "BT1-011": "Greymon", "BT1-020": "Gabumon" };
const nameOf = (id: string) => names[id] ?? "?";
const playerName = (seat: number) => (seat === 0 ? "You" : "AI");
const permanentName = (id: string) => (id === "perm-2" ? "Gabumon" : "?");

describe("Digimon log lines", () => {
  it("names the player and card for plays and digivolutions", () => {
    expect(eventLine({ kind: "cardPlayed", seat: 0, cardId: "BT1-010" }, nameOf, playerName, permanentName)).toEqual({
      key: "played",
      seat: 0,
      values: { name: "You", card: "Agumon" },
    });
    expect(eventLine({ kind: "digivolved", seat: 1, cardId: "BT1-011" }, nameOf, playerName, permanentName)?.values).toEqual({ name: "AI", card: "Greymon" });
  });

  it("distinguishes attacks on the player from attacks on a Digimon", () => {
    expect(eventLine({ kind: "attackDeclared", seat: 0, attackerCardId: "BT1-010", target: { kind: "player" } }, nameOf, playerName, permanentName)?.key).toBe("attackPlayer");
    expect(
      eventLine({ kind: "attackDeclared", seat: 0, attackerCardId: "BT1-010", target: { kind: "permanent", permanentId: "perm-2" } }, nameOf, playerName, permanentName)?.values,
    ).toEqual({ card: "Agumon", target: "Gabumon" });
  });

  it("announces the next turn and the winner, and skips bookkeeping events", () => {
    expect(eventLine({ kind: "turnEnded", endingSeat: 0, nextSeat: 1, turnCount: 3 }, nameOf, playerName, permanentName)).toEqual({
      key: "turnStarted",
      seat: 1,
      values: { name: "AI", turn: 4 },
    });
    expect(eventLine({ kind: "gameOver", result: { outcome: "win", winnerSeat: 0 } }, nameOf, playerName, permanentName)?.values).toEqual({ name: "You" });
    expect(eventLine({ kind: "memoryChanged", from: 0, to: 3 }, nameOf, playerName, permanentName)).toBeNull();
    expect(eventLine({ kind: "combatResolved", deletedPermanentIds: [] }, nameOf, playerName, permanentName)).toBeNull();
  });
});
