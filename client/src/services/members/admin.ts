import { getSupabaseClient } from "../cloudSync/supabaseClient";
import type { MemberRole } from "../../stores/memberStore";

/** Admin reads and actions. Every write is a security-definer function in
 *  supabase/platform.sql that checks the caller's role itself. */

export interface MemberRow {
  user_id: string;
  email: string;
  display_name: string;
  role: MemberRole;
  status: "active" | "disabled";
  last_seen_at: string | null;
}

export interface InviteRow {
  email: string;
  role: MemberRole;
  expires_at: string | null;
}

/** Errors the database raises by name; anything else is shown as-is. */
export const KNOWN_ADMIN_ERRORS = ["forbidden", "invalid_email", "already_member", "forbidden_role"] as const;
export type KnownAdminError = (typeof KNOWN_ADMIN_ERRORS)[number];

export class AdminError extends Error {
  constructor(readonly code: KnownAdminError | null, message: string) {
    super(message);
  }
}

function fail(message: string): never {
  const code = KNOWN_ADMIN_ERRORS.find((known) => message === known) ?? null;
  throw new AdminError(code, message);
}

export async function loadMembersAndInvites(): Promise<{ members: MemberRow[]; invites: InviteRow[] }> {
  const client = getSupabaseClient();
  const [members, invites] = await Promise.all([
    client.from("members").select("user_id, email, display_name, role, status, last_seen_at").order("display_name"),
    client.from("invites").select("email, role, expires_at").is("accepted_at", null).order("created_at"),
  ]);
  if (members.error) fail(members.error.message);
  if (invites.error) fail(invites.error.message);
  return { members: members.data as MemberRow[], invites: invites.data as InviteRow[] };
}

async function rpc(name: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await getSupabaseClient().rpc(name, args);
  if (error) fail(error.message);
}

export const inviteMember = (email: string, role: "player" | "admin") =>
  rpc("admin_invite", { p_email: email, p_role: role });
export const cancelInvite = (email: string) => rpc("admin_cancel_invite", { p_email: email });
export const setMemberStatus = (userId: string, status: "active" | "disabled") =>
  rpc("admin_set_status", { p_user: userId, p_status: status });
export const setMemberRole = (userId: string, role: "player" | "admin") =>
  rpc("admin_set_role", { p_user: userId, p_role: role });
export const revokeMember = (userId: string) => rpc("admin_revoke", { p_user: userId });
