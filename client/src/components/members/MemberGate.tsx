import { useEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useMemberPresenceTracker } from "../../hooks/useMemberPresence";
import { useCloudSyncStore } from "../../stores/cloudSyncStore";
import { useMemberStore } from "../../stores/memberStore";

/**
 * The site is open to everyone, signed in or not. Only a member an admin has
 * disabled is stopped here; signed-out visitors browse and play the AI, and
 * signing in (from the account menu) adds friends, history and online play.
 */
export function MemberGate({ children }: { children: ReactNode }) {
  const status = useMemberStore((s) => s.status);
  const refresh = useMemberStore((s) => s.refresh);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useMemberPresenceTracker();
  if (status === "disabled") return <DisabledWall />;
  return children;
}

function DisabledWall() {
  const { t } = useTranslation("members");

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#09090e] px-6 text-[#ecebf3]">
      <section aria-labelledby="wall-title" className="w-full max-w-md border border-[#2c2c38] bg-[#121219] p-8 text-center">
        <svg width="56" height="56" viewBox="0 0 34 34" aria-hidden="true" className="mx-auto">
          <path d="M17 2L31 17L17 32L3 17Z" fill="none" stroke="#c9a24a" strokeWidth="1.5" />
          <path d="M17 8L25 17L17 26L9 17Z" fill="#2a1b3d" stroke="#c9a24a" />
          <circle cx="17" cy="17" r="2.5" fill="#e0c27a" />
        </svg>
        <p className="mt-4 font-display text-lg font-bold tracking-[0.2em]">COMMANDTABLE</p>
        <p className="mt-1 text-sm text-[#9d99b3]">{t("wall.tagline")}</p>
        <h1 id="wall-title" role="alert" className="mt-8 text-xl font-bold text-[#ffc2bb]">{t("wall.disabled")}</h1>
        <button
          type="button"
          onClick={() => void useCloudSyncStore.getState().signOut()}
          className="mt-6 min-h-12 w-full border border-[#3a3a48] px-6 text-[#c9c6d8] hover:border-white"
        >
          {t("wall.signOut")}
        </button>
      </section>
    </main>
  );
}
