import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CardReportContext } from "../../../hooks/useCardReport.ts";
import { submitCardReport } from "../../../services/members/cardReports.ts";
import { ReportCardButton } from "../ReportCardButton.tsx";

// The server call is the boundary: each case decides whether the report was stored.
vi.mock("../../../services/members/cardReports.ts", () => ({
  REPORT_NOTE_MAX: 500,
  submitCardReport: vi.fn(),
}));

/**
 * A report context for one card. Every case reports its own oracle id: the
 * reported-cards store lives for the session and is never reset, so a shared
 * card would carry one case's "Reported" into the next.
 */
function reportContext(oracleId: string): CardReportContext {
  return {
    oracleId,
    faceName: "Starship Enterprise",
    name: "Starship Enterprise",
    zone: "Battlefield",
    supported: 3,
    total: 4,
  };
}

function sendWithNote(note: string) {
  fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
  fireEvent.change(screen.getByLabelText("What went wrong?"), { target: { value: note } });
  fireEvent.click(screen.getByRole("button", { name: "Send report" }));
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ReportCardButton", () => {
  it("sends the note with the card and reads Reported once stored", async () => {
    vi.mocked(submitCardReport).mockResolvedValue(true);
    render(<ReportCardButton className="text-[11px]" {...reportContext("oracle-stored")} />);

    sendWithNote("No mana on my next main phase");

    expect(submitCardReport).toHaveBeenCalledWith(
      expect.objectContaining({
        oracleId: "oracle-stored",
        source: "game",
        zone: "Battlefield",
        supported: 3,
        total: 4,
        note: "No mana on my next main phase",
      }),
    );
    expect(await screen.findByRole("button", { name: "Reported ✓" })).toBeDisabled();
  });

  it("cancel closes the note without sending", () => {
    render(<ReportCardButton className="text-[11px]" {...reportContext("oracle-cancel")} />);

    fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(submitCardReport).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Report a problem" })).toBeEnabled();
  });

  it("never claims Reported for a report that was not stored, and allows a retry", async () => {
    vi.mocked(submitCardReport).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<ReportCardButton className="text-[11px]" {...reportContext("oracle-retried")} />);

    sendWithNote("");
    fireEvent.click(await screen.findByRole("button", { name: "Not sent" }));
    fireEvent.click(screen.getByRole("button", { name: "Send report" }));

    await waitFor(() => expect(submitCardReport).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: "Reported ✓" })).toBeDisabled();
  });

  it("leaves a failed card reportable on every other surface showing it", async () => {
    vi.mocked(submitCardReport).mockResolvedValue(false);
    render(
      <>
        <ReportCardButton className="text-[11px]" {...reportContext("oracle-shared")} />
        <ReportCardButton className="text-[11px]" {...reportContext("oracle-shared")} />
      </>,
    );

    fireEvent.click(screen.getAllByRole("button", { name: "Report a problem" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Send report" }));

    expect(await screen.findByRole("button", { name: "Not sent" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Report a problem" })).toBeEnabled();
  });
});
