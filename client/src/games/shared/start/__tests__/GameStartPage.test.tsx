import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GameStartPage } from "../GameStartPage";

describe("GameStartPage", () => {
  afterEach(cleanup);

  it("offers the four ways to play and reports the one picked", () => {
    const onChoose = vi.fn();
    render(<GameStartPage game="digimon" name="Digimon" accent="#39ff88" panel="#06110c" onChoose={onChoose} />);
    for (const name of [/Play vs AI/, /Play online/, /Pass and play/, /Decks/]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    expect(screen.getByRole("link", { name: /Get the cards from Bandai/ }).getAttribute("href")).toBe("https://world.digimoncard.com/products/");
    fireEvent.click(screen.getByRole("button", { name: /Pass and play/ }));
    expect(onChoose).toHaveBeenCalledWith("local");
  });

  it("disables the ways a game doesn't offer yet", () => {
    const onChoose = vi.fn();
    render(<GameStartPage game="onepiece" name="One Piece" accent="#fcd34d" panel="#0f172a" available={["ai", "decks"]} onChoose={onChoose} />);
    const online = screen.getByRole("button", { name: /Play online/ }) as HTMLButtonElement;
    expect(online.disabled).toBe(true);
    expect(online.textContent).toContain("Coming soon");
    fireEvent.click(screen.getByRole("button", { name: /Decks/ }));
    expect(onChoose).toHaveBeenCalledWith("decks");
  });
});
