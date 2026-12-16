import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HintLayer } from "../Hints";
import { HINT_GAMES, hintsOn, loadProgress, saveProgress } from "../progress";
import type { TourStep } from "../types";
import { useTour } from "../useTour";
import type { BuilderTheme } from "../../deckbuilder/types";

const theme: BuilderTheme = { bg: "#000", panel: "#111", border: "#333", accent: "#ff0", onAccent: "#000", text: "#fff", muted: "#aaa", headingFont: "font-display" };

interface View {
  turn: number;
  mine: boolean;
  played: number;
}

const steps: TourStep<View>[] = [
  { id: "read", title: "Read", body: "" },
  { id: "play", title: "Play", body: "", ready: (v) => v.mine, done: (v, start) => v.played > start.played },
  { id: "end", title: "End", body: "", ready: (v) => v.mine, done: (v) => !v.mine },
  { id: "wrap", title: "Wrap", body: "" },
];

afterEach(cleanup);

describe("useTour", () => {
  const run = (initial: View, ended = false) =>
    renderHook(({ view, over }) => useTour(steps, view, true, over), { initialProps: { view: initial, over: ended } });

  it("finishes reading steps with Next and action steps when the game gets there", () => {
    const { result, rerender } = run({ turn: 1, mine: true, played: 0 });
    expect(result.current.step?.id).toBe("read");
    expect(result.current.waitsForAction).toBe(false);
    act(() => result.current.next());
    expect(result.current.step?.id).toBe("play");
    expect(result.current.waitsForAction).toBe(true);
    rerender({ view: { turn: 1, mine: true, played: 1 }, over: false });
    expect(result.current.step?.id).toBe("end");
  });

  it("waits for a step's moment, then keeps checking it after the moment passes", () => {
    const { result, rerender } = run({ turn: 1, mine: false, played: 0 });
    act(() => result.current.next());
    expect(result.current.ready).toBe(false);
    rerender({ view: { turn: 2, mine: true, played: 0 }, over: false });
    expect(result.current.ready).toBe(true);
    rerender({ view: { turn: 2, mine: true, played: 1 }, over: false });
    // "End your turn": ending the turn makes the step stop applying, which is exactly when it is done.
    expect(result.current.step?.id).toBe("end");
    rerender({ view: { turn: 3, mine: false, played: 1 }, over: false });
    expect(result.current.step?.id).toBe("wrap");
  });

  it("lets Back revisit a finished step without skipping straight past it", () => {
    const { result, rerender } = run({ turn: 1, mine: true, played: 0 });
    act(() => result.current.next());
    rerender({ view: { turn: 1, mine: true, played: 1 }, over: false });
    expect(result.current.step?.id).toBe("end");
    act(() => result.current.back());
    rerender({ view: { turn: 1, mine: true, played: 2 }, over: false });
    expect(result.current.step?.id).toBe("play");
    expect(result.current.waitsForAction).toBe(false);
  });

  it("jumps to the wrap-up when the game ends mid-tour", () => {
    const { result, rerender } = run({ turn: 1, mine: true, played: 0 });
    rerender({ view: { turn: 4, mine: false, played: 0 }, over: true });
    expect(result.current.step?.id).toBe("wrap");
    expect(result.current.ready).toBe(true);
  });
});

describe("HintLayer", () => {
  it("shows the hint, and in explain mode explains a part instead of using it", () => {
    const onUse = vi.fn();
    render(
      <HintLayer theme={theme} hint="Play a card." showHints onToggleHints={vi.fn()} explain={(key) => (key === "leader" ? "Your Leader." : null)}>
        <button type="button" data-explain="leader" onClick={onUse}>Leader</button>
      </HintLayer>,
    );
    expect(screen.getByRole("note").textContent).toContain("Play a card.");
    fireEvent.click(screen.getByRole("button", { name: "Explain something on the table" }));
    fireEvent.click(screen.getByRole("button", { name: "Leader" }));
    expect(onUse).not.toHaveBeenCalled();
    expect(screen.getByRole("tooltip").textContent).toContain("Your Leader.");
    fireEvent.click(screen.getByRole("button", { name: "Explain something on the table" }));
    fireEvent.click(screen.getByRole("button", { name: "Leader" }));
    expect(onUse).toHaveBeenCalledTimes(1);
  });
});

describe("tutorial progress", () => {
  beforeEach(() => localStorage.clear());

  it("keeps hints on for the first few games unless the person chooses", () => {
    expect(hintsOn(loadProgress("fab"))).toBe(true);
    saveProgress("fab", { tourDone: true, gamesPlayed: HINT_GAMES, hints: null });
    expect(hintsOn(loadProgress("fab"))).toBe(false);
    saveProgress("fab", { tourDone: true, gamesPlayed: HINT_GAMES, hints: true });
    expect(hintsOn(loadProgress("fab"))).toBe(true);
    expect(loadProgress("onepiece").tourDone).toBe(false);
  });
});
