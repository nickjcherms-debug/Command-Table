import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CommandTableLogo, GameEmblem, type EmblemGame } from "../Emblems";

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

  it("gives each emblem its own filter and gradient ids", () => {
    const { container } = render(<><GameEmblem game="mtg" /><GameEmblem game="mtg" /></>);
    const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("CommandTableLogo", () => {
  it("spells the wordmark", () => {
    const { container } = render(<CommandTableLogo />);
    expect(container.textContent).toBe("COMMANDTABLE");
  });
});
