import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SETUP_FORMATS } from "../../data/formatRegistry";
import { HubPage } from "../HubPage";
import { useMemberStore, type MemberRole } from "../../stores/memberStore";

vi.mock("../../components/members/HubSocial", () => ({ HubSocial: () => null }));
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

  it("counts open and preview games from the tiles it shows", () => {
    const player = renderAs("player");
    expect(screen.getByText("2 open · 1 in preview")).toBeInTheDocument();
    expect(screen.getByText("3 card games")).toBeInTheDocument();
    player.unmount();
    renderAs("owner");
    expect(screen.getByText("2 open · 5 in preview")).toBeInTheDocument();
  });

  it("hides unfinished games from visitors and players, not from the owner and admins", () => {
    const names = () => screen.getAllByRole("article").map((tile) => within(tile).getByRole("heading").textContent);
    const publicGames = ["Magic: The Gathering", "Disney Lorcana", "DIGIMON_"];
    const visitor = render(<MemoryRouter><HubPage /></MemoryRouter>);
    expect(names()).toEqual(publicGames);
    visitor.unmount();
    const player = renderAs("player");
    expect(names()).toEqual(publicGames);
    player.unmount();
    renderAs("admin");
    expect(names()).toHaveLength(7);
  });

  it("links the Star Wars: Unlimited tile to its preview", () => {
    renderAs("owner");
    const tile = screen.getByRole("heading", { name: "Star Wars: Unlimited" }).closest("article");
    expect(within(tile as HTMLElement).getByText("Preview")).toBeTruthy();
    expect(within(tile as HTMLElement).getByRole("link", { name: "Play the preview — Star Wars: Unlimited" }).getAttribute("href")).toBe("/swu");
  });

  it("shows Magic as one tile among the worlds, first, in the same grid", () => {
    renderAs("owner");
    const tiles = screen.getAllByRole("article");
    expect(tiles).toHaveLength(7);
    const magic = tiles[0];
    expect(within(magic).getByRole("heading", { name: "Magic: The Gathering" })).toBeTruthy();
    expect(within(magic).getByRole("link", { name: "Open the table — Magic: The Gathering" }).getAttribute("href")).toBe("/mtg");
    expect(magic.parentElement).toBe(tiles[1].parentElement);
  });

  it("opens the One Piece preview from its tile", () => {
    renderAs("owner");
    const tile = screen.getByRole("heading", { name: "One Piece" }).closest("article");
    expect(within(tile as HTMLElement).getByText("Preview")).toBeTruthy();
    expect(within(tile as HTMLElement).getByRole("link", { name: "Play the preview — One Piece" }).getAttribute("href")).toBe("/onepiece");
  });

  it("opens the Digimon table from its tile", () => {
    renderAs("player");
    const tile = screen.getByRole("heading", { name: "DIGIMON_" }).closest("article");
    expect(within(tile as HTMLElement).getByText("Open now")).toBeTruthy();
    expect(within(tile as HTMLElement).getByRole("link", { name: "Open the table — DIGIMON_" }).getAttribute("href")).toBe("/digimon");
  });

  it("links the Flesh and Blood tile to its preview", () => {
    renderAs("owner");
    const tile = screen.getByRole("heading", { name: "Flesh and Blood" }).closest("article");
    expect(within(tile as HTMLElement).getByText("Preview")).toBeTruthy();
    expect(within(tile as HTMLElement).getByRole("link", { name: "Play the preview — Flesh and Blood" }).getAttribute("href")).toBe("/fab");
  });

  it("links the Gundam tile to its preview", () => {
    renderAs("owner");
    const tile = screen.getByRole("heading", { name: "Gundam Card Game" }).closest("article");
    expect(within(tile as HTMLElement).getByText("Preview")).toBeTruthy();
    expect(within(tile as HTMLElement).getByRole("link", { name: "Play the preview — Gundam Card Game" }).getAttribute("href")).toBe("/gundam");
  });

  it("links the Lorcana tile to its preview", () => {
    renderAs("player");
    const tile = screen.getByRole("heading", { name: "Disney Lorcana" }).closest("article");
    expect(within(tile as HTMLElement).getByText("Preview")).toBeTruthy();
    expect(within(tile as HTMLElement).getByRole("link", { name: "Play the preview — Disney Lorcana" }).getAttribute("href")).toBe("/lorcana");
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

  it("puts the seven worlds in ring order", () => {
    renderAs("owner");
    const names = screen.getAllByRole("article").map((tile) => within(tile).getByRole("heading").textContent);
    expect(names).toEqual(["Magic: The Gathering", "Disney Lorcana", "One Piece", "DIGIMON_", "Flesh and Blood", "Star Wars: Unlimited", "Gundam Card Game"]);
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

  it("walks through five numbered features", () => {
    renderAs("player");
    const labels = ["01 / The table", "02 / The rules", "03 / Decks", "04 / More games", "05 / Play online"];
    for (const label of labels) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Four seats. Your turn." })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Find a game online" }).getAttribute("href")).toBe("/multiplayer");
  });

  it("shows previews as pictures with nothing to click inside", () => {
    renderAs("player");
    const preview = screen.getByRole("figure", { name: "Preview of a Magic match" });
    expect(within(preview).queryAllByRole("button")).toHaveLength(0);
    expect(within(preview).queryAllByRole("link")).toHaveLength(0);
    expect(preview.querySelectorAll("[data-card]").length).toBeGreaterThanOrEqual(5);
  });

  it("answers common questions in an FAQ", () => {
    renderAs("player");
    const faq = screen.getByRole("region", { name: "Questions" });
    const question = within(faq).getByText("Is CommandTable official?");
    expect(question.closest("details")).toBeTruthy();
  });
});
