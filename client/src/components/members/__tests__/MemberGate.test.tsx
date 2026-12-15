import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MemberGate } from "../MemberGate";
import { useMemberStore, type MemberStatus } from "../../../stores/memberStore";

function renderWith(status: MemberStatus) {
  useMemberStore.setState({ status, member: null, error: null, refresh: vi.fn(async () => {}) });
  return render(<MemberGate><p>the app</p></MemberGate>);
}

describe("MemberGate", () => {
  it("shows the app to everyone, signed in or not", () => {
    for (const status of ["member", "unconfigured", "loading", "signed_out", "error"] as const) {
      const { unmount } = renderWith(status);
      expect(screen.getByText("the app")).toBeTruthy();
      unmount();
    }
  });

  it("stops only a member whose access was turned off", () => {
    renderWith("disabled");
    expect(screen.queryByText("the app")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("turned off");
    expect(screen.getByText("Sign out")).toBeTruthy();
  });
});
