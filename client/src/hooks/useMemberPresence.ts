import { useEffect } from "react";
import { create } from "zustand";

import { getSupabaseClient, isSupabaseConfigured } from "../services/cloudSync/supabaseClient";
import { useGameStore } from "../stores/gameStore";
import { useMemberStore } from "../stores/memberStore";

export type PresenceState = "online" | "in_match" | "in_digimon_match";

interface PresenceStore {
  /** User id → state for every member online; absent = offline. */
  online: Map<string, PresenceState>;
  /** Set by the Digimon screens while this member is in a Digimon match. */
  inDigimonMatch: boolean;
  setInDigimonMatch: (value: boolean) => void;
}

export const usePresenceStore = create<PresenceStore>((set) => ({
  online: new Map(),
  inDigimonMatch: false,
  setInDigimonMatch: (inDigimonMatch) => set({ inDigimonMatch }),
}));

const RANK: Record<PresenceState, number> = { online: 0, in_match: 1, in_digimon_match: 2 };

/**
 * Publishes this member's presence on a PRIVATE Realtime channel that only
 * active members may join (supabase/platform.sql), from every page, and keeps
 * the store's map of who else is online. Mounted once, in MemberGate.
 */
export function useMemberPresenceTracker(): void {
  const member = useMemberStore((s) => s.member);
  const inMtgMatch = useGameStore((s) => s.gameId !== null && s.waitingFor?.type !== "GameOver");
  const inDigimonMatch = usePresenceStore((s) => s.inDigimonMatch);
  const state: PresenceState = inDigimonMatch ? "in_digimon_match" : inMtgMatch ? "in_match" : "online";

  useEffect(() => {
    if (!member || !isSupabaseConfigured()) return;
    const client = getSupabaseClient();
    const channel = client.channel("presence:members", {
      config: { private: true, presence: { key: member.userId } },
    });
    channel.on("presence", { event: "sync" }, () => {
      const next = new Map<string, PresenceState>();
      for (const [userId, metas] of Object.entries(channel.presenceState<{ state: PresenceState }>())) {
        // Several tabs: show the busiest one.
        const best = metas.reduce<PresenceState>((top, meta) => (RANK[meta.state] > RANK[top] ? meta.state : top), "online");
        next.set(userId, best);
      }
      usePresenceStore.setState({ online: next });
    });
    void client.realtime.setAuth().then(() =>
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") void channel.track({ state });
      }),
    );
    return () => {
      void client.removeChannel(channel);
    };
  }, [member, state]);
}

/** Who is online (user id → state); absent = offline. */
export function useMemberPresence(): Map<string, PresenceState> {
  return usePresenceStore((s) => s.online);
}
