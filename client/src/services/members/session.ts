import { OFFICIAL_MULTIPLAYER_SERVER_URL } from "../../config/multiplayerServer";
import { getSupabaseClient, isSupabaseConfigured } from "../cloudSync/supabaseClient";

/**
 * The private platform's member session as the network layer needs it: the
 * Supabase access token, kept in step with sign-in, refresh and sign-out, so
 * a socket can be opened synchronously with it. The lobby Worker checks it
 * (lobby-worker/src/member-gate.ts).
 */

/** The subprotocol the official lobby answers with. */
export const LOBBY_SUBPROTOCOL = "commandtable.v1";

let accessToken: string | null = null;
let tracking = false;

export function trackMemberSession(): void {
  if (tracking || !isSupabaseConfigured()) return;
  tracking = true;
  const auth = getSupabaseClient().auth;
  void auth.getSession().then(({ data }) => {
    accessToken = data.session?.access_token ?? null;
  });
  auth.onAuthStateChange((_event, session) => {
    accessToken = session?.access_token ?? null;
  });
}

export function memberAccessToken(): string | null {
  return accessToken;
}

/** Test seam: the token normally comes from Supabase auth events. */
export function setMemberAccessTokenForTest(token: string | null): void {
  accessToken = token;
}

function sameHost(a: string, b: string): boolean {
  try {
    return new URL(a).host === new URL(b).host;
  } catch {
    return false;
  }
}

/**
 * WebSocket subprotocols for `url`. Browsers cannot set an Authorization
 * header on a WebSocket, so the token rides as a second subprotocol, and only
 * to the official lobby: a self-hosted server never sees it, and would drop a
 * socket whose subprotocol it does not answer.
 */
export function lobbyProtocols(url: string): string[] | undefined {
  if (!accessToken || !sameHost(url, OFFICIAL_MULTIPLAYER_SERVER_URL)) return undefined;
  return [LOBBY_SUBPROTOCOL, `auth.${accessToken}`];
}

/** Subprotocols for one of the lobby Worker's own member-only sockets (quick match). */
export function memberSocketProtocols(subprotocol: string): string[] {
  return accessToken ? [subprotocol, `auth.${accessToken}`] : [subprotocol];
}

/** Authorization header for the lobby Worker's member-only HTTP endpoints. */
export function memberAuthHeaders(): Record<string, string> {
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}
