import { describe, expect, it } from "vitest";

import type { GameState, WaitingFor } from "../../../adapter/types";
import { matchRecordFor } from "../matchHistory";
import { friendStates } from "../social";

describe("friendStates", () => {
  it("labels every other active member from the caller's side", () => {
    const members = [
      { user_id: "me", display_name: "Me", status: "active" },
      { user_id: "a", display_name: "A", status: "active" },
      { user_id: "b", display_name: "B", status: "active" },
      { user_id: "c", display_name: "C", status: "active" },
      { user_id: "d", display_name: "D", status: "active" },
      { user_id: "x", display_name: "X", status: "disabled" },
    ];
    const friendships = [
      { user_a: "a", user_b: "me", requested_by: "a", status: "accepted" as const },
      { user_a: "b", user_b: "me", requested_by: "b", status: "pending" as const },
      { user_a: "c", user_b: "me", requested_by: "me", status: "pending" as const },
    ];
    expect(friendStates("me", members, friendships).map((e) => `${e.userId}:${e.friend}`)).toEqual([
      "a:friend", "b:incoming", "c:outgoing", "d:none",
    ]);
  });
});

describe("matchRecordFor", () => {
  const state = {
    players: [{ id: 0 }, { id: 1 }, { id: 2 }],
    format_config: { format: "Commander" },
  } as unknown as GameState;
  const over = (winner: number | null) => ({ type: "GameOver", data: { winner } }) as WaitingFor;
  const base = { gameId: "g1", mode: "online" as const, state, me: 0, nameOf: (p: number) => `P${p}` };

  it("records the result from the local seat's side", () => {
    expect(matchRecordFor({ ...base, waitingFor: over(0) })).toEqual({
      room: "g1", format: "Commander", opponents: ["P1", "P2"], outcome: "won", startedAt: null,
    });
    expect(matchRecordFor({ ...base, waitingFor: over(2) })?.outcome).toBe("lost");
    expect(matchRecordFor({ ...base, waitingFor: over(null) })?.outcome).toBe("draw");
  });

  it("names AI opponents and skips unfinished or spectated games", () => {
    expect(matchRecordFor({ ...base, mode: "ai", waitingFor: over(1) })?.opponents).toEqual(["AI", "AI"]);
    expect(matchRecordFor({ ...base, waitingFor: { type: "Priority" } as unknown as WaitingFor })).toBeNull();
    expect(matchRecordFor({ ...base, mode: "spectate", waitingFor: over(0) })).toBeNull();
  });
});
