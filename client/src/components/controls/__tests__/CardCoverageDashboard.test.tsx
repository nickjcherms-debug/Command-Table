import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { CardCoverageDashboard } from "../CardCoverageDashboard";

it("names the Commander legality list Commander and says when the numbers were published", async () => {
  vi.stubGlobal("__COVERAGE_DATA_URL__", "/coverage.json");
  const half = { total_cards: 2, supported_cards: 1, coverage_pct: 50 };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(
    JSON.stringify({ ...half, cards: [], coverage_by_format: { commander: half } }),
    { headers: { "Last-Modified": "Sun, 27 Dec 2026 12:00:00 GMT" } },
  )));

  render(<CardCoverageDashboard />);

  expect(await screen.findByText(/^Updated Dec 27, 2026/)).toBeTruthy();
  expect(screen.getByText("Commander")).toBeTruthy();
  expect(screen.queryByText("Planechase Commander")).toBeNull();
});
