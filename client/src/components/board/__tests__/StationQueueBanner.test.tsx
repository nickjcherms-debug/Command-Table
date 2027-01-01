import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PlayerId } from "../../../adapter/types.ts";
import { useGameStore } from "../../../stores/gameStore.ts";
import { useMultiplayerStore } from "../../../stores/multiplayerStore.ts";
import { buildGameObject } from "../../../test/factories/gameObjectFactory.ts";
import { gameStateFactory } from "../../../test/factories/gameStateFactory.ts";
import { StationQueueBanner } from "../StationQueueBanner.tsx";

const dispatch = vi.hoisted(() => vi.fn());

vi.mock("../../../hooks/useGameDispatch.ts", () => ({
  useGameDispatch: () => dispatch,
}));

function seedQueue(owner: PlayerId | null): void {
  const factory = gameStateFactory
    .withPlayers(0, 1)
    .withObjects(
      buildGameObject({ id: 30, name: "The Eternity Elevator" }),
      buildGameObject({ id: 22, name: "Stoic Star-Captain" }),
      buildGameObject({ id: 21, name: "Grizzly Bears" }),
    );
  const gameState = owner === null
    ? factory.build()
    : factory
      .withStationQueue({
        owner,
        spacecraft: { object_id: 30, incarnation: 0 },
        remaining: [
          { object_id: 22, incarnation: 0 },
          { object_id: 21, incarnation: 0 },
        ],
        in_flight: 99,
      })
      .build();
  act(() => {
    useGameStore.setState({ gameState, waitingFor: gameState.waiting_for });
  });
}

describe("StationQueueBanner", () => {
  beforeEach(() => {
    dispatch.mockClear();
    dispatch.mockResolvedValue(undefined);
    act(() => {
      useGameStore.setState({ gameMode: "ai" });
      useMultiplayerStore.setState({ activePlayerId: 0, isSpectator: false, playerNames: new Map() });
    });
  });

  afterEach(() => {
    cleanup();
    act(() => {
      useGameStore.setState({ gameMode: "ai" });
      useMultiplayerStore.setState({ isSpectator: false });
    });
  });

  it("shows the owner the spacecraft, the queued creatures in order and a Stop that withdraws the queue", () => {
    seedQueue(0);
    render(<StationQueueBanner />);

    const region = screen.getByRole("region", { name: "Station queue" });
    expect(screen.getByRole("status")).toContainElement(region);
    expect(within(region).getByText("Stationing The Eternity Elevator")).toBeInTheDocument();
    expect(within(region).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Stoic Star-Captain",
      "Grizzly Bears",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Stop stationing The Eternity Elevator" }));

    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: "CancelStationQueue" });
  });

  it("shows other players the queue without a Stop", () => {
    seedQueue(1);
    render(<StationQueueBanner />);

    expect(screen.getByText(/is stationing The Eternity Elevator$/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Stop/ })).not.toBeInTheDocument();
  });

  it("shows spectators the queue without a Stop", () => {
    act(() => {
      useGameStore.setState({ gameMode: "spectate" });
      useMultiplayerStore.setState({ isSpectator: true });
    });
    seedQueue(0);
    render(<StationQueueBanner />);

    expect(screen.getByText(/is stationing The Eternity Elevator$/)).toBeInTheDocument();
    expect(screen.queryByText("Stationing The Eternity Elevator")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Stop/ })).not.toBeInTheDocument();
  });

  it("renders nothing without a Station queue", () => {
    seedQueue(null);
    render(<StationQueueBanner />);

    expect(screen.queryByRole("region", { name: "Station queue" })).not.toBeInTheDocument();
    // The polite live region stays mounted so a queue's arrival is announced.
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });
});
