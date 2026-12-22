import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const submit = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../../../../services/members/cardReports", async (original) => ({
  ...(await original<object>()),
  submitCardReport: submit,
}));

import { GameReportButton } from "../GameReportButton";

const cards = [
  { id: "ELS-1", name: "Elsa - Spirit of Winter", text: "Shift 6" },
  { id: "MIC-1", name: "Mickey Mouse - Brave Little Tailor", text: "Evasive" },
];

describe("GameReportButton", () => {
  afterEach(cleanup);

  it("reports the chosen card of this match with its text and a note", async () => {
    render(<GameReportButton game="lorcana" cards={cards} log="T3: played Elsa" />);
    fireEvent.click(screen.getByRole("button", { name: "Report a card" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Which card?" }), { target: { value: "ELS-1" } });
    fireEvent.change(screen.getByRole("textbox", { name: "What went wrong?" }), { target: { value: "shift cost 7" } });
    fireEvent.click(screen.getByRole("button", { name: "Send report" }));
    await waitFor(() => expect(screen.getByText("Reported ✓")).toBeInTheDocument());
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ game: "lorcana", oracleId: "ELS-1", name: "Elsa - Spirit of Winter", cardText: "Shift 6", note: "shift cost 7", log: "T3: played Elsa", source: "game" }),
    );
  });

  it("can't be opened before any card is known", () => {
    render(<GameReportButton game="fab" cards={[]} />);
    expect(screen.getByRole("button", { name: "Report a card" })).toBeDisabled();
  });

  it("says Not sent when the report can't be filed, and lets the player try again", async () => {
    submit.mockResolvedValueOnce(false);
    render(<GameReportButton game="fab" cards={cards} />);
    fireEvent.click(screen.getByRole("button", { name: "Report a card" }));
    fireEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect(await screen.findByText("Not sent")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send report" })).toBeEnabled();
  });
});
