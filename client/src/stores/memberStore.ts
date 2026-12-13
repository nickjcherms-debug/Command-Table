import { create } from "zustand";

import { getSupabaseClient, isSupabaseConfigured } from "../services/cloudSync/supabaseClient";

/**
 * Who may use the site (private, invite-only platform: supabase/platform.sql).
 * The database is the authority: it refuses uninvited sign-ups and scopes every
 * table to active members. This store only decides what to SHOW.
 */
export type MemberRole = "owner" | "admin" | "player";

export interface Member {
  userId: string;
  email: string;
  displayName: string;
  role: MemberRole;
}

export type MemberStatus =
  | "unconfigured" // no Supabase project in this build (dev, self-hosted): no gate
  | "loading"
  | "signed_out"
  | "member"
  | "disabled" // signed in, but not an active member
  | "error";

interface MemberState {
  status: MemberStatus;
  member: Member | null;
  error: string | null;
  refresh: () => Promise<void>;
}

/** Offline play still needs a member: remember the last confirmed one. */
const CACHE_KEY = "commandtable.member";

function cachedMember(): Member | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Member) : null;
  } catch {
    return null;
  }
}

function cache(member: Member | null): void {
  try {
    if (member) localStorage.setItem(CACHE_KEY, JSON.stringify(member));
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    /* storage full or blocked: the next online check decides again */
  }
}

let listening = false;

export const useMemberStore = create<MemberState>()((set) => ({
  status: isSupabaseConfigured() ? "loading" : "unconfigured",
  member: null,
  error: null,
  refresh: async () => {
    if (!isSupabaseConfigured()) return;
    const client = getSupabaseClient();
    if (!listening) {
      listening = true;
      client.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
          void useMemberStore.getState().refresh();
        }
      });
    }
    const { data } = await client.auth.getSession();
    const user = data.session?.user;
    if (!user) {
      cache(null);
      set({ status: "signed_out", member: null, error: null });
      return;
    }
    const { data: row, error } = await client
      .from("members")
      .select("user_id, email, display_name, role, status")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) {
      // Offline or Supabase down: a member confirmed earlier on this device keeps playing.
      const known = cachedMember();
      if (known && known.userId === user.id) {
        set({ status: "member", member: known, error: null });
      } else {
        set({ status: "error", member: null, error: error.message });
      }
      return;
    }
    if (!row || row.status !== "active") {
      cache(null);
      set({ status: "disabled", member: null, error: null });
      return;
    }
    const member: Member = {
      userId: row.user_id,
      email: row.email,
      displayName: row.display_name,
      role: row.role as MemberRole,
    };
    cache(member);
    set({ status: "member", member, error: null });
    void client.rpc("touch_last_seen");
  },
}));

/** Supabase returns here with an error when the sign-up trigger refuses an email. */
export function signInErrorFromUrl(location: Location = window.location): string | null {
  const params = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  return params.get("error_description") ?? hash.get("error_description");
}
