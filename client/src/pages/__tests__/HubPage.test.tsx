import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HubPage } from "../HubPage";
import { useMemberStore, type MemberRole } from "../../stores/memberStore";

vi.mock("../../components/members/HubSocial", () => ({ HubSocial: () => null }));
vi.mock("../../hooks/useResumables", () => ({
  useResumables: () => ({ match: null, matchSummary: null, resumeMatch: vi.fn() }),
}));

function renderAs(role: MemberRole) {
  useMemberStore.setState({
    status: "member",
    member: { userId: "u1", email: "a@b.c", displayName: "Nick", role },
  });
  return render(<MemoryRouter><HubPage /></MemoryRouter>);
}

describe("HubPage", () => {
  beforeEach(() => useMemberStore.setState({ member: null }));
  afterEach(cleanup);

  it("greets the member and opens Magic at /mtg", () => {
    renderAs("player");
    expect(screen.getByText(/welcome back, Nick/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the table" }).getAttribute("href")).toBe("/mtg");
  });

  it("shows the six other worlds as tiles without links", () => {
    renderAs("player");
    for (const name of ["Disney Lorcana", "One Piece", "DIGIMON_", "Flesh and Blood", "Star Wars: Unlimited", "Gundam Card Game"]) {
      const tile = screen.getByRole("heading", { name }).closest("article");
      expect(tile).toBeTruthy();
      expect(within(tile as HTMLElement).queryByRole("link")).toBeNull();
    }
  });

  it("shows owner tools only to the owner and admins", () => {
    const player = renderAs("player");
    expect(screen.queryByText("Owner tools")).toBeNull();
    player.unmount();
    renderAs("owner");
    expect(screen.getByText("Owner tools")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Manage members" }).getAttribute("href")).toBe("/admin");
  });
});
