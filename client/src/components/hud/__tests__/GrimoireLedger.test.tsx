import { act } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useGameStore } from "../../../stores/gameStore.ts";
import { useMultiplayerStore } from "../../../stores/multiplayerStore.ts";
import { usePreferencesStore } from "../../../stores/preferencesStore.ts";
import { buildGameState } from "../../../test/factories/gameStateFactory.ts";
import { GrimoireLedger } from "../GrimoireLedger.tsx";
import { PlayerHud } from "../PlayerHud.tsx";

function row(region: HTMLElement, label: string): HTMLElement {
  const term = within(region).getByText(label, { selector: "dt" });
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`no value for ${label}`);
  return value;
}

describe("GrimoireLedger", () => {
  beforeEach(() => {
    useMultiplayerStore.setState({ activePlayerId: 0, isSpectator: false });
    useGameStore.setState({ gameState: buildGameState(), gameMode: null, waitingFor: null });
  });

  afterEach(() => {
    cleanup();
    usePreferencesStore.setState({ hudStyle: "classic" });
  });

  it("lists the engine's per-player trackers by section", () => {
    const gameState = buildGameState();
    const me = gameState.players[0];
    me.life = 31;
    me.poison_counters = 2;
    me.speed = 3;
    me.player_counters = { Experience: 4, Rad: 1, Ticket: 0 };
    me.lands_played_this_turn = 1;
    me.cards_drawn_this_turn = 2;
    me.life_gained_this_turn = 4;
    me.life_lost_this_turn = 1;
    me.crimes_committed_this_turn = 0;
    me.descended_this_turn = true;
    act(() => {
      useGameStore.setState({ gameState });
    });

    render(<GrimoireLedger playerId={0} />);
    const ledger = screen.getByRole("region", { name: "Ledger" });

    expect(row(ledger, "Life")).toHaveTextContent("31");
    expect(row(ledger, "Poison")).toHaveTextContent("2");
    expect(row(ledger, "Speed")).toHaveTextContent("3");
    expect(row(ledger, "Experience")).toHaveTextContent("4");
    expect(row(ledger, "Rad")).toHaveTextContent("1");
    expect(row(ledger, "Tickets")).toHaveTextContent("0");
    expect(row(ledger, "Lands played")).toHaveTextContent("1");
    expect(row(ledger, "Cards drawn")).toHaveTextContent("2");
    expect(row(ledger, "Life gained")).toHaveTextContent("4");
    expect(row(ledger, "Life lost")).toHaveTextContent("1");
    expect(row(ledger, "Descended")).toHaveTextContent("Yes");
    expect(row(ledger, "Library")).toHaveTextContent(String(me.library.length));
    expect(row(ledger, "Hand")).toHaveTextContent(String(me.hand.length));
  });

  it("dims zero and inactive trackers so live ones stand out", () => {
    render(<GrimoireLedger playerId={0} />);
    const ledger = screen.getByRole("region", { name: "Ledger" });

    expect(row(ledger, "Crimes")).toHaveClass("text-fg-faint");
    expect(row(ledger, "Monarch")).toHaveTextContent("No");
    expect(row(ledger, "Monarch")).toHaveClass("text-fg-faint");
  });

  it("collapses and reopens from its toggle", () => {
    render(<GrimoireLedger playerId={0} />);

    fireEvent.click(screen.getByRole("button", { name: "Close the ledger" }));
    expect(screen.queryByRole("region", { name: "Ledger" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Open the ledger" }));
    expect(screen.getByRole("region", { name: "Ledger" })).toBeInTheDocument();
  });

  it("starts collapsed when asked", () => {
    render(<GrimoireLedger playerId={0} defaultOpen={false} />);

    expect(screen.queryByRole("region", { name: "Ledger" })).toBeNull();
    expect(screen.getByRole("button", { name: "Open the ledger" })).toHaveAttribute("aria-expanded", "false");
  });
});

describe("PlayerHud HUD style", () => {
  beforeEach(() => {
    useMultiplayerStore.setState({ activePlayerId: 0, isSpectator: false });
    useGameStore.setState({ gameState: buildGameState(), gameMode: null, waitingFor: null });
  });

  afterEach(() => {
    cleanup();
    usePreferencesStore.setState({ hudStyle: "classic" });
  });

  it("keeps the original HUD, with no ledger, on the Classic style", () => {
    usePreferencesStore.setState({ hudStyle: "classic" });
    const { container } = render(<PlayerHud />);

    expect(container.querySelector("[data-grimoire-ledger]")).toBeNull();
  });

  it("adds the ledger beside the HUD on the Grimoire style", () => {
    usePreferencesStore.setState({ hudStyle: "grimoire" });
    const { container } = render(<PlayerHud />);

    expect(container.querySelector("[data-grimoire-ledger='0']")).not.toBeNull();
    expect(container.querySelector("[data-player-hud='0']")).not.toBeNull();
  });

  it("defaults to the Classic style", () => {
    expect(usePreferencesStore.getInitialState().hudStyle).toBe("classic");
  });
});
