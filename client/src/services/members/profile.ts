import type { MemberProfile, ProfileAvatar } from "../../stores/memberStore";
import type { PlayerAvatarIdentity } from "../playerAvatars";
import { getSupabaseClient } from "../cloudSync/supabaseClient";

/**
 * A member's own profile (supabase/platform.sql: members.avatar_*, seat_color,
 * region, set_profile and the avatars bucket).
 */

const AVATAR_BUCKET = "avatars";

/** The error saveProfile throws when the server has no profile support yet. */
export const PROFILES_NOT_SET_UP = "profiles_not_set_up";

/** The bucket's limits (platform.sql), checked here first for a clear message. */
export const AVATAR_MAX_BYTES = 512 * 1024;
export const AVATAR_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

const EXTENSION: Record<(typeof AVATAR_MIME_TYPES)[number], string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export type AvatarFileProblem = "type" | "size";

/** Why `file` cannot be an avatar, or `null` if it can. */
export function avatarFileProblem(file: Pick<File, "type" | "size">): AvatarFileProblem | null {
  if (!(AVATAR_MIME_TYPES as readonly string[]).includes(file.type)) return "type";
  if (file.size > AVATAR_MAX_BYTES) return "size";
  return null;
}

/** Uploads `file` into the member's own folder and returns its bucket path. */
export async function uploadAvatar(userId: string, file: File): Promise<string> {
  const problem = avatarFileProblem(file);
  if (problem) throw new Error(`avatar_${problem}`);
  const extension = EXTENSION[file.type as keyof typeof EXTENSION];
  // A new name per upload: a cached copy of the old picture never shows for the new one.
  const path = `${userId}/avatar-${Date.now()}.${extension}`;
  const { error } = await getSupabaseClient()
    .storage.from(AVATAR_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

/** Removes an earlier upload the profile no longer points at. Best effort. */
export async function removeAvatarUpload(path: string): Promise<void> {
  try {
    await getSupabaseClient().storage.from(AVATAR_BUCKET).remove([path]);
  } catch {
    /* an orphaned file costs a little storage, nothing else */
  }
}

export function avatarUploadUrl(path: string): string {
  return getSupabaseClient().storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** The avatar as the game's image hook resolves it. */
export function profileAvatarIdentity(avatar: ProfileAvatar | null): PlayerAvatarIdentity | null {
  if (!avatar) return null;
  switch (avatar.kind) {
    case "card":
      return { kind: "card", cardName: avatar.cardName };
    case "upload":
      return { kind: "external", url: avatarUploadUrl(avatar.path) };
  }
}

/** Saves the whole profile through set_profile(). */
export async function saveProfile(displayName: string, profile: MemberProfile): Promise<void> {
  const { avatar } = profile;
  const { error } = await getSupabaseClient().rpc("set_profile", {
    p_display_name: displayName,
    p_avatar_kind: avatar?.kind ?? null,
    p_avatar_card_name: avatar?.kind === "card" ? avatar.cardName : null,
    p_avatar_path: avatar?.kind === "upload" ? avatar.path : null,
    p_seat_color: profile.seatColor,
    p_region: profile.region,
  });
  if (error) {
    // PostgREST's "no such function" (PGRST202) or Postgres' undefined_function (42883):
    // the database has not had the profile migration (supabase/platform.sql) yet.
    if (error.code === "PGRST202" || error.code === "42883") throw new Error(PROFILES_NOT_SET_UP);
    throw error;
  }
}
