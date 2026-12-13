import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MemberGate } from "../MemberGate";
import { signInErrorFromUrl, useMemberStore, type MemberStatus } from "../../../stores/memberStore";

function renderWith(status: MemberStatus) {
  useMemberStore.setState({ status, member: null, error: null, refresh: vi.fn(async () => {}) });
  return render(<MemberGate><p>the app</p></MemberGate>);
}

describe("MemberGate", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("shows the app to members and to builds without Supabase", () => {
    for (const status of ["member", "unconfigured"] as const) {
      const { unmount } = renderWith(status);
      expect(screen.getByText("the app")).toBeTruthy();
      unmount();
    }
  });

  it("keeps everyone else on the sign-in wall", () => {
    for (const status of ["loading", "signed_out", "disabled", "error"] as const) {
      const { unmount } = renderWith(status);
      expect(screen.queryByText("the app")).toBeNull();
      expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
      unmount();
    }
  });

  it("explains a refused sign-up only when Supabase reports one", () => {
    const first = renderWith("signed_out");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Sign in with Google")).toBeTruthy();
    first.unmount();
    window.history.replaceState(null, "", "/?error=server_error&error_description=Database+error+saving+new+user");
    renderWith("signed_out");
    expect(screen.getByRole("alert").textContent).toContain("invite list");
  });
});

describe("signInErrorFromUrl", () => {
  it("reads the error from the query or the fragment", () => {
    expect(signInErrorFromUrl({ search: "?error_description=x", hash: "" } as Location)).toBe("x");
    expect(signInErrorFromUrl({ search: "", hash: "#error_description=y" } as Location)).toBe("y");
    expect(signInErrorFromUrl({ search: "", hash: "" } as Location)).toBeNull();
  });
});
