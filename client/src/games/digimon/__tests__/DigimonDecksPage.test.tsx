import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadSavedDecks } from "../../../services/digimonDecks";
import { DigimonDecksPage } from "../routes/DigimonDecksPage";
import type { CardInfo, Decklist } from "../engine/types";

const card = (cardId: string, name: string, kinds = ["Digimon"]): CardInfo => ({
  cardId, name, kinds, colors: ["Red"], level: 3, playCost: 3, dp: 2000, evoCosts: [], forms: [], attributes: [], types: [],
  effectText: "", inheritedEffectText: "", securityEffectText: "", rarity: "C", imageUrls: [],
});
const AGUMON = card("BT1-010", "Agumon");
const KOROMON = card("ST1-01", "Koromon", ["DigiEgg"]);

// The engine (a Web Worker in the app) is the boundary: legal means 50 main-deck cards.
const engine = {
  decks: vi.fn(async () => [{ deckId: "st1", name: "Starter Red", archetype: "", colors: ["Red"], category: "official-recipe", mainDeck: Array(50).fill("BT1-010"), eggDeck: ["ST1-01"] }]),
  searchCards: vi.fn(async () => ({ total: 2, cards: [AGUMON, KOROMON] })),
  checkDeck: vi.fn(async (deck: Decklist) => ({
    ok: deck.mainDeck.length === 50,
    ...(deck.mainDeck.length === 50 ? {} : { reason: "Main deck must have 50 cards" }),
    mainCount: deck.mainDeck.length, eggCount: deck.eggDeck.length, copyLimits: { "BT1-010": 4, "ST1-01": 4 },
  })),
  cards: vi.fn(async (ids: string[]) => Object.fromEntries(ids.map((id) => [id, id === "ST1-01" ? KOROMON : AGUMON]))),
  importDeck: vi.fn(async () => ({ mainDeck: ["BT1-010", "BT1-010"], eggDeck: [], skipped: 1, trimmed: 0 })),
  exportDeck: vi.fn(async () => "// Deck\n4 Agumon BT1-010"),
  terminate: vi.fn(),
};
vi.mock("../engine/DigimonEngine", () => ({
  DigimonEngine: vi.fn(function DigimonEngine() {
    return engine;
  }),
}));

const renderPage = () => render(<MemoryRouter><DigimonDecksPage /></MemoryRouter>);

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DigimonDecksPage", () => {
  it("adds searched cards to the right section, up to the engine's copy limit", async () => {
    renderPage();
    const agumon = await screen.findByRole("button", { name: "Add Agumon BT1-010" });
    for (let i = 0; i < 4; i++) fireEvent.click(agumon);
    fireEvent.click(screen.getByRole("button", { name: "Add Koromon ST1-01" }));

    expect(await screen.findByText("Main deck (4/50)")).toBeTruthy();
    expect(screen.getByText("Digi-Egg deck (1/5)")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "Add Agumon" })).toBeDisabled());
    expect(screen.getByText(/Main deck must have 50 cards/)).toBeTruthy();
  });

  it("starts from a starter deck and saves it as legal for matches", async () => {
    renderPage();
    const starter = await screen.findByLabelText("Start from a starter deck");
    await waitFor(() => expect(within(starter).getByRole("option", { name: "Starter Red" })).toBeTruthy());
    fireEvent.change(starter, { target: { value: "st1" } });
    expect(await screen.findByText(/Ready to play/)).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    const [saved] = loadSavedDecks();
    expect(saved).toMatchObject({ name: "Starter Red", legal: true });
    expect(saved!.mainDeck).toHaveLength(50);
    expect(screen.getByRole("button", { name: /Starter Red/ })).toHaveTextContent("Legal");
  });

  it("imports a pasted list through the engine and reports what it skipped", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Import a deck list"), { target: { value: "2 Agumon BT1-010\n1 Nope ZZ9-999" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Import" })));
    expect(engine.importDeck).toHaveBeenCalledWith("2 Agumon BT1-010\n1 Nope ZZ9-999");
    expect(screen.getByText("Imported 2 cards (1 unknown, 0 over a limit).")).toBeTruthy();
    expect(screen.getByText("Main deck (2/50)")).toBeTruthy();
  });

  it("filters search through the engine", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Digi-Egg" }));
    await waitFor(() => expect(engine.searchCards).toHaveBeenLastCalledWith(expect.objectContaining({ kinds: ["DigiEgg"], offset: 0 })));
  });
});
