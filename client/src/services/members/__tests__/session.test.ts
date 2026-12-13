import { afterEach, describe, expect, it } from "vitest";

import { OFFICIAL_MULTIPLAYER_SERVER_URL } from "../../../config/multiplayerServer";
import {
  LOBBY_SUBPROTOCOL,
  lobbyProtocols,
  memberAuthHeaders,
  setMemberAccessTokenForTest,
} from "../session";

describe("member session", () => {
  afterEach(() => setMemberAccessTokenForTest(null));

  it("sends the token only to the official lobby, as a subprotocol", () => {
    setMemberAccessTokenForTest("aaa.bbb.ccc");
    expect(lobbyProtocols(OFFICIAL_MULTIPLAYER_SERVER_URL)).toEqual([
      LOBBY_SUBPROTOCOL,
      "auth.aaa.bbb.ccc",
    ]);
    expect(lobbyProtocols("wss://someone-else.example/ws")).toBeUndefined();
    expect(lobbyProtocols("not a url")).toBeUndefined();
  });

  it("adds nothing when signed out", () => {
    expect(lobbyProtocols(OFFICIAL_MULTIPLAYER_SERVER_URL)).toBeUndefined();
    expect(memberAuthHeaders()).toEqual({});
    setMemberAccessTokenForTest("tok");
    expect(memberAuthHeaders()).toEqual({ Authorization: "Bearer tok" });
  });
});
