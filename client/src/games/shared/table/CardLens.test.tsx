import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnePieceCard } from "../../onepiece/table/OnePieceCard";
import { CardLens } from "./CardLens";

afterEach(cleanup);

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
  it("keeps a hidden card private even if its metadata is already cached", () => {
    const { container } = render(
      <OnePieceCard
        card={{ id: null, cardId: null, rested: false, attachedDon: 0, power: null, cost: null }}
        info={{ id: "test", type: "event", colors: [], name: "Private name", text: "Private ability", image: "/secret.jpg", playable: true }}
      />,
    );
    expect(container.querySelector("[data-lens-name], [data-lens-text], img")).toBeNull();
    expect(container.innerHTML).not.toContain("Private");
  });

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
