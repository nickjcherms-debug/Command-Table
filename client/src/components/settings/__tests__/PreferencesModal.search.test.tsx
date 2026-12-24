import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PreferencesModal } from "../PreferencesModal";

vi.mock("../../../services/backup", () => ({
  downloadBackup: vi.fn(),
  importBackupFromFile: vi.fn(),
}));
vi.mock("../visual-packs/VisualPackManager.tsx", () => ({ VisualPackManager: () => null }));

describe("PreferencesModal search and What's New", () => {
  afterEach(() => cleanup());

  it("search finds a setting on another tab and hides the rest", () => {
    render(<PreferencesModal onClose={vi.fn()} initialTab="gameplay" />);
    expect(screen.getByText("Card Size")).toBeInTheDocument();
    expect(screen.queryByText("Mute All")).toBeNull();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search settings" }), { target: { value: "mute" } });
    expect(screen.getByText("Mute All")).toBeInTheDocument();
    expect(screen.queryByText("Card Size")).toBeNull();

    // Picking a tab clears the search.
    fireEvent.click(screen.getByRole("button", { name: "Gameplay" }));
    expect(screen.getByRole("searchbox", { name: "Search settings" })).toHaveValue("");
    expect(screen.getByText("Card Size")).toBeInTheDocument();
  });

  it("offers What's New only when the caller can open it", () => {
    const onWhatsNew = vi.fn();
    const { rerender } = render(<PreferencesModal onClose={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /What's New/ })).toBeNull();
    rerender(<PreferencesModal onClose={vi.fn()} onWhatsNew={onWhatsNew} whatsNewUnread />);
    fireEvent.click(screen.getByRole("button", { name: /What's New/ }));
    expect(onWhatsNew).toHaveBeenCalledOnce();
  });
});
