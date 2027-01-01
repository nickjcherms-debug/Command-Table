import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { GameState } from "../../../adapter/types";
import { useGameStore } from "../../../stores/gameStore";
import { IncomingDamageBadge } from "../IncomingDamageBadge";

const publish = (incoming_combat_damage?: Record<string, number>) =>
  act(() => useGameStore.setState({ gameState: { derived: { incoming_combat_damage } } as unknown as GameState }));

afterEach(() => {
  cleanup();
  useGameStore.setState({ gameState: null });
});

describe("IncomingDamageBadge", () => {
  it("shows the engine's total for its own player and follows it after blocks", () => {
    publish({ "0": 12, "2": 3 });
    render(<IncomingDamageBadge playerId={0} />);
    expect(screen.getByRole("img", { name: "Incoming combat damage: 12" })).toBeInTheDocument();
    publish({ "0": 0 });
    expect(screen.getByRole("img", { name: "Incoming combat damage: 0" })).toBeInTheDocument();
  });

  it("shows nothing when the engine publishes no total", () => {
    publish();
    render(<IncomingDamageBadge playerId={0} />);
    expect(screen.queryByTestId("incoming-damage")).not.toBeInTheDocument();
  });
});
