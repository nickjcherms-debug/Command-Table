import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../services/cloudSync/supabaseClient", () => ({ isSupabaseConfigured: () => true }));

import { useCloudSyncStore } from "../../../stores/cloudSyncStore";
import { useMemberStore, type MemberRole } from "../../../stores/memberStore";
import { PlatformHeader } from "../PlatformHeader";

function renderAs(role: MemberRole, props: Parameters<typeof PlatformHeader>[0] = {}, displayName = "Nick") {
  useMemberStore.setState({ status: "member", member: { userId: "u1", email: "a@b.c", displayName, role } });
  return render(<MemoryRouter><PlatformHeader {...props} /></MemoryRouter>);
}

afterEach(cleanup);

describe("PlatformHeader", () => {
  it("links the platform destinations, with no platform-wide decks link", () => {
    renderAs("player");
    const nav = screen.getByRole("navigation", { name: "Platform" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Games", "/"],
      ["Play online", "/multiplayer"],
    ]);
  });

  it("marks only the current section", () => {
    renderAs("player", { current: "online" });
    const nav = screen.getByRole("navigation", { name: "Platform" });
    expect(within(nav).getByRole("link", { name: "Play online" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: "Games" }).getAttribute("aria-current")).toBeNull();
  });

  it("opens the profile editor from the account menu", () => {
    renderAs("player");
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
    expect(screen.getByRole("heading", { name: "Your profile" })).toBeInTheDocument();
  });

  it("offers Members to owners and admins only", () => {
    renderAs("owner");
    expect(screen.getByRole("link", { name: "Members" }).getAttribute("href")).toBe("/admin");
    cleanup();
    renderAs("admin");
    expect(screen.getByRole("link", { name: "Members" })).toBeTruthy();
    cleanup();
    renderAs("player");
    expect(screen.queryByRole("link", { name: "Members" })).toBeNull();
  });

  it("signs out from the account menu", () => {
    const signOut = vi.fn(async () => {});
    useCloudSyncStore.setState({ signOut });
    renderAs("player");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("truncates a long display name", () => {
    const long = "A".repeat(60);
    renderAs("player", {}, long);
    expect(screen.getByText(long).className).toContain("truncate");
  });

  it("names the account menu with the visible name", () => {
    renderAs("player");
    expect(screen.getByText("Nick").closest("summary")?.getAttribute("aria-label")).toBe("Nick, Account menu");
  });

  it("closes the account menu on Escape and on a click outside it", () => {
    renderAs("player");
    const menu = screen.getByText("Nick").closest("details")!;
    menu.open = true;
    fireEvent.keyDown(document, { key: "Escape" });
    expect(menu.open).toBe(false);
    menu.open = true;
    fireEvent.mouseDown(menu.querySelector("button")!);
    expect(menu.open).toBe(true);
    fireEvent.mouseDown(document.body);
    expect(menu.open).toBe(false);
  });

  it("offers cloud sign-in and sync from the top bar, as the Magic portal does", () => {
    useCloudSyncStore.setState({ identity: null, sessionResolved: true });
    renderAs("player");
    expect(screen.getByRole("button", { name: "Cloud Sync" })).toBeInTheDocument();
  });
});
