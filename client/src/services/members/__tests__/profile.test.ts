import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn(async () => ({ error: null as { message: string } | null }));
const upload = vi.fn(async () => ({ error: null }));
const getPublicUrl = vi.fn((path: string) => ({ data: { publicUrl: `https://cdn.test/avatars/${path}` } }));
vi.mock("../../cloudSync/supabaseClient", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseClient: () => ({ rpc, storage: { from: () => ({ upload, getPublicUrl, remove: vi.fn() }) } }),
}));

import { profileFromRow } from "../../../stores/memberStore";
import { avatarFileProblem, AVATAR_MAX_BYTES, profileAvatarIdentity, PROFILES_NOT_SET_UP, saveProfile, uploadAvatar } from "../profile";

beforeEach(() => vi.clearAllMocks());

describe("profileFromRow", () => {
  const row = { avatar_kind: null, avatar_card_name: null, avatar_path: null, seat_color: null, region: null };
  it("reads each avatar kind and ignores an incomplete one", () => {
    expect(profileFromRow({ ...row, avatar_kind: "card", avatar_card_name: "Llanowar Elves" }).avatar).toEqual({ kind: "card", cardName: "Llanowar Elves" });
    expect(profileFromRow({ ...row, avatar_kind: "upload", avatar_path: "u/a.png" }).avatar).toEqual({ kind: "upload", path: "u/a.png" });
    expect(profileFromRow({ ...row, avatar_kind: "card" }).avatar).toBeNull();
    expect(profileFromRow({ ...row, seat_color: "#22d3ee", region: "Ohio" })).toEqual({ avatar: null, seatColor: "#22d3ee", region: "Ohio" });
  });
});

describe("avatar files", () => {
  it("accepts PNG, JPEG and WebP up to the bucket's limit", () => {
    expect(avatarFileProblem({ type: "image/png", size: AVATAR_MAX_BYTES })).toBeNull();
    expect(avatarFileProblem({ type: "image/webp", size: 10 })).toBeNull();
    expect(avatarFileProblem({ type: "image/gif", size: 10 })).toBe("type");
    expect(avatarFileProblem({ type: "image/jpeg", size: AVATAR_MAX_BYTES + 1 })).toBe("size");
  });

  it("uploads into the member's own folder and refuses a bad file before sending", async () => {
    const path = await uploadAvatar("user-1", new File(["x"], "me.jpg", { type: "image/jpeg" }));
    expect(path).toMatch(/^user-1\/avatar-\d+\.jpg$/);
    expect(upload).toHaveBeenCalledWith(path, expect.any(File), { contentType: "image/jpeg", upsert: false });
    await expect(uploadAvatar("user-1", new File(["x"], "a.gif", { type: "image/gif" }))).rejects.toThrow("avatar_type");
    expect(upload).toHaveBeenCalledTimes(1);
  });
});

describe("profileAvatarIdentity", () => {
  it("maps card art to a card avatar and an upload to its public URL", () => {
    expect(profileAvatarIdentity(null)).toBeNull();
    expect(profileAvatarIdentity({ kind: "card", cardName: "Karn Liberated" })).toEqual({ kind: "card", cardName: "Karn Liberated" });
    expect(profileAvatarIdentity({ kind: "upload", path: "u/a.png" })).toEqual({ kind: "external", url: "https://cdn.test/avatars/u/a.png" });
  });
});

describe("saveProfile", () => {
  it("sends the whole profile to set_profile, with only the avatar kind's own field", async () => {
    await saveProfile("Nick", { avatar: { kind: "card", cardName: "Karn Liberated" }, seatColor: "#22d3ee", region: null });
    expect(rpc).toHaveBeenCalledWith("set_profile", {
      p_display_name: "Nick",
      p_avatar_kind: "card",
      p_avatar_card_name: "Karn Liberated",
      p_avatar_path: null,
      p_seat_color: "#22d3ee",
      p_region: null,
    });
  });

  it("says the server is not set up when set_profile does not exist yet", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "PGRST202", message: "Could not find the function" } as { message: string } });
    await expect(saveProfile("Nick", { avatar: null, seatColor: null, region: null })).rejects.toThrow(PROFILES_NOT_SET_UP);
  });

  it("throws the database's error", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "invalid_color" } });
    await expect(saveProfile("Nick", { avatar: null, seatColor: "red", region: null })).rejects.toEqual({ message: "invalid_color" });
  });
});
