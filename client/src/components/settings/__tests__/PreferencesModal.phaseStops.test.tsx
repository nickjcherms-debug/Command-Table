import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePreferencesStore } from "../../../stores/preferencesStore";
import { PreferencesModal } from "../PreferencesModal";

vi.mock("../../../services/backup", () => ({
  downloadBackup: vi.fn(),
  importBackupFromFile: vi.fn(),
}));

describe("PreferencesModal phase stops", () => {
  afterEach(() => cleanup());

  it("clears every phase stop in one click", () => {
    usePreferencesStore.setState({
      phaseStops: [
        { phase: "Upkeep", scope: "AllTurns" },
        { phase: "DeclareBlockers", scope: "OpponentsTurns" },
      ],
    });
    render(<PreferencesModal onClose={vi.fn()} initialTab="gameplay" />);

    expect(screen.getByText(/2 phase stops set/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear all phase stops" }));

    expect(usePreferencesStore.getState().phaseStops).toEqual([]);
    expect(screen.getByText(/No phase stops set/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear all phase stops" })).toBeDisabled();
  });
});
