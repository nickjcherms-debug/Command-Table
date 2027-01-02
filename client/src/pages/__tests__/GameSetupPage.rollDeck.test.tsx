import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";

import { ACTIVE_DECK_KEY, getDeckMeta, RANDOM_DECK_SELECTION } from "../../constants/storage";
import { GameSetupPage } from "../GameSetupPage";

vi.mock("../../components/menu/MenuParticles", () => ({ MenuParticles: () => null }));
vi.mock("../../hooks/useCardImage", () => ({
  useCardImage: () => ({ src: null, isLoading: false }),
}));
vi.mock("../../audio/useAudioContext", () => ({ useAudioContext: () => undefined }));
vi.mock("../../adapter/wasm-adapter", () => ({
  getSharedAdapter: () => ({ warmCardDatabase: () => Promise.resolve() }),
}));
vi.mock("../../components/menu/MyDecks", async () => {
  const actual = await vi.importActual<typeof import("../../components/menu/MyDecks")>(
    "../../components/menu/MyDecks",
  );
  return { ...actual, MyDecks: () => null };
});
vi.mock("../../hooks/useDecks", async () => {
  const actual = await vi.importActual<typeof import("../../hooks/useDecks")>(
    "../../hooks/useDecks",
  );
  return { ...actual, useDecks: () => ({ decks: null, status: "success" as const }) };
});
vi.mock("../../services/deckCompatibility", () => ({
  evaluateDeckCompatibilityBatch: vi.fn().mockResolvedValue({}),
}));
vi.mock("../../hooks/useBracketEstimate", () => ({
  useBracketEstimate: () => ({ estimate: null, loading: false, unsupported: false }),
}));
vi.mock("../../hooks/useSetSymbols", () => ({ useSetSymbol: () => null }));
vi.mock("../../stores/cardDataStore", () => {
  const store = (selector: (state: { status: string }) => unknown) => selector({ status: "ready" });
  store.getState = () => ({ warm: vi.fn().mockResolvedValue(undefined) });
  return { useCardDataStore: store };
});
// The Start button is gated on the AI seats having at least one legal deck.
// The real component resolves that from the card database; report one so the
// gate opens without pulling the catalog in.
vi.mock("../../components/menu/AiOpponentConfig", () => ({
  AiOpponentConfig: ({
    onCandidateCountChange,
  }: {
    onCandidateCountChange: (count: number) => void;
  }) => {
    onCandidateCountChange(1);
    return null;
  },
}));

vi.mock("../../services/deckGenerator", () => ({
  rollDeck: vi.fn(async () => ({
    deck: { commander: "Black Commander", cards: [{ name: "Swamp", count: 99 }] },
    summary: { lands: 99, creatures: 0, ramp: 0, draw: 0, removal: 0, averageCost: 0, price: 0 },
    tier: 3,
  })),
}));

function renderSetup(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/game-setup" element={<GameSetupPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("GameSetupPage — Roll a deck", () => {
  it("rolls a Commander deck, saves it and selects it", async () => {
    renderSetup("/game-setup?format=Commander");
    fireEvent.click(await screen.findByRole("button", { name: "Roll a deck" }));
    fireEvent.click(await screen.findByRole("button", { name: "Roll" }));
    fireEvent.click(await screen.findByRole("button", { name: "Play this deck" }));
    await waitFor(() => expect(localStorage.getItem(ACTIVE_DECK_KEY)).toBe("Rolled · Black Commander"));
    expect(getDeckMeta("Rolled · Black Commander")?.rolled).toBe(true);
  });

  it.each(["Standard", "Brawl"])("is not offered for %s, which takes a different deck", async (format) => {
    renderSetup(`/game-setup?format=${format}`);
    expect(await screen.findByLabelText("Starting Life")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Roll a deck" })).toBeNull();
  });
});

describe("GameSetupPage — presets", () => {
  it("picks a random deck when none is chosen, so the match can start", async () => {
    renderSetup("/game-setup?format=Commander");
    const start = await screen.findByRole("button", { name: /^Start Match/ });
    expect(start).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Practice vs Easy" }));
    await waitFor(() => expect(start).toBeEnabled());
    expect(localStorage.getItem(ACTIVE_DECK_KEY)).toBe(RANDOM_DECK_SELECTION);
  });

  it("keeps the deck the player already chose", async () => {
    localStorage.setItem(ACTIVE_DECK_KEY, "My deck");
    renderSetup("/game-setup?format=Commander");
    fireEvent.click(await screen.findByRole("button", { name: "Practice vs Easy" }));
    expect(localStorage.getItem(ACTIVE_DECK_KEY)).toBe("My deck");
  });
});
