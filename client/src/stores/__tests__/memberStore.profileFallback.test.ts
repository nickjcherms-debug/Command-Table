import { beforeEach, describe, expect, it, vi } from "vitest";

const selects: string[] = [];
let profileColumnsExist = true;
const baseRow = { user_id: "u1", email: "a@x.com", display_name: "Nick", role: "player", status: "active" };

vi.mock("../../services/cloudSync/supabaseClient", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseClient: () => ({
    auth: {
      onAuthStateChange: () => {},
      getSession: async () => ({ data: { session: { user: { id: "u1" } } } }),
    },
    rpc: async () => ({ error: null }),
    from: () => ({
      select: (columns: string) => {
        selects.push(columns);
        const wantsProfile = columns.includes("avatar_kind");
        return {
          eq: () => ({
            maybeSingle: async () =>
              wantsProfile && !profileColumnsExist
                ? { data: null, error: { code: "42703", message: "column members.avatar_kind does not exist" } }
                : {
                    data: wantsProfile
                      ? { ...baseRow, avatar_kind: "card", avatar_card_name: "Karn Liberated", avatar_path: null, seat_color: null, region: null }
                      : baseRow,
                    error: null,
                  },
          }),
        };
      },
    }),
  }),
}));

import { useMemberStore } from "../memberStore";

beforeEach(() => {
  selects.length = 0;
  localStorage.clear();
  useMemberStore.setState({ status: "loading", member: null, error: null });
});

describe("memberStore profile columns", () => {
  it("reads the profile with the membership", async () => {
    profileColumnsExist = true;
    await useMemberStore.getState().refresh();
    expect(useMemberStore.getState().status).toBe("member");
    expect(useMemberStore.getState().member?.profile?.avatar).toEqual({ kind: "card", cardName: "Karn Liberated" });
  });

  it("still signs the member in when the database has no profile columns yet", async () => {
    profileColumnsExist = false;
    await useMemberStore.getState().refresh();
    expect(selects).toHaveLength(2);
    expect(selects[1]).not.toContain("avatar_kind");
    expect(useMemberStore.getState().status).toBe("member");
    expect(useMemberStore.getState().member).toMatchObject({ userId: "u1", displayName: "Nick", profile: undefined });
  });
});
