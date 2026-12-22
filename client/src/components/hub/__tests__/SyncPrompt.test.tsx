import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const configured = vi.hoisted(() => ({ value: true }));
vi.mock("../../../services/cloudSync/supabaseClient", () => ({ isSupabaseConfigured: () => configured.value }));

import { useCloudSyncStore } from "../../../stores/cloudSyncStore";
import { SyncPrompt } from "../SyncPrompt";

const signIn = vi.fn(async () => {});
const setCloud = (overrides: Record<string, unknown>) =>
  useCloudSyncStore.setState({ identity: null, sessionResolved: true, signIn, ...overrides });

describe("SyncPrompt", () => {
  beforeEach(() => {
    configured.value = true;
    signIn.mockClear();
  });
  afterEach(cleanup);

  it("asks a signed-out player to sign in, and signs in with Google", () => {
    setCloud({});
    render(<SyncPrompt />);
    expect(screen.getByRole("heading", { name: "Cloud Sync" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
    expect(signIn).toHaveBeenCalledWith("google");
  });

  it("stays away once signed in, while the session is still loading, or when sync isn't set up", () => {
    setCloud({ identity: { userId: "u1", label: "Nick" } });
    const { rerender } = render(<SyncPrompt />);
    expect(screen.queryByRole("heading", { name: "Cloud Sync" })).toBeNull();

    setCloud({ sessionResolved: false });
    rerender(<SyncPrompt />);
    expect(screen.queryByRole("heading", { name: "Cloud Sync" })).toBeNull();

    configured.value = false;
    setCloud({});
    rerender(<SyncPrompt />);
    expect(screen.queryByRole("heading", { name: "Cloud Sync" })).toBeNull();
  });
});
