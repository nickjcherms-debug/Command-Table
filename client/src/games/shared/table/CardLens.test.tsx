import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { CardLens } from "./CardLens";

function Hand({ hidden, play }: { hidden: boolean; play: () => void }) {
  const table = useRef<HTMLDivElement>(null);
  return (
    <div ref={table}>
      <button type="button" onClick={play}>
        {hidden ? "Back" : <span data-lens-name="Scout" data-lens-text="Draw one">Face</span>}
      </button>
      <CardLens table={table} />
    </div>
  );
}

describe("match card preview", () => {
  it("reads a face without playing it and clears it on handoff", async () => {
    const play = vi.fn();
    const { rerender } = render(<Hand hidden={false} play={play} />);
    const card = screen.getByText("Face");
    fireEvent(card, Object.assign(new Event("pointerover", { bubbles: true }), { pointerType: "mouse" }));
    await screen.findByText("Draw one");
    expect(play).not.toHaveBeenCalled();
    rerender(<Hand hidden play={play} />);
    await waitFor(() => expect(screen.queryByTestId("card-lens")).toBeNull());
    fireEvent.click(screen.getByText("Back"));
    expect(play).toHaveBeenCalledTimes(1);
  });
  it("supports keyboard inspection and Escape without selecting", async () => {
    const play = vi.fn();
    render(<Hand hidden={false} play={play} />);
    fireEvent.focusIn(screen.getByRole("button"));
    await screen.findByText("Draw one");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("card-lens")).toBeNull();
    expect(play).not.toHaveBeenCalled();
  });
});
