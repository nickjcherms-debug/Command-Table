import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadOwnProfile = vi.fn();
const saveProfileDetails = vi.fn();
const loadRecentMatches = vi.fn();
vi.mock("../../services/members/profileDetails", async (original) => ({
  ...(await original<typeof import("../../services/members/profileDetails")>()),
  loadOwnProfile: (...args: unknown[]) => loadOwnProfile(...args),
  saveProfileDetails: (...args: unknown[]) => saveProfileDetails(...args),
}));
vi.mock("../../services/members/social", () => ({ loadRecentMatches: (...args: unknown[]) => loadRecentMatches(...args) }));
vi.mock("../../components/chrome/GameShell", () => ({ GameShell: ({ children }: { children: React.ReactNode }) => children }));

import { useMemberStore } from "../../stores/memberStore";
import { ProfilePage } from "../ProfilePage";

const show = () => render(<MemoryRouter><ProfilePage /></MemoryRouter>);
const match = (id: string, outcome: string, opponents: string[]) => ({ id, game: "mtg", format: "Commander", opponents, outcome, ended_at: "2026-12-01" });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useMemberStore.setState({ status: "member", member: { userId: "u", email: "private@x.com", displayName: "Nick", role: "player" } });
  loadOwnProfile.mockResolvedValue({ joinedAt: "2026-03-05T12:00:00Z", details: { bio: null, favoriteGame: null, favoriteCard: null, visibility: "private" } });
  loadRecentMatches.mockResolvedValue([match("1", "won", ["Ana"]), match("2", "lost", ["AI"])]);
});
afterEach(cleanup);

describe("ProfilePage", () => {
  it("shows the record, the join month and never the email", async () => {
    show();
    const record = screen.getByRole("region", { name: "Your record, last 90 days" });
    expect(await within(record).findByText("50%")).toBeInTheDocument();
    expect(await screen.findByText(/Member since March 2026/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("private@x.com");
  });

  it("starts private and saves what the member chose", async () => {
    saveProfileDetails.mockResolvedValue(undefined);
    show();
    const visibility = await screen.findByLabelText(/Who can open your card/);
    expect(visibility).toHaveValue("private");
    fireEvent.change(screen.getByLabelText("A few words about you"), { target: { value: "Blue mage" } });
    fireEvent.change(visibility, { target: { value: "friends" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfileDetails).toHaveBeenCalledWith({ bio: "Blue mage", favoriteGame: null, favoriteCard: null, visibility: "friends" }));
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
  });

  it("keeps the statistics when the database has no profile details yet", async () => {
    loadOwnProfile.mockResolvedValue({ joinedAt: "2026-03-05T12:00:00Z", details: null });
    show();
    expect(await screen.findByText(/isn't set up on the server yet/)).toBeInTheDocument();
    expect(screen.getByText("First win")).toBeInTheDocument();
  });

  it("doesn't wait forever when the account has no member row, and keeps the record", async () => {
    loadOwnProfile.mockResolvedValue(null);
    show();
    const about = screen.getByRole("region", { name: "About you" });
    expect(await within(about).findByRole("alert")).toBeInTheDocument();
    expect(await screen.findByText("50%")).toBeInTheDocument();
  });

  it("asks a signed-out visitor to sign in", () => {
    useMemberStore.setState({ status: "signed_out", member: null });
    show();
    expect(screen.getByText("Sign in to see your profile.")).toBeInTheDocument();
    expect(loadRecentMatches).not.toHaveBeenCalled();
  });
});
