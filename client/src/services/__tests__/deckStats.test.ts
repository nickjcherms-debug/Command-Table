import { describe, expect, it } from "vitest";

import type { DeckMeta } from "../../constants/storage";
import { currentLabRecord, deckVersion, libraryStats } from "../deckStats";

const metas: Record<string, DeckMeta> = {
  Steady: { addedAt: 1, record: { wins: 6, losses: 4, draws: 0 } },
  Lucky: { addedAt: 1, record: { wins: 1, losses: 0, draws: 0 } },
  Sharp: { addedAt: 1, record: { wins: 4, losses: 0, draws: 1 } },
  Unplayed: { addedAt: 1 },
};
const metaOf = (name: string) => metas[name] ?? null;

describe("libraryStats", () => {
  it("totals every deck and doesn't crown one lucky game", () => {
    const stats = libraryStats(Object.keys(metas), metaOf)!;
    expect(stats).toMatchObject({ games: 16, wins: 11, losses: 4, draws: 1, decksPlayed: 3 });
    expect(stats.mostPlayed?.name).toBe("Steady");
    expect(stats.best?.name).toBe("Sharp");
  });

  it("has no best deck before one has enough games, and nothing before any game", () => {
    expect(libraryStats(["Lucky"], metaOf)?.best).toBeNull();
    expect(libraryStats(["Unplayed"], metaOf)).toBeNull();
  });
});

describe("currentLabRecord", () => {
  const deck = { main: [{ name: "Forest", count: 40 }, { name: "Opt", count: 1 }], sideboard: [], commander: ["Krenko"] };
  it("drops results of an earlier version of the list, whatever its order", () => {
    const meta: DeckMeta = { addedAt: 1, lab: { version: deckVersion(deck), played: 1, counted: 1, wins: 1, withheld: 0, lastPlayedAt: 1 } };
    expect(currentLabRecord(meta, { ...deck, main: [...deck.main].reverse() })).toBe(meta.lab);
    expect(currentLabRecord(meta, { ...deck, main: [{ name: "Forest", count: 41 }] })).toBeNull();
  });
});
