// Private platform: only signed-in, ACTIVE members reach the lobby WebSocket
// and the (paid) TURN relay. Membership lives in Supabase (supabase/platform.sql);
// this asks Supabase with the caller's own token, so the Worker holds no secret.

export interface MemberGateEnv {
  /** e.g. https://<ref>.supabase.co */
  SUPABASE_URL?: string;
  /** Public by design (RLS is the access control), like the client's key. */
  SUPABASE_PUBLISHABLE_KEY?: string;
}

/** The subprotocol the official lobby answers with. Browsers cannot set an
 *  Authorization header on a WebSocket, so the token travels as a second
 *  requested subprotocol, `auth.<token>`, never in the URL. */
export const LOBBY_SUBPROTOCOL = "commandtable.v1";
const TOKEN_PROTOCOL_PREFIX = "auth.";

export function sessionToken(request: Request): string | null {
  const auth = request.headers.get("Authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice("Bearer ".length).trim() || null;
  for (const raw of (request.headers.get("Sec-WebSocket-Protocol") ?? "").split(",")) {
    const protocol = raw.trim();
    if (protocol.startsWith(TOKEN_PROTOCOL_PREFIX)) {
      return protocol.slice(TOKEN_PROTOCOL_PREFIX.length) || null;
    }
  }
  return null;
}

export type MemberVerdict = "member" | "unauthenticated" | "not_member" | "unavailable";

/** One Supabase call answers both questions: a bad or expired token is a 401,
 *  and `is_active_member()` is false for disabled or non-members. */
export async function checkMember(
  token: string | null,
  env: MemberGateEnv,
  fetcher: typeof fetch = fetch,
): Promise<MemberVerdict> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return "unavailable";
  if (!token) return "unauthenticated";
  let response: Response;
  try {
    response = await fetcher(`${env.SUPABASE_URL}/rest/v1/rpc/is_active_member`, {
      method: "POST",
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
  } catch {
    return "unavailable";
  }
  if (response.status === 401 || response.status === 403) return "unauthenticated";
  if (!response.ok) return "unavailable";
  return (await response.json().catch(() => null)) === true ? "member" : "not_member";
}

/** The refusal for anything but "member". Fails closed: if Supabase cannot
 *  answer, nobody gets in (invite-only must hold even when degraded). */
export function memberRefusal(
  verdict: MemberVerdict,
  headers: Record<string, string> = {},
): Response | null {
  if (verdict === "member") return null;
  const status = verdict === "unavailable" ? 503 : verdict === "not_member" ? 403 : 401;
  console.warn({ event: "member_gate_refused", verdict });
  return Response.json({ error: verdict }, { status, headers });
}
