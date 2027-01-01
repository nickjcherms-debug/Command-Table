import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const loadMemberCard = vi.fn();
vi.mock("../../../services/members/profileDetails", () => ({ loadMemberCard: (id: string) => loadMemberCard(id) }));

import { MemberCardDialog } from "../MemberCardDialog";

afterEach(cleanup);
const show = () => render(<MemberCardDialog userId="ana" name="Ana" onClose={() => {}} />);

describe("MemberCardDialog", () => {
  it("shows what the member shares", async () => {
    loadMemberCard.mockResolvedValue({ displayName: "Ana", avatar: null, region: "Bavaria", bio: "Blue mage", favoriteGame: "mtg", favoriteCard: null, joinedAt: "2026-01-05T12:00:00Z" });
    show();
    expect(await screen.findByText("Blue mage")).toBeInTheDocument();
    expect(screen.getByText("Magic: The Gathering")).toBeInTheDocument();
    expect(screen.getByText("Member since January 2026")).toBeInTheDocument();
    expect(screen.queryByText("Favorite card or commander")).toBeNull();
    expect(loadMemberCard).toHaveBeenCalledWith("ana");
  });

  it("tells a private card from a failed load", async () => {
    loadMemberCard.mockResolvedValue(null);
    show();
    expect(await screen.findByText("This member hasn't shared their card with you.")).toBeInTheDocument();
    cleanup();
    loadMemberCard.mockRejectedValue(new Error("offline"));
    show();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
