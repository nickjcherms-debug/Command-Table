import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DECK_METADATA_KEY, loadSavedDeck, STORAGE_KEY_PREFIX } from "../../../constants/storage";
import { deckVersion } from "../../../services/deckStats";
import { isDeckReport, type DeckFinding, type DeckReport } from "../../../types/deckReport";
import { DeckAnalysisDialog } from "../DeckAnalysisDialog";

const deckReport = vi.fn();
vi.mock("../../../adapter/wasm-adapter", () => ({ getSharedAdapter: () => ({ deckReport }) }));

const cards = (area: DeckFinding["area"], verdict: DeckFinding["verdict"], value: number, names: string[] = []): DeckFinding => ({
  area, verdict, measure: { unit: "cards", value, low: 8, high: 12 }, cards: names,
});
const report = (...findings: DeckFinding[]): DeckReport => ({ findings, unknown: [] });

function save(commander: string[], record?: object, lab?: object) {
  localStorage.setItem(`${STORAGE_KEY_PREFIX}Goblins`, JSON.stringify({ main: [{ name: "Mountain", count: 99 }], sideboard: [], commander }));
  const version = deckVersion(loadSavedDeck("Goblins")!);
  localStorage.setItem(DECK_METADATA_KEY, JSON.stringify({ Goblins: { addedAt: 1, record, lab: lab && { version, withheld: 0, lastPlayedAt: 1, ...lab } } }));
}

beforeEach(() => {
  localStorage.clear();
  deckReport.mockReset();
});
afterEach(cleanup);

describe("DeckAnalysisDialog", () => {
  it("sorts the engine's findings into what the deck does well and lacks", async () => {
    save(["Krenko"]);
    deckReport.mockResolvedValue(report(cards("ramp", "strength", 13, ["Sol Ring"]), cards("card_draw", "too_low", 2), cards("interaction", "on_track", 9)));
    render(<DeckAnalysisDialog deckName="Goblins" onClose={() => {}} />);
    const good = await screen.findByRole("region", { name: "What it does well" });
    expect(within(good).getByText("Ramp")).toBeInTheDocument();
    expect(within(good).getByText("Sol Ring")).toBeInTheDocument();
    const lacking = screen.getByRole("region", { name: "Where it is lacking" });
    expect(within(lacking).getByText(/Cards that draw or give extra cards: 2\. Aim for 8–12/)).toBeInTheDocument();
    expect(screen.getByText(/Within the usual range: Answers/)).toBeInTheDocument();
  });

  it("keeps the player's games and the AI-only games apart", async () => {
    save(["Krenko"], { wins: 3, losses: 1, draws: 0, recent: ["win", "loss"] }, { played: 40, counted: 40, wins: 20 });
    deckReport.mockResolvedValue(report());
    render(<DeckAnalysisDialog deckName="Goblins" onClose={() => {}} />);
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText(/20 of 40 won/)).toBeInTheDocument();
    expect(await screen.findByText("Wins more than its fair share of AI games.")).toBeInTheDocument();
  });

  it("says a deck without a commander isn't judged, and never asks the engine", () => {
    save([]);
    render(<DeckAnalysisDialog deckName="Goblins" onClose={() => {}} />);
    expect(screen.getByText(/Add a commander to see them/)).toBeInTheDocument();
    expect(deckReport).not.toHaveBeenCalled();
  });

  it("survives an engine that can't answer", async () => {
    save(["Krenko"]);
    deckReport.mockRejectedValue(new Error("no engine"));
    render(<DeckAnalysisDialog deckName="Goblins" onClose={() => {}} />);
    expect(await screen.findByText("This engine reading isn't available right now.")).toBeInTheDocument();
  });

  it("opens the deck in the lab", () => {
    save([]);
    const onOpenLab = vi.fn();
    render(<DeckAnalysisDialog deckName="Goblins" onClose={() => {}} onOpenLab={onOpenLab} />);
    fireEvent.click(screen.getByRole("button", { name: "Open the full Deck Lab" }));
    expect(onOpenLab).toHaveBeenCalledWith("Goblins");
  });

  // Every verdict deck_report.rs can give, as it is sent over the bridge.
  it.each<DeckFinding>([
    ...(["ramp", "card_draw", "interaction", "sweepers"] as const).flatMap((area) => [cards(area, "strength", 9), cards(area, "too_low", 1)]),
    ...(["strength", "too_low", "too_high"] as const).map((verdict) => cards("lands", verdict, 30)),
    ...(["strength", "too_high"] as const).map((verdict): DeckFinding => ({ area: "curve", verdict, measure: { unit: "mana_value", value: 412, low: 0, high: 350 }, cards: [] })),
    { area: "commander_timing", verdict: "strength", measure: { unit: "turn", value: 3, low: 3, high: 4 }, cards: [] },
    { area: "commander_timing", verdict: "too_high", measure: { unit: "turn", value: 7, low: 3, high: 4 }, cards: [] },
    { area: "commander_timing", verdict: "too_high", measure: { unit: "turn", value: null, low: 3, high: 4 }, cards: [] },
    ...(["strength", "too_low"] as const).map((verdict): DeckFinding => ({ area: "color_balance", verdict, measure: { unit: "color_share", color: "Blue", value: 10, low: 40, high: 50 }, cards: [] })),
  ])("has a sentence for $area $verdict", async (finding) => {
    expect(isDeckReport(report(finding))).toBe(true);
    save(["Krenko"]);
    deckReport.mockResolvedValue(report(finding));
    render(<DeckAnalysisDialog deckName="Goblins" onClose={() => {}} />);
    await screen.findByRole("region", { name: "What it does well" });
    expect(document.body.textContent).not.toMatch(/report\.finding|\{\{/);
  });
});
