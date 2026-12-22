import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useCloudSyncStore } from "../../../stores/cloudSyncStore";
import { ServerOfflinePrompt } from "../ServerOfflinePrompt";

const props = { onUseDirect: vi.fn(), onKeepWaiting: vi.fn(), serverAddress: "wss://lobby.test/ws" };

describe("ServerOfflinePrompt", () => {
  afterEach(cleanup);

  it("asks a signed-out visitor to sign in instead of blaming the server", () => {
    const signIn = vi.fn().mockResolvedValue(undefined);
    useCloudSyncStore.setState({ signIn });
    render(<ServerOfflinePrompt {...props} reason="signedOut" />);

    expect(screen.getByRole("heading", { name: "Sign in to play online" })).toBeInTheDocument();
    expect(screen.queryByText(props.serverAddress)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Google/ }));
    expect(signIn).toHaveBeenCalledWith("google");
  });

  it("reports a real outage with the address and no sign-in button", () => {
    render(<ServerOfflinePrompt {...props} reason="unreachable" />);

    expect(screen.getByRole("heading", { name: "Matchmaking unreachable" })).toBeInTheDocument();
    expect(screen.getByText(props.serverAddress)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Google/ })).toBeNull();
  });
});
