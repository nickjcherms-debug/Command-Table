import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useHudStore, useImmersiveMatch } from "../hudStore";
import { EdgeDrawer, GameHudMenu, HudDock } from "../MatchHud";

function Immersive({ active }: { active: boolean }) {
  useImmersiveMatch(active);
  return null;
}

describe("MatchHud", () => {
  it("counts immersive tables and releases them on unmount", () => {
    const { rerender, unmount } = render(<><Immersive active /><Immersive active /></>);
    expect(useHudStore.getState().immersive).toBe(2);
    rerender(<><Immersive active /><Immersive active={false} /></>);
    expect(useHudStore.getState().immersive).toBe(1);
    unmount();
    expect(useHudStore.getState().immersive).toBe(0);
  });

  it("keeps dock controls hidden until opened, and Escape closes it", () => {
    render(<HudDock label="Table controls" summary="Turn 2"><button type="button">End turn</button></HudDock>);
    expect(screen.queryByRole("button", { name: "End turn" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Table controls/ }));
    expect(screen.getByRole("button", { name: "End turn" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "End turn" })).toBeNull();
  });

  it("opens the log drawer from its edge tab", () => {
    render(<EdgeDrawer label="Game log" closeLabel="Close"><p>Alice drew</p></EdgeDrawer>);
    expect(screen.queryByText("Alice drew")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Game log" }));
    expect(screen.getByRole("complementary", { name: "Game log" })).toBeTruthy();
    expect(screen.getByText("Alice drew")).toBeTruthy();
  });

  it("game menu: this game's options, concede after a second tap, main menu, and it hides the site header", () => {
    const onConcede = vi.fn();
    const onMainMenu = vi.fn();
    render(<GameHudMenu options={<button type="button">Player info</button>} onConcede={onConcede} onMainMenu={onMainMenu} />);
    expect(useHudStore.getState().immersive).toBe(1);
    expect(screen.queryByRole("button", { name: "Player info" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    expect(screen.getByRole("button", { name: "Player info" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Concede" }));
    expect(onConcede).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Concede? Tap again" }));
    expect(onConcede).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Main menu" }));
    expect(onMainMenu).toHaveBeenCalledOnce();
  });
});
