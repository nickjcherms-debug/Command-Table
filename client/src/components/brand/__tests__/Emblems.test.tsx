import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CommandTableLogo, CommandTableMark, GameEmblem, type EmblemGame } from "../Emblems";

const GAMES: EmblemGame[] = ["mtg", "lorcana", "onepiece", "digimon", "fab", "swu", "gundam"];

describe("GameEmblem", () => {
  it("draws every game", () => {
    const { container } = render(<>{GAMES.map((game) => <GameEmblem key={game} game={game} />)}</>);
    expect(container.querySelectorAll("svg")).toHaveLength(GAMES.length);
  });

  it("is an image with a name when titled, and hidden otherwise", () => {
    const { container } = render(
      <>
        <GameEmblem game="swu" title="Star Wars: Unlimited" />
        <GameEmblem game="fab" />
      </>,
    );
    expect(screen.getByRole("img", { name: "Star Wars: Unlimited" })).toBeTruthy();
    expect(container.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(1);
  });

  it("shows each game's own artwork inside the gold ring, clipped to the circle", () => {
    for (const game of GAMES) {
      const { container, unmount } = render(<GameEmblem game={game} />);
      const art = container.querySelector("image");
      expect(art?.getAttribute("href"), game).toMatch(new RegExp(`${game}\\.webp`));
      expect(art?.closest("[clip-path]")).toBeTruthy();
      unmount();
    }
  });

  it("gives each emblem its own filter and gradient ids", () => {
    const { container } = render(<><GameEmblem game="mtg" /><GameEmblem game="mtg" /></>);
    const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("CommandTableMark", () => {
  it("is the portal inside the gold ring", () => {
    const { container } = render(<CommandTableMark />);
    expect(container.querySelector("image")?.getAttribute("href")).toMatch(/portal\.webp/);
  });
});

describe("CommandTableLogo", () => {
  it("sets the wordmark on one line beside the mark", () => {
    const { container } = render(<CommandTableLogo />);
    expect(container.textContent).toBe("CommandTable");
    expect(container.querySelector(".font-book")?.textContent).toBe("CommandTable");
  });
});
