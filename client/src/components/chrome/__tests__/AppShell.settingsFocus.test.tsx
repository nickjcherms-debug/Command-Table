import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";

import { DeckBuilderPage } from "../../../pages/DeckBuilderPage";
import { AppShell } from "../AppShell";

vi.mock("../../../hooks/useChangelog", () => ({
  useChangelog: () => ({
    hasUnread: false,
    entries: [],
    loading: false,
    failed: false,
    openAndLoad: vi.fn(),
  }),
}));
vi.mock("../../menu/MenuParticles", () => ({ SceneParticles: () => null }));
vi.mock("../../modal/WhatsNewModal", () => ({ WhatsNewModal: () => null }));
vi.mock("../../settings/visual-packs/VisualPackManager.tsx", () => ({
  VisualPackManager: () => null,
}));
vi.mock("../AccountControl", () => ({ AccountControl: () => null }));
vi.mock("../BuildBadge", () => ({ BuildBadge: () => null }));
vi.mock("../CardDataLoadingBar", () => ({ CardDataLoadingBar: () => null }));
vi.mock("../FullscreenButton", () => ({ FullscreenButton: () => null }));
vi.mock("../TabBar", () => ({ TabBar: () => null }));
vi.mock("../VolumeControl", () => ({ VolumeControl: () => null }));

function renderShell(page = <div>Decks page</div>) {
  render(
    <MemoryRouter initialEntries={["/decks"]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/decks" element={page} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

  // Settings is a single medallion in the chrome cluster (the top bar no longer has its own).
  const chromeSettings = screen.getByRole("button", { name: "Settings" });
  return { chromeSettings };
}

async function closeSettings(): Promise<void> {
  const dialog = await screen.findByRole("dialog", { name: "Settings" });
  await waitFor(() => expect(dialog).toHaveFocus());
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeInTheDocument(),
  );
}

describe("AppShell settings focus restoration", () => {
  afterEach(cleanup);

  it("opens Data from the deck search row and returns focus to Sleeve", async () => {
    const { chromeSettings } = renderShell(<DeckBuilderPage />);
    // Wide screens put the search filters in a drop-down bar across the top, so
    // the deck row starts with Sleeves (the Search toggle exists only on phones).
    expect(screen.getByRole("search", { name: "Search the archives" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Search" })).not.toBeInTheDocument();
    const sleeve = screen.getByRole("button", { name: "Sleeves" });
    const deckPanel = screen.getByRole("tabpanel", { name: /deck/i });
    expect(deckPanel).toContainElement(sleeve);

    fireEvent.click(sleeve);
    const picker = screen.getByRole("dialog", { name: "Deck sleeve" });
    fireEvent.click(within(picker).getByRole("button", { name: "Upload custom images in Settings → Data" }));
    expect(picker).not.toBeInTheDocument();

    const settings = screen.getByRole("dialog", { name: "Settings" });
    expect(within(settings).getByRole("region", { name: "Custom sleeves" })).toBeInTheDocument();
    await closeSettings();
    expect(sleeve).toHaveFocus();

    fireEvent.click(chromeSettings);
    expect(screen.queryByRole("region", { name: "Custom sleeves" })).not.toBeInTheDocument();
    await closeSettings();
    expect(chromeSettings).toHaveFocus();
  });

  it("returns the controlled modal to the Chrome launcher", async () => {
    const { chromeSettings } = renderShell();
    expect(within(screen.getByRole("navigation", { name: "Primary navigation" })).queryByRole("button", { name: "Settings" })).toBeNull();

    fireEvent.click(chromeSettings);
    await closeSettings();

    expect(chromeSettings).toHaveFocus();
  });
});
