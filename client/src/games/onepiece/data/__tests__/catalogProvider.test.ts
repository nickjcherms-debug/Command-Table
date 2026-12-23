import { afterEach, describe, expect, it, vi } from "vitest";

import type { CardDefinition } from "../types";
import { CARD_MAP, getCatalog, loadOnePieceCards, searchCatalog } from "../catalogProvider";

const real = (over: Partial<CardDefinition>): CardDefinition => ({
  id: "OP01-025", cardNumber: "OP01-025", name: "Roronoa Zoro", type: "Character", colors: ["Red"], cost: 3, power: 5000,
  counter: null, life: null, keywords: [], set: "OP01", text: null, imageUrl: null, dataSource: "approved-provider", ...over,
});

describe("loadOnePieceCards", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads the card list from the deployed manifest", async () => {
    const cards = [real({}), real({ id: "OP01-001", cardNumber: "OP01-001", name: "Monkey.D.Luffy", type: "Leader", life: 5 })];
    const fetchMock = vi.fn(async (url: string) =>
      new Response(JSON.stringify(url.endsWith("engine.json") ? { cards: "cards-abc.json", cardsUrl: "https://data.example/onepiece/cards-abc.json" } : cards)),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await loadOnePieceCards()).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith("https://data.example/onepiece/cards-abc.json");
    expect(CARD_MAP.get("OP01-025")?.name).toBe("Roronoa Zoro");
    expect(searchCatalog({ query: "zoro" }).map((card) => card.id)).toEqual(["OP01-025"]);
  });

  it("keeps the list it has when a new one can't be loaded or is malformed", async () => {
    const before = getCatalog().length;
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 404 })));
    expect(await loadOnePieceCards({ force: true })).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(url.endsWith("engine.json") ? '{"cards":"c.json"}' : '[{"id":1}]')));
    expect(await loadOnePieceCards({ force: true })).toBe(false);
    expect(getCatalog()).toHaveLength(before);
  });
});
