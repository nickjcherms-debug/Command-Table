import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { audioManager } from "../../../../audio/AudioManager";
import { usePreferencesStore } from "../../../../stores/preferencesStore";
import { MatchEffects } from "../MatchEffects";
import type { Cue } from "../cues";

const NAMES = { player_one: "Ann", player_two: "Bo" };
const animate = vi.fn(() => ({}) as Animation);

function Table({ cues, cards = ["a", "b"], turn = "player_one", winner, seat = "player_one", moved = false }: { cues: Cue[]; cards?: string[]; turn?: string; winner?: string; seat?: string; moved?: boolean }) {
  const card = (id: string) => <button key={id} type="button" data-card-id={id}>{id}</button>;
  return (
    <div>
      <p data-hud-seat="player_two">Bo</p>
      <div>{moved ? null : cards.map(card)}</div>
      <section>{moved ? cards.map(card) : null}</section>
      <MatchEffects moment={{ cues }} cues={cues} seat={seat} names={NAMES} turnSeat={turn} winner={winner} />
    </div>
  );
}

beforeEach(() => {
  vi.spyOn(audioManager, "playSfx").mockImplementation(() => {});
  vi.spyOn(audioManager, "playStinger").mockImplementation(() => {});
  usePreferencesStore.setState({ animationSpeedMultiplier: 1, vfxQuality: "full" });
  Object.defineProperty(Element.prototype, "animate", { value: animate, configurable: true });
  // Each card lies where its parent says: 100px along for a div, 400px for a section.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return new DOMRect(this.parentElement?.tagName === "SECTION" ? 400 : 100, 50, 60, 80);
  });
  animate.mockClear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (Element.prototype as { animate?: unknown }).animate;
});

const sounds = () => vi.mocked(audioManager.playSfx).mock.calls.map(([name]) => name);

describe("MatchEffects", () => {
  it("stays quiet about what happened before it was shown", () => {
    render(<Table cues={[{ id: 1, kind: "attack" }]} />);
    expect(sounds()).toEqual([]);
    expect(screen.queryByTestId("turn-banner")).toBeNull();
  });

  it("plays each new sound once", () => {
    const old: Cue[] = [{ id: 1, kind: "attack" }];
    const { rerender } = render(<Table cues={old} />);
    rerender(<Table cues={[...old, { id: 2, kind: "draw" }, { id: 3, kind: "draw" }, { id: 4, kind: "damage", cardId: "a", amount: 3 }]} />);
    expect(sounds()).toEqual(["CardDrawn", "DamageDealt"]);
    expect(screen.getByText("-3")).toBeInTheDocument();
  });

  it("shows a player's loss at their panel", () => {
    const { rerender } = render(<Table cues={[]} />);
    rerender(<Table cues={[{ id: 0, kind: "damage", seat: "player_two", amount: 4 }]} />);
    expect(screen.getByText("-4")).toBeInTheDocument();
  });

  it("flies a card that changed zones and leaves the copy unreadable", () => {
    const { rerender } = render(<Table cues={[]} />);
    rerender(<Table cues={[]} moved />);
    const ghosts = screen.getByTestId("match-effects").children;
    expect(ghosts).toHaveLength(2);
    expect(ghosts[0]).toHaveAttribute("aria-hidden", "true");
    expect(ghosts[0]).not.toHaveAttribute("data-card-id");
    expect(animate).toHaveBeenCalledWith([{ translate: "-300px 0px" }, { translate: "0 0" }], expect.anything());
  });

  it("keeps the sound but not the motion when animations are instant", () => {
    usePreferencesStore.setState({ animationSpeedMultiplier: 0 });
    const { rerender } = render(<Table cues={[]} />);
    rerender(<Table cues={[{ id: 0, kind: "damage", cardId: "a", amount: 2 }]} moved turn="player_two" />);
    expect(sounds()).toEqual(["DamageDealt"]);
    expect(animate).not.toHaveBeenCalled();
    expect(screen.queryByText("-2")).toBeNull();
    expect(screen.queryByTestId("turn-banner")).toBeNull();
  });

  it("starts over for another seat or another match", () => {
    const { rerender } = render(<Table cues={[{ id: 5, kind: "play" }]} />);
    rerender(<Table cues={[{ id: 6, kind: "play" }]} seat="player_two" />);
    rerender(<Table cues={[{ id: 0, kind: "play" }]} seat="player_two" />);
    expect(sounds()).toEqual([]);
  });

  it("names the new turn for a moment", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Table cues={[]} turn="player_two" />);
    rerender(<Table cues={[]} turn="player_one" />);
    expect(screen.getByTestId("turn-banner")).toHaveTextContent("Your turn");
    rerender(<Table cues={[]} turn="player_two" />);
    expect(screen.getAllByTestId("turn-banner").at(-1)).toHaveTextContent("Bo's turn");
    act(() => vi.advanceTimersByTime(1300));
    vi.useRealTimers();
  });

  it("ends on the fanfare for the seat's result", () => {
    const { rerender } = render(<Table cues={[]} />);
    rerender(<Table cues={[]} winner="player_two" />);
    expect(audioManager.playStinger).toHaveBeenCalledExactlyOnceWith("defeat");
  });
});
