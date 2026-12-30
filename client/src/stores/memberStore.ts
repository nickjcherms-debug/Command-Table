import { create } from "zustand";

import { getSupabaseClient, isSupabaseConfigured } from "../services/cloudSync/supabaseClient";

/**
 * The signed-in visitor's membership (supabase/platform.sql). Sign-up is open;
 * the database scopes every table to active members, and this store only
 * decides what to SHOW.
 */
export type MemberRole = "owner" | "admin" | "player";

/** A member's chosen avatar: card art by name, or an image they uploaded
 *  (a path in the avatars bucket). `null` keeps the game-assigned avatar. */
export type ProfileAvatar =
  | { kind: "card"; cardName: string }
  | { kind: "upload"; path: string };

/** How a member shows on their own player bar (members.avatar_*, seat_color, region). */
export interface MemberProfile {
  avatar: ProfileAvatar | null;
  /** `#rrggbb`, or `null` for the seat's own colour. */
  seatColor: string | null;
  region: string | null;
}

export const EMPTY_PROFILE: MemberProfile = { avatar: null, seatColor: null, region: null };

export interface Member {
  userId: string;
  email: string;
  displayName: string;
  role: MemberRole;
  /** Optional only for members cached before profiles existed. */
  profile?: MemberProfile;
}

interface MemberRow {
  avatar_kind: string | null;
  avatar_card_name: string | null;
  avatar_path: string | null;
  seat_color: string | null;
  region: string | null;
}

/** The profile columns of a members row, as the app reads them. */
export function profileFromRow(row: MemberRow): MemberProfile {
  const avatar: ProfileAvatar | null =
    row.avatar_kind === "card" && row.avatar_card_name
      ? { kind: "card", cardName: row.avatar_card_name }
      : row.avatar_kind === "upload" && row.avatar_path
        ? { kind: "upload", path: row.avatar_path }
        : null;
  return { avatar, seatColor: row.seat_color, region: row.region };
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
  /** Shows a saved profile without another round trip. */
  applyProfile: (displayName: string, profile: MemberProfile) => void;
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

const BASE_COLUMNS = "user_id, email, display_name, role, status";
const PROFILE_COLUMNS = "avatar_kind, avatar_card_name, avatar_path, seat_color, region";
/** Postgres' undefined_column, which PostgREST passes through. */
const UNDEFINED_COLUMN = "42703";

interface BaseMemberRow {
  user_id: string;
  email: string;
  display_name: string;
  role: string;
  status: string;
}

/**
 * The signed-in member's row, with the profile columns when the database has
 * them. A database that has not had the profile migration (platform.sql) yet
 * answers undefined_column for those: membership must not depend on them, so
 * the row is read again without them.
 */
async function selectMemberRow(
  client: ReturnType<typeof getSupabaseClient>,
  userId: string,
): Promise<{ data: (BaseMemberRow & Partial<MemberRow>) | null; error: { message: string } | null }> {
  const full = await client
    .from("members")
    .select(`${BASE_COLUMNS}, ${PROFILE_COLUMNS}`)
    .eq("user_id", userId)
    .maybeSingle<BaseMemberRow & MemberRow>();
  if (full.error?.code !== UNDEFINED_COLUMN) return full;
  return client.from("members").select(BASE_COLUMNS).eq("user_id", userId).maybeSingle<BaseMemberRow>();
}

let listening = false;

export const useMemberStore = create<MemberState>()((set, get) => ({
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
    const { data: row, error } = await selectMemberRow(client, user.id);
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
      profile: "avatar_kind" in row ? profileFromRow(row as MemberRow) : undefined,
    };
    cache(member);
    set({ status: "member", member, error: null });
    void client.rpc("touch_last_seen");
  },
  applyProfile: (displayName, profile) => {
    const current = get().member;
    if (!current) return;
    const member: Member = { ...current, displayName, profile };
    cache(member);
    set({ member });
  },
}));
