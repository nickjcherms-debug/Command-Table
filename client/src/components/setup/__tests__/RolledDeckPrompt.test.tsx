import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ACTIVE_DECK_KEY, getDeckMeta, listSavedDeckNames } from "../../../constants/storage";
import { saveRolledDeck } from "../../../services/deckGenerator/rolledDecks";
import { RolledDeckPrompt } from "../RolledDeckPrompt";

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

async function renderWithRolledDeck() {
  const name = await saveRolledDeck({ commander: "Black Commander", cards: [{ name: "Swamp", count: 99 }] });
  localStorage.setItem(ACTIVE_DECK_KEY, name);
  render(
    <MemoryRouter initialEntries={["/game"]}>
      <Routes>
        <Route path="*" element={<><RolledDeckPrompt /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  );
  return name;
}

describe("RolledDeckPrompt", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("shows nothing when the deck played was not rolled", () => {
    render(<MemoryRouter><RolledDeckPrompt /></MemoryRouter>);
    expect(screen.queryByRole("region", { name: /rolled deck/i })).toBeNull();
  });

  it("keeps the deck", async () => {
    const name = await renderWithRolledDeck();
    fireEvent.click(screen.getByRole("button", { name: "Keep deck" }));
    await waitFor(() => expect(getDeckMeta(name)?.rolled).toBeUndefined());
    expect(listSavedDeckNames()).toContain(name);
    expect(await screen.findByText(/saved to your decks/i)).toBeTruthy();
  });

  it("keeps the deck and opens it in the builder", async () => {
    const name = await renderWithRolledDeck();
    fireEvent.click(screen.getByRole("button", { name: "Keep and edit" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/deck-builder?deck=${encodeURIComponent(name)}`));
    expect(getDeckMeta(name)?.rolled).toBeUndefined();
  });

  it("discards the deck", async () => {
    const name = await renderWithRolledDeck();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(listSavedDeckNames()).not.toContain(name));
    expect(screen.queryByRole("region", { name: /rolled deck/i })).toBeNull();
  });
});
