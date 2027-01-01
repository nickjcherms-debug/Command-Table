import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const maybeSingle = vi.fn();
const select = vi.fn((columns: string) => ({ columns, eq: () => ({ maybeSingle }) }));
vi.mock("../../cloudSync/supabaseClient", () => ({ isSupabaseConfigured: () => true, getSupabaseClient: () => ({ rpc, from: () => ({ select }) }) }));

import { loadMemberCard, loadOwnProfile, saveProfileDetails } from "../profileDetails";

beforeEach(() => vi.clearAllMocks());

describe("profile details", () => {
  it("still gives the join date from a database without the new columns", async () => {
    maybeSingle.mockResolvedValueOnce({ data: null, error: { code: "42703" } }).mockResolvedValueOnce({ data: { created_at: "2026-01-02" }, error: null });
    expect(await loadOwnProfile("me")).toEqual({ joinedAt: "2026-01-02", details: null });
    expect(select).toHaveBeenLastCalledWith("created_at");
  });

  it("says when saving isn't set up, and passes other errors on", async () => {
    const details = { bio: null, favoriteGame: null, favoriteCard: null, visibility: "private" } as const;
    rpc.mockResolvedValueOnce({ error: { code: "PGRST202" } });
    await expect(saveProfileDetails(details)).rejects.toThrow("profiles_not_set_up");
    rpc.mockResolvedValueOnce({ error: { code: "23514", message: "check" } });
    await expect(saveProfileDetails(details)).rejects.toMatchObject({ code: "23514" });
  });

  it("reads a card, or null when it isn't shared", async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await loadMemberCard("them")).toBeNull();
    rpc.mockResolvedValueOnce({
      data: [{ display_name: "Ana", avatar_kind: "card", avatar_card_name: "Opt", avatar_path: null, region: null, bio: "Hi", favorite_game: "mtg", favorite_card: null, created_at: "2026-01-02" }],
      error: null,
    });
    expect(await loadMemberCard("them")).toMatchObject({ displayName: "Ana", avatar: { kind: "card", cardName: "Opt" }, bio: "Hi", favoriteGame: "mtg" });
  });
});
