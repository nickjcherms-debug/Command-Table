// Runs inside the pinned Aegis checkout (node games/digimon/build.mjs --test).
import type { DecisionRequest, Intent, Seat } from "@aegis/shared";
import { describe, expect, it } from "vitest";
import { BLUE_DECK, RED_DECK } from "#api/engine/testDecks";
import { createSession, type DigimonSession, type SeatView } from "./session.js";
import { cardInfo, prebuiltDecks } from "./catalog.js";

type Json = Record<string, any>;

const until = async (check: () => boolean, ms: number) => {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

function expectNoLeaks(view: SeatView, seat: Seat) {
  const players = (view as Json).players as Json[];
  for (const owner of [0, 1] as const) {
    const player = players[owner]!;
    expect(player.deck ?? []).toHaveLength(0);
    expect(player.eggDeck ?? []).toHaveLength(0);
    if (owner !== seat) {
      expect(player.hand ?? []).toHaveLength(0);
      expect(player.security ?? []).toHaveLength(0);
    }
  }
  const own = players[seat]!;
  expect((own.hand ?? []).length).toBe(own.handCount);
  expect((own.hand ?? []).every((card: Json) => typeof card.cardId === "string" && card.cardId.length > 0)).toBe(true);
}

function answerMinimally(request: DecisionRequest) {
  const options = request.options ?? {};
  const candidates = options.candidateInstanceIds ?? [];
  const take = candidates.slice(0, options.min ?? 0);
  switch (request.kind) {
    case "optional":
      return { kind: "optional", accept: false } as const;
    case "chooseTargets":
      return { kind: "chooseTargets", instanceIds: take } as const;
    case "selectCards":
      return { kind: "selectCards", instanceIds: take } as const;
    case "orderCards":
      return { kind: "orderCards", order: options.visibleInstanceIds ?? candidates } as const;
    case "orderTriggers":
      return { kind: "orderTriggers", order: options.triggerKeys ?? [] } as const;
    case "chooseOption":
      return { kind: "chooseOption", optionIndex: options.declineIndex ?? 0 } as const;
    default:
      return undefined;
  }
}

/** A person who keeps, hatches when possible, never attacks, and always passes. */
function passivePlayer(session: DigimonSession, seat: Seat): () => boolean {
  let lastKey = "";
  return () => {
    const view = session.view(seat) as Json;
    if (view.gameOver) return false;
    const request = session.decision(seat);
    let intent: Intent | undefined;
    const pending = view.pendingDecision as Json | undefined;
    const combat = view.combatWindow as Json | undefined;
    if (request && request.kind !== "mulligan") {
      const response = answerMinimally(request);
      if (response) intent = { type: "respondDecision", decisionId: request.decisionId, response };
    } else if (pending?.kind === "mulligan" && pending.seat === seat) {
      intent = { type: "mulligan", keep: true };
    } else if (combat && combat.seat === seat) {
      intent = combat.kind === "block" ? { type: "declineBlock" } : { type: "respondCounter" };
    } else if (view.inputSeat === seat && view.turnSeat === seat && !pending) {
      const me = (view.players as Json[])[seat]!;
      if (view.phase === "Breeding") intent = !me.breeding && me.eggDeckCount > 0 ? { type: "hatchEgg" } : { type: "endPhase" };
      else if (view.phase === "Main") intent = { type: "endPhase" };
    }
    if (!intent) return false;
    const key = `${view.turnCount}:${view.phase}:${view.memory}:${view.stateVersion}:${view.inputSeat}:${JSON.stringify(intent)}`;
    if (key === lastKey) return false;
    lastKey = key;
    session.submit(seat, intent);
    return true;
  };
}

describe("Digimon session", () => {
  it("plays a bot-vs-bot match to the end without leaking hidden zones", async () => {
    const session = createSession({
      seed: 11,
      botPace: "instant",
      seats: [
        { kind: "bot", name: "Red", deck: RED_DECK },
        { kind: "bot", name: "Blue", deck: BLUE_DECK },
      ],
    });
    let updates = 0;
    session.subscribe(() => {
      updates += 1;
      expectNoLeaks(session.view(0), 0);
      expectNoLeaks(session.view(1), 1);
    });
    await until(() => (session.view(0) as Json).gameOver === true, 120_000);
    const view = session.view(1) as Json;
    expect([0, 1]).toContain(view.winnerSeat);
    expect(updates).toBeGreaterThan(10);
    session.dispose();
  }, 150_000);

  it("lets a person play against a bot through intents and decisions", async () => {
    const session = createSession({
      seed: 23,
      botPace: "instant",
      seats: [
        { kind: "human", name: "You", deck: RED_DECK },
        { kind: "bot", name: "Bot", deck: BLUE_DECK, difficulty: "beginner" },
      ],
    });
    const rejections: string[] = [];
    const act = passivePlayer(session, 0);
    session.subscribe((update) => {
      for (const rejection of update.rejections) if (rejection.seat === 0) rejections.push(`${rejection.intent}:${rejection.reason}`);
      act();
    });
    act();
    await until(() => (session.view(0) as Json).gameOver === true, 140_000);
    const view = session.view(0) as Json;
    expect(view.winnerSeat).toBe(1);
    expect(rejections).toEqual([]);
    session.dispose();
  }, 160_000);

  it("keeps a bot paced for people taking its turns", async () => {
    const session = createSession({
      seed: 1234,
      seats: [
        { kind: "human", name: "You", deck: RED_DECK },
        { kind: "bot", name: "Bot", deck: BLUE_DECK, difficulty: "beginner" },
      ],
    });
    const act = passivePlayer(session, 0);
    session.subscribe(() => act());
    act();
    await until(() => {
      const view = session.view(0) as Json;
      return view.gameOver === true || view.turnCount >= 6;
    }, 110_000);
    session.dispose();
  }, 120_000);

  it("describes cards and lists playable prebuilt decks", () => {
    const decks = prebuiltDecks();
    expect(decks.length).toBeGreaterThan(5);
    for (const deck of decks) expect(deck.mainDeck).toHaveLength(50);
    const card = cardInfo(decks[0]!.mainDeck[0]!);
    expect(card?.name.length).toBeGreaterThan(0);
    expect(card?.imageUrls.at(-1)).toMatch(/^https:\/\/world\.digimoncard\.com\//);
  });
});
