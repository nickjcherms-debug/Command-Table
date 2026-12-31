import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SETUP_FORMATS } from "../../data/formatRegistry";
import { WORLDS } from "../../components/hub/hubWorlds";
import { HubPage } from "../HubPage";
import { useMemberStore, type MemberRole } from "../../stores/memberStore";

vi.mock("../../components/members/HubSocial", () => ({ HubSocial: () => <div data-testid="hub-social" /> }));
// Card art loads from Scryfall at runtime; the hub previews only need a frame here.
vi.mock("../../components/card/CardImage", () => ({ CardImage: ({ cardName }: { cardName: string }) => <span data-card={cardName} /> }));
const resumables = vi.hoisted(() => ({ current: { match: null as unknown, matchSummary: null as unknown, resumeMatch: () => {} } }));
vi.mock("../../hooks/useResumables", () => ({ useResumables: () => resumables.current }));

function renderAs(role: MemberRole) {
  useMemberStore.setState({
    status: "member",
    member: { userId: "u1", email: "a@b.c", displayName: "Nick", role },
  });
  return render(<MemoryRouter><HubPage /></MemoryRouter>);
}

const tiles = () => within(screen.getByRole("list", { name: "Choose a world" })).getAllByRole("listitem");

describe("HubPage", () => {
  beforeEach(() => {
    useMemberStore.setState({ member: null });
    resumables.current = { match: null, matchSummary: null, resumeMatch: () => {} };
  });
  afterEach(cleanup);

  it("greets the member and opens Magic at /mtg", () => {
    renderAs("player");
    expect(screen.getByText(/welcome back, Nick/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the table — Magic: The Gathering" }).getAttribute("href")).toBe("/mtg");
  });

  for (const role of ["visitor", "player", "admin", "owner"] as const) {
    it(`offers all seven game links to a ${role} with accurate availability counts`, () => {
      if (role === "visitor") {
        useMemberStore.setState({ status: "signed_out", member: null });
        render(<MemoryRouter><HubPage /></MemoryRouter>);
      } else {
        renderAs(role);
      }

      expect(screen.getByText("7 card games")).toBeInTheDocument();
      expect(screen.getByText("2 open · 5 in preview")).toBeInTheDocument();
      const links = tiles().map((tile) => within(tile).getByRole("link", { name: /^(Open the table|Play the preview)/ }).getAttribute("href"));
      expect(links).toEqual(["/mtg", "/digimon", "/lorcana", "/onepiece", "/fab", "/swu", "/gundam"]);
      if (role === "visitor" || role === "player") {
        expect(screen.queryByRole("link", { name: "Manage members" })).toBeNull();
      }
    });
  }

  const games = [
    ["Magic: The Gathering", "Open now", "Open the table", "/mtg"],
    ["DIGIMON_", "Open now", "Open the table", "/digimon"],
    ["Disney Lorcana", "Preview", "Play the preview", "/lorcana"],
    ["One Piece", "Preview", "Play the preview", "/onepiece"],
    ["Flesh and Blood", "Preview", "Play the preview", "/fab"],
    ["Star Wars: Unlimited", "Preview", "Play the preview", "/swu"],
    ["Gundam Card Game", "Preview", "Play the preview", "/gundam"],
  ] as const;
  for (const [name, status, action, href] of games) {
    it(`shows ${name} with its status and its way in, nothing to pick first`, () => {
      renderAs("player");
      const tile = tiles().find((item) => within(item).queryByRole("heading", { name }))!;
      expect(within(tile).getByText(status)).toBeTruthy();
      expect(within(tile).getByRole("link", { name: `${action} — ${name}` }).getAttribute("href")).toBe(href);
    });
  }

  it("shows a card from every game up top, and each game's own cards in its tile", () => {
    renderAs("player");
    const spread = screen.getByRole("figure", { name: "One card from each game" });
    expect(spread.querySelectorAll("img")).toHaveLength(7);
    for (const world of WORLDS) {
      const tile = tiles().find((item) => within(item).queryByRole("heading", { name: world.name }))!;
      const shown = [...tile.querySelectorAll("img")].map((img) => img.getAttribute("src"));
      expect(shown.sort()).toEqual([...world.cards].sort());
      const buy = within(tile).getByRole("link", { name: `Get the cards from ${world.shop.maker} — ${world.name} (opens in a new tab)` });
      expect(buy.getAttribute("href")).toBe(world.shop.url);
    }
  });

  it("shows friends and match history to members only", () => {
    const visitor = render(<MemoryRouter><HubPage /></MemoryRouter>);
    expect(screen.queryByTestId("hub-social")).toBeNull();
    visitor.unmount();
    renderAs("player");
    expect(screen.getByTestId("hub-social")).toBeInTheDocument();
  });

  it("shows owner tools only to the owner and admins", () => {
    const player = renderAs("player");
    expect(screen.queryByText("Owner tools")).toBeNull();
    player.unmount();
    renderAs("owner");
    expect(screen.getByText("Owner tools")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Manage members" }).getAttribute("href")).toBe("/admin");
  });

  it("offers to continue a match in progress, and nothing when there is none", () => {
    renderAs("player");
    expect(screen.queryByRole("region", { name: "Continue playing" })).toBeNull();
    cleanup();
    resumables.current = { match: { gameId: "g1" }, matchSummary: { turn: 7, isYourTurn: true, yourLife: 31, opponentCount: 1 }, resumeMatch: () => {} };
    renderAs("player");
    const banner = screen.getByRole("region", { name: "Continue playing" });
    expect(within(banner).getByText(/turn 7/)).toBeTruthy();
    expect(within(banner).getByRole("button", { name: "Return to the table" })).toBeTruthy();
  });

  it("lists no decks on the hub: each game's decks live inside that game", () => {
    renderAs("player");
    expect(screen.queryByRole("heading", { name: "Your decks" })).toBeNull();
    expect(screen.queryByRole("link", { name: "All decks" })).toBeNull();
  });

  it("lists open games first, then previews, in their usual order", () => {
    renderAs("owner");
    const names = tiles().map((tile) => within(tile).getByRole("heading").textContent);
    expect(names).toEqual(["Magic: The Gathering", "DIGIMON_", "Disney Lorcana", "One Piece", "Flesh and Blood", "Star Wars: Unlimited", "Gundam Card Game"]);
  });

  it("sits under the platform header, on Games", () => {
    renderAs("player");
    const nav = screen.getByRole("navigation", { name: "Platform" });
    expect(within(nav).getByRole("link", { name: "Games" }).getAttribute("aria-current")).toBe("page");
  });
  it("leads with a book-serif headline and one gold italic accent", () => {
    renderAs("player");
    const h1 = screen.getByRole("heading", { level: 1, name: "Your table, any night." });
    expect(h1.className).toContain("ty-hero");
    expect(h1.querySelector("em.accent-word")?.textContent).toBe("any night.");
  });

  it("counts formats from the format list, not a fixed number", () => {
    renderAs("player");
    expect(screen.getByText(`${SETUP_FORMATS.length} formats`)).toBeTruthy();
  });

  it("walks through four numbered features and says which are Magic", () => {
    renderAs("player");
    const labels = ["01 / Magic: The Gathering · The table", "02 / Magic: The Gathering · The rules", "03 / Magic: The Gathering · Decks", "04 / Play online"];
    for (const label of labels) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Four seats. Your turn." })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Find a game online" }).getAttribute("href")).toBe("/multiplayer");
  });

  it("shows previews as pictures with nothing to click inside", () => {
    renderAs("player");
    const preview = screen.getByRole("figure", { name: "One card from each game" });
    expect(within(preview).queryAllByRole("button")).toHaveLength(0);
    expect(within(preview).queryAllByRole("link")).toHaveLength(0);
  });

  it("answers common questions in an FAQ", () => {
    renderAs("player");
    const faq = screen.getByRole("region", { name: "Questions" });
    const question = within(faq).getByText("Is CommandTable official?");
    expect(question.closest("details")).toBeTruthy();
  });
});
