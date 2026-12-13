import { getSupabaseClient } from "../cloudSync/supabaseClient";

/** Friends, the member directory and the caller's own match history
 *  (supabase/platform.sql). Writes go through security-definer functions. */

export type FriendState = "friend" | "incoming" | "outgoing" | "none";

export interface DirectoryEntry {
  userId: string;
  displayName: string;
  friend: FriendState;
}

export interface MatchRecordRow {
  id: string;
  game: string;
  format: string;
  opponents: string[];
  outcome: "won" | "lost" | "draw" | "left";
  ended_at: string;
}

interface FriendshipRow {
  user_a: string;
  user_b: string;
  requested_by: string;
  status: "pending" | "accepted";
}

/** Pure: the caller's relation to each other active member. */
export function friendStates(
  me: string,
  members: { user_id: string; display_name: string; status: string }[],
  friendships: FriendshipRow[],
): DirectoryEntry[] {
  const byOther = new Map<string, FriendState>();
  for (const f of friendships) {
    const other = f.user_a === me ? f.user_b : f.user_a;
    byOther.set(other, f.status === "accepted" ? "friend" : f.requested_by === me ? "outgoing" : "incoming");
  }
  return members
    .filter((m) => m.user_id !== me && m.status === "active")
    .map((m) => ({ userId: m.user_id, displayName: m.display_name, friend: byOther.get(m.user_id) ?? "none" }));
}

export async function loadDirectory(me: string): Promise<DirectoryEntry[]> {
  const client = getSupabaseClient();
  const [members, friendships] = await Promise.all([
    client.from("members").select("user_id, display_name, status").order("display_name"),
    client.from("friendships").select("user_a, user_b, requested_by, status"),
  ]);
  if (members.error) throw members.error;
  if (friendships.error) throw friendships.error;
  return friendStates(me, members.data, friendships.data as FriendshipRow[]);
}

async function rpc(name: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await getSupabaseClient().rpc(name, args);
  if (error) throw error;
}

export const requestFriend = (userId: string) => rpc("friend_request", { p_other: userId });
export const acceptFriend = (userId: string) => rpc("friend_accept", { p_other: userId });
export const removeFriend = (userId: string) => rpc("friend_remove", { p_other: userId });

export async function loadRecentMatches(limit = 5): Promise<MatchRecordRow[]> {
  const { data, error } = await getSupabaseClient()
    .from("match_history")
    .select("id, game, format, opponents, outcome, ended_at")
    .order("ended_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data as MatchRecordRow[];
}
