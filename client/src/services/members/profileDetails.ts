import type { World } from "../../components/hub/hubWorlds";
import { profileFromRow, type ProfileAvatar } from "../../stores/memberStore";
import { getSupabaseClient } from "../cloudSync/supabaseClient";
import { PROFILES_NOT_SET_UP } from "./profile";

/**
 * A member's "about me" and the card other members may open
 * (supabase/platform.sql: members.bio, favorite_*, profile_visibility,
 * set_profile_details and member_card).
 */

export const VISIBILITIES = ["private", "friends", "members"] as const;
export type ProfileVisibility = (typeof VISIBILITIES)[number];

export interface ProfileDetails {
  bio: string | null;
  favoriteGame: World["key"] | null;
  favoriteCard: string | null;
  visibility: ProfileVisibility;
}

interface DetailsRow {
  bio: string | null;
  favorite_game: World["key"] | null;
  favorite_card: string | null;
  profile_visibility: ProfileVisibility;
  created_at: string;
}

const UNDEFINED_COLUMN = "42703";
const isMissingFunction = (code: string) => code === "PGRST202" || code === "42883";

export interface OwnProfile {
  joinedAt: string;
  /** Null when the database has not had the "about me" migration yet. */
  details: ProfileDetails | null;
}

/** The signed-in member's join date and "about me". */
export async function loadOwnProfile(userId: string): Promise<OwnProfile | null> {
  const members = () => getSupabaseClient().from("members");
  const full = await members()
    .select("created_at, bio, favorite_game, favorite_card, profile_visibility")
    .eq("user_id", userId)
    .maybeSingle<DetailsRow>();
  if (full.error?.code === UNDEFINED_COLUMN) {
    const base = await members().select("created_at").eq("user_id", userId).maybeSingle<Pick<DetailsRow, "created_at">>();
    if (base.error) throw base.error;
    return base.data && { joinedAt: base.data.created_at, details: null };
  }
  if (full.error) throw full.error;
  const row = full.data;
  return (
    row && {
      joinedAt: row.created_at,
      details: { bio: row.bio, favoriteGame: row.favorite_game, favoriteCard: row.favorite_card, visibility: row.profile_visibility },
    }
  );
}

export async function saveProfileDetails(details: ProfileDetails): Promise<void> {
  const { error } = await getSupabaseClient().rpc("set_profile_details", {
    p_bio: details.bio,
    p_favorite_game: details.favoriteGame,
    p_favorite_card: details.favoriteCard,
    p_visibility: details.visibility,
  });
  if (!error) return;
  throw isMissingFunction(error.code) ? new Error(PROFILES_NOT_SET_UP) : error;
}

export interface MemberCard {
  displayName: string;
  avatar: ProfileAvatar | null;
  region: string | null;
  bio: string | null;
  favoriteGame: World["key"] | null;
  favoriteCard: string | null;
  joinedAt: string;
}

type CardRow = Parameters<typeof profileFromRow>[0] & Omit<DetailsRow, "profile_visibility"> & { display_name: string };

/** Another member's card, or null when they don't share it with the caller. */
export async function loadMemberCard(userId: string): Promise<MemberCard | null> {
  const { data, error } = await getSupabaseClient().rpc("member_card", { p_user: userId });
  // Before the migration nobody can share a card.
  if (error && isMissingFunction(error.code)) return null;
  if (error) throw error;
  const row = (data as CardRow[])[0];
  if (!row) return null;
  return {
    displayName: row.display_name,
    avatar: profileFromRow(row).avatar,
    region: row.region,
    bio: row.bio,
    favoriteGame: row.favorite_game,
    favoriteCard: row.favorite_card,
    joinedAt: row.created_at,
  };
}
