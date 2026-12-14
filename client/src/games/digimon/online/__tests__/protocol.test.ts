// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { CardInfo, PlayerView, SeatView } from "../../engine/types";
import { decodeMessage, encodeMessage, guestState, parseGuestMessage, parseHostMessage } from "../protocol";

const info = (cardId: string) => ({ cardId, name: cardId }) as unknown as CardInfo;
const player = (seat: 0 | 1, overrides: Partial<PlayerView>): PlayerView => ({
  seat, deckCount: 40, eggDeckCount: 4, handCount: 0, securityCount: 5, battleArea: [], trash: [], hasMulliganed: true, lost: false, ...overrides,
});
// The guest's own view: its hand is visible, the host's hand is only a count.
const guestView: SeatView = {
  phase: "Main", turnCount: 3, turnSeat: 1, memory: 2, gameOver: false, winnerSeat: -1, inputSeat: 1,
  players: [
    player(0, { handCount: 5, trash: [{ instanceId: "t1", cardId: "BT1-001", ownerSeat: 0, faceUp: true }] }),
    player(1, { handCount: 1, hand: [{ instanceId: "h1", cardId: "BT1-010", ownerSeat: 1, faceUp: true }] }),
  ],
};
const allCards = { "BT1-001": info("BT1-001"), "BT1-010": info("BT1-010"), "HOST-HAND": info("HOST-HAND") };

describe("guestState", () => {
  it("sends the guest its own view and only the cards that view shows", () => {
    const state = guestState({ views: { 0: { ...guestView, inputSeat: 1 }, 1: guestView }, decisions: {}, log: [], lastRejection: null }, allCards);
    expect(state.view).toBe(guestView);
    expect(Object.keys(state.cards).sort()).toEqual(["BT1-001", "BT1-010"]);
    expect(state.cards["HOST-HAND"]).toBeUndefined();
  });

  it("passes on only the guest's own rejections", () => {
    const base = { views: { 1: guestView }, decisions: {}, log: [] };
    expect(guestState({ ...base, lastRejection: { seat: 1, intent: "x", reason: "Not your turn" } }, {}).rejection).toEqual({ reason: "Not your turn" });
    expect(guestState({ ...base, lastRejection: { seat: 0, intent: "x", reason: "host's" } }, {}).rejection).toBeNull();
  });

  it("is empty before the match starts", () => {
    expect(guestState(null, allCards)).toMatchObject({ view: null, decision: null, cards: {}, log: [] });
  });
});

describe("guest messages are checked before the engine sees them", () => {
  it("accepts a hello and an intent", () => {
    expect(parseGuestMessage({ t: "hello", protocol: "digimon-1", name: "Ann", deck: { mainDeck: ["BT1-010"], eggDeck: [] } })).toMatchObject({ t: "hello", name: "Ann" });
    expect(parseGuestMessage({ t: "intent", intent: { type: "endPhase" } })).toEqual({ t: "intent", intent: { type: "endPhase" } });
  });

  it("rejects malformed or oversized input", () => {
    expect(parseGuestMessage(null)).toBeNull();
    expect(parseGuestMessage({ t: "hello", protocol: "digimon-1", name: "Ann", deck: { mainDeck: "BT1-010", eggDeck: [] } })).toBeNull();
    expect(parseGuestMessage({ t: "hello", protocol: "digimon-1", name: "Ann", deck: { mainDeck: Array(61).fill("BT1-010"), eggDeck: [] } })).toBeNull();
    expect(parseGuestMessage({ t: "intent", intent: "endPhase" })).toBeNull();
    expect(parseGuestMessage({ t: "state" })).toBeNull();
    expect(parseGuestMessage({ t: "hello", protocol: "digimon-1", name: "x".repeat(99), deck: { mainDeck: [], eggDeck: [] } })).toMatchObject({ name: "x".repeat(40) });
  });

  it("only takes host message types from the host", () => {
    expect(parseHostMessage({ t: "welcome", protocol: "digimon-1", hostName: "Bo" })).not.toBeNull();
    expect(parseHostMessage({ t: "intent" })).toBeNull();
  });
});

describe("wire format", () => {
  it("round-trips through gzip and ignores frames that aren't ours", async () => {
    const message = { t: "intent", intent: { type: "endPhase" } } as const;
    const bytes = await encodeMessage(message);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(await decodeMessage(bytes)).toEqual(message);
    expect(await decodeMessage(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))).toEqual(message);
    expect(await decodeMessage("text")).toBeNull();
    expect(await decodeMessage(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
