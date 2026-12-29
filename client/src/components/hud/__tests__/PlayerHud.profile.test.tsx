import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PlayerAvatarIdentity } from "../../../services/playerAvatars.ts";

// The bar itself is not under test here: a stand-in shows the avatar and colour PlayerHud hands it.
vi.mock("../PlayerBar.tsx", () => ({
  PlayerBar: ({ seatColor, avatarIdentity }: { seatColor?: string; avatarIdentity?: PlayerAvatarIdentity | null }) => (
    <div data-testid="bar" data-seat-color={seatColor} data-avatar={JSON.stringify(avatarIdentity ?? null)} />
  ),
}));
vi.mock("../../../hooks/useIsSlimBar.ts", () => ({ useIsSlimBar: () => true }));
vi.mock("../../../services/cloudSync/supabaseClient", () => ({
  isSupabaseConfigured: () => false,
  getSupabaseClient: () => ({
    storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }) }) },
  }),
}));

import { getSeatColor } from "../../../hooks/useSeatColor.ts";
import { useGameStore } from "../../../stores/gameStore.ts";
import { useMemberStore } from "../../../stores/memberStore.ts";
import { useMultiplayerStore } from "../../../stores/multiplayerStore.ts";
import { buildGameState } from "../../../test/factories/gameStateFactory.ts";
import { PlayerHud } from "../PlayerHud.tsx";

const gameAvatar: PlayerAvatarIdentity = { kind: "card", cardName: "Jace, the Mind Sculptor" };

function bar() {
  return screen.getByTestId("bar");
}

beforeEach(() => {
  useMultiplayerStore.setState({ activePlayerId: 0, isSpectator: false, playerAvatars: new Map([[0, gameAvatar]]) });
  useGameStore.setState({ gameState: buildGameState(), gameMode: "ai", waitingFor: null });
  useMemberStore.setState({
    status: "member",
    error: null,
    member: {
      userId: "u1",
      email: "a@x.com",
      displayName: "Nick",
      role: "player",
      profile: { avatar: { kind: "upload", path: "u1/avatar-1.png" }, seatColor: "#f43f5e", region: null },
    },
  });
});

afterEach(() => {
  cleanup();
  useMemberStore.setState({ status: "signed_out", member: null });
});

describe("PlayerHud with a member profile", () => {
  it("shows the member's own avatar and seat colour on their own bar", () => {
    render(<PlayerHud />);
    expect(bar()).toHaveAttribute("data-seat-color", "#f43f5e");
    expect(JSON.parse(bar().getAttribute("data-avatar")!)).toEqual({ kind: "external", url: "https://cdn.test/u1/avatar-1.png" });
  });

  it("keeps the game's avatar and colour for parts of the profile left unset", () => {
    useMemberStore.setState((s) => ({ member: { ...s.member!, profile: { avatar: null, seatColor: null, region: null } } }));
    render(<PlayerHud />);
    expect(bar()).toHaveAttribute("data-seat-color", getSeatColor(0, useGameStore.getState().gameState?.seat_order));
    expect(JSON.parse(bar().getAttribute("data-avatar")!)).toEqual(gameAvatar);
  });

  it("leaves a watched seat as the game shows it", () => {
    useGameStore.setState({ gameMode: "spectate" });
    useMultiplayerStore.setState({ isSpectator: true });
    render(<PlayerHud />);
    expect(bar()).not.toHaveAttribute("data-seat-color", "#f43f5e");
    expect(JSON.parse(bar().getAttribute("data-avatar")!)).toEqual(gameAvatar);
  });
});
