import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useMemberStore } from "../../../../stores/memberStore";
import { MatchLog } from "../MatchLog";
import { SeatAvatar } from "../SeatAvatar";
import { TurnTrack } from "../TurnTrack";

vi.mock("../../../../hooks/useOwnProfile", () => ({
  useOwnProfile: () => ({ avatarIdentity: { kind: "external", url: "https://avatars.test/a.png" }, seatColor: null }),
}));

afterEach(() => {
  cleanup();
  useMemberStore.setState(useMemberStore.getInitialState());
});

const track = (current: string, detail?: string) =>
  render(<TurnTrack phases={["draw", "main", "end"]} current={current} label={(phase) => phase.toUpperCase()} detail={detail} />);

describe("TurnTrack", () => {
  it("lists every phase and marks only the current one", () => {
    track("main", "block");
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["DRAW", "MAIN · block", "END"]);
    expect(screen.getAllByRole("listitem").map((item) => item.getAttribute("aria-current"))).toEqual([null, "step", null]);
  });

  it("shows a phase outside the turn on its own, and nothing for no phase", () => {
    track("setup");
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["SETUP"]);
    cleanup();
    track("");
    expect(screen.queryByRole("list")).toBeNull();
  });
});

describe("MatchLog", () => {
  const names = { player_one: "Ana", player_two: "$& Bo" };
  const open = (lines: Parameters<typeof MatchLog>[0]["lines"]) => {
    render(<MatchLog lines={lines} names={names} seat="player_one" />);
    fireEvent.click(screen.getByRole("button", { name: "Game log" }));
    return within(screen.getByRole("log"));
  };

  it("names the players and puts one heading on each turn", () => {
    const log = open([
      { id: 0, turn: 0, seat: "player_one", text: "{player_one} kept." },
      { id: 1, turn: 1, seat: "player_one", text: "{player_one} drew." },
      { id: 2, turn: 1, seat: "player_two", text: "{player_two} blocked {player_one}." },
      { id: 3, turn: 2, text: "Shield broken." },
    ]);
    expect(log.getByText("Ana drew.")).toBeTruthy();
    expect(log.getByText("$& Bo blocked Ana.")).toBeTruthy();
    expect(log.getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["Turn 1", "Turn 2"]);
  });

  it("leaves the headings out for a log without turns, and says when it is empty", () => {
    expect(open([{ id: 1, text: "A card was played." }]).queryByRole("heading")).toBeNull();
    cleanup();
    expect(open([]).getByText("Nothing has happened yet.")).toBeTruthy();
  });
});

describe("SeatAvatar", () => {
  it("shows the member's avatar on their own seat only", () => {
    useMemberStore.setState({ member: { userId: "u", email: "", displayName: "Ana", role: "player" } });
    const { container } = render(<><SeatAvatar name="Ana" mine /><SeatAvatar name="Ana" mine={false} /><SeatAvatar name="player 1" mine /></>);
    expect([...container.querySelectorAll("img")].map((image) => image.src)).toEqual(["https://avatars.test/a.png"]);
    expect(container.textContent).toBe("AP");
  });
});
