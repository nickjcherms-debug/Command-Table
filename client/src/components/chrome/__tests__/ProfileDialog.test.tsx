import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const saveProfile = vi.fn(async () => {});
const uploadAvatar = vi.fn(async () => "user-1/avatar-1.png");
vi.mock("../../../services/members/profile", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/members/profile")>();
  return {
    ...actual,
    saveProfile: (...args: unknown[]) => saveProfile(...(args as [])),
    uploadAvatar: (...args: unknown[]) => uploadAvatar(...(args as [])),
    removeAvatarUpload: vi.fn(async () => {}),
  };
});
vi.mock("../../../services/cloudSync/supabaseClient", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseClient: () => ({
    storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }) }) },
  }),
}));
vi.mock("../../../services/cardNames", () => ({
  getCardNames: async () => ["Llanowar Elves", "Lightning Bolt", "Llanowar Wastes"],
}));

import { useMemberStore, type Member } from "../../../stores/memberStore";
import { ProfileDialog } from "../ProfileDialog";

const member: Member = { userId: "user-1", email: "a@x.com", displayName: "Nick", role: "player" };

beforeEach(() => {
  vi.clearAllMocks();
  useMemberStore.setState({ status: "member", member, error: null });
});
afterEach(cleanup);

describe("ProfileDialog", () => {
  it("saves a curated card avatar, a seat colour and a region, and shows them at once", async () => {
    const onClose = vi.fn();
    render(<ProfileDialog member={member} onClose={onClose} />);
    fireEvent.click(screen.getByRole("radio", { name: "Card art" }));
    fireEvent.click(screen.getByRole("button", { name: "Karn Liberated" }));
    fireEvent.click(screen.getByRole("radio", { name: "#f43f5e" }));
    fireEvent.change(screen.getByPlaceholderText("City or area"), { target: { value: " Columbus, OH " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const profile = { avatar: { kind: "card", cardName: "Karn Liberated" }, seatColor: "#f43f5e", region: "Columbus, OH" };
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(saveProfile).toHaveBeenCalledWith("Nick", profile);
    expect(useMemberStore.getState().member?.profile).toEqual(profile);
  });

  it("finds any card by name", async () => {
    render(<ProfileDialog member={member} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("radio", { name: "Any card" }));
    fireEvent.change(screen.getByPlaceholderText("Search card names"), { target: { value: "llan" } });
    fireEvent.click(await screen.findByRole("button", { name: "Llanowar Wastes" }));
    expect(screen.getByText("Chosen: Llanowar Wastes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalledWith("Nick", {
      avatar: { kind: "card", cardName: "Llanowar Wastes" }, seatColor: null, region: null,
    }));
  });

  it("uploads a chosen image on save and refuses the wrong kind of file", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:preview", revokeObjectURL: () => {} }));
    const { container } = render(<ProfileDialog member={member} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("radio", { name: "Upload" }));
    const input = container.ownerDocument.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } });
    expect(screen.getByRole("alert")).toHaveTextContent("isn't a PNG, JPEG or WebP");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.change(input, { target: { files: [new File(["x"], "me.png", { type: "image/png" })] } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalledWith("Nick", {
      avatar: { kind: "upload", path: "user-1/avatar-1.png" }, seatColor: null, region: null,
    }));
    expect(uploadAvatar).toHaveBeenCalledWith("user-1", expect.any(File));
  });

  it("keeps the dialog open and says why when saving fails", async () => {
    saveProfile.mockRejectedValueOnce(new Error("invalid_name"));
    const onClose = vi.fn();
    render(<ProfileDialog member={member} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save your profile: invalid_name");
    expect(onClose).not.toHaveBeenCalled();
  });
});
