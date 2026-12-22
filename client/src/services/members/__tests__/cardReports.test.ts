import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn(async (_name: string, _args: Record<string, unknown>) => ({ error: null })));
vi.mock("../../cloudSync/supabaseClient", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseClient: () => ({ rpc }),
}));

import { submitCardReport, type CardReportSubmission } from "../cardReports";

const base: CardReportSubmission = {
  oracleId: "o1", faceName: "", name: "Mana Drain", source: "game", zone: null, turn: null,
  gameMode: null, supported: null, total: null, note: "", log: "",
};

describe("submitCardReport", () => {
  beforeEach(() => rpc.mockClear());

  it("files Magic reports exactly as before, with no card text", async () => {
    await submitCardReport(base);
    expect(rpc).toHaveBeenCalledWith("report_card", expect.objectContaining({ p_game: "mtg" }));
    expect(rpc.mock.calls[0][1]).not.toHaveProperty("p_card_text");
  });

  it("files other games' reports with the card's own text, capped", async () => {
    await submitCardReport({ ...base, game: "lorcana", cardText: "x".repeat(5000) });
    const args = rpc.mock.calls[0][1] as Record<string, string>;
    expect(args.p_game).toBe("lorcana");
    expect(args.p_card_text).toHaveLength(4000);
  });
});
