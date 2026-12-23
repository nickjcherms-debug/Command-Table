import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CardFace } from "../../digimon/table/CardFace";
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

it("zooms visible Digimon art and all effect sections, then clears on concealment", async () => {
  const info = {
    cardId: "TEST-01", name: "Scout", imageUrls: ["/scout.jpg"], kinds: [], colors: ["Blue"],
    level: 3, playCost: 2, dp: 2000, evoCosts: [], forms: [], attributes: [], types: [], rarity: "",
    effectText: "Draw once", inheritedEffectText: "Gain memory", securityEffectText: "Play this card",
  };
  function Board({ hidden }: { hidden: boolean }) {
    const table = useRef<HTMLDivElement>(null);
    return (
      <div data-scene="digimon" ref={table}>
        <CardFace info={info} faceDown={hidden} suspended />
        <CardLens table={table} />
      </div>
    );
  }
  const { rerender, container } = render(<Board hidden={false} />);
  const art = screen.getByRole("img");
  fireEvent(art, Object.assign(new Event("pointerover", { bubbles: true }), { pointerType: "mouse" }));
  const preview = await screen.findByTestId("card-lens");
  expect(preview.querySelector("img")?.src).toContain("/scout.jpg");
  for (const text of [info.name, info.effectText, info.inheritedEffectText, info.securityEffectText]) {
    expect(preview.textContent).toContain(text);
  }
  rerender(<Board hidden />);
  await waitFor(() => expect(screen.queryByTestId("card-lens")).toBeNull());
  expect(container.innerHTML).not.toContain(info.effectText);
  expect(container.querySelector("img")).toBeNull();
});
