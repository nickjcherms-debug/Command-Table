import { useMemo } from "react";

import { profileAvatarIdentity } from "../services/members/profile";
import type { PlayerAvatarIdentity } from "../services/playerAvatars";
import { useMemberStore } from "../stores/memberStore";

export interface OwnProfileLook {
  avatarIdentity: PlayerAvatarIdentity | null;
  seatColor: string | null;
}

/** The signed-in member's chosen avatar and seat colour, for their own bar. */
export function useOwnProfile(): OwnProfileLook {
  const profile = useMemberStore((s) => (s.status === "member" ? s.member?.profile : undefined));
  return useMemo(
    () => ({
      avatarIdentity: profileAvatarIdentity(profile?.avatar ?? null),
      seatColor: profile?.seatColor ?? null,
    }),
    [profile],
  );
}
