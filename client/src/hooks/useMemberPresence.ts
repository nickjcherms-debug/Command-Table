import { useEffect, useState } from "react";

import { getSupabaseClient, isSupabaseConfigured } from "../services/cloudSync/supabaseClient";
import { useGameStore } from "../stores/gameStore";
import { useMemberStore } from "../stores/memberStore";

export type PresenceState = "online" | "in_match";

/**
 * Who is online, on a PRIVATE Realtime channel that only active members may
 * join (supabase/platform.sql). Returns user id → state; absent = offline.
 */
export function useMemberPresence(): Map<string, PresenceState> {
  const member = useMemberStore((s) => s.member);
  const inMatch = useGameStore((s) => s.gameId !== null && s.waitingFor?.type !== "GameOver");
  const [online, setOnline] = useState<Map<string, PresenceState>>(new Map());

  useEffect(() => {
    if (!member || !isSupabaseConfigured()) return;
    const client = getSupabaseClient();
    const channel = client.channel("presence:members", {
      config: { private: true, presence: { key: member.userId } },
    });
    const sync = () => {
      const next = new Map<string, PresenceState>();
      for (const [userId, metas] of Object.entries(channel.presenceState<{ state: PresenceState }>())) {
        next.set(userId, metas.some((m) => m.state === "in_match") ? "in_match" : "online");
      }
      setOnline(next);
    };
    channel.on("presence", { event: "sync" }, sync);
    void client.realtime.setAuth().then(() =>
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") void channel.track({ state: inMatch ? "in_match" : "online" });
      }),
    );
    return () => {
      void client.removeChannel(channel);
    };
  }, [member, inMatch]);

  return online;
}
