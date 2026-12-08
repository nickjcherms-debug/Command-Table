import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useGameStore } from "../../../stores/gameStore.ts";
import { TurnTimer } from "../TurnTimer.tsx";

vi.mock("../../../hooks/useTurnStatus.ts", () => ({
  useTurnStatus: () => ({ waitingSeatId: 1, canIActNow: false }),
}));

function setTimer(seconds: number | undefined) {
  useGameStore.setState({
    gameState: { match_config: { match_type: "Bo1", turn_timer_seconds: seconds } },
  } as never);
}

describe("TurnTimer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders nothing when the host chose no clock", () => {
    setTimer(undefined);
    const { container } = render(<TurnTimer />);
    expect(container).toBeEmptyDOMElement();
  });

  it("counts down from the host's limit for the waiting seat", () => {
    setTimer(30);
    render(<TurnTimer />);
    expect(screen.getByRole("timer")).toHaveTextContent("0:30");
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.getByRole("timer")).toHaveTextContent("0:25");
  });
});
