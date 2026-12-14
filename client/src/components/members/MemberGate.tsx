import { useEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useMemberPresenceTracker } from "../../hooks/useMemberPresence";
import { useCloudSyncStore } from "../../stores/cloudSyncStore";
import { signInErrorFromUrl, useMemberStore } from "../../stores/memberStore";

/**
 * Invite-only: everything renders only for an active member. The database is
 * the real gate (uninvited sign-ups are refused, tables are member-scoped);
 * this keeps everyone else on the sign-in wall.
 */
export function MemberGate({ children }: { children: ReactNode }) {
  const status = useMemberStore((s) => s.status);
  const refresh = useMemberStore((s) => s.refresh);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useMemberPresenceTracker();
  if (status === "member" || status === "unconfigured") return children;
  return <SignInWall />;
}

function SignInWall() {
  const { t } = useTranslation("members");
  const status = useMemberStore((s) => s.status);
  const refresh = useMemberStore((s) => s.refresh);
  // Supabase sends a refused sign-up back here with an error description.
  const refused = status === "signed_out" && signInErrorFromUrl() !== null;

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
        <h1 id="wall-title" className="mt-8 text-2xl font-bold">{t("wall.title")}</h1>

        {status === "loading" && (
          <p role="status" className="mt-4 text-[#c9c6d8]">{t("wall.checking")}</p>
        )}

        {status === "signed_out" && (
          <>
            <p className="mt-4 text-[#c9c6d8]">{t("wall.body")}</p>
            {refused && (
              <p role="alert" className="mt-4 border border-[#8c2a24] bg-[#1a1414] p-3 text-sm text-[#ffc2bb]">
                {t("wall.notInvited")}
              </p>
            )}
            <button
              type="button"
              onClick={() => void useCloudSyncStore.getState().signIn("google")}
              className="mt-6 min-h-12 w-full bg-white px-6 font-bold text-[#09090e] hover:bg-[#e6e4ef]"
            >
              {t("wall.signIn")}
            </button>
          </>
        )}

        {status === "disabled" && (
          <>
            <p role="alert" className="mt-4 text-[#ffc2bb]">{t("wall.disabled")}</p>
            <button
              type="button"
              onClick={() => void useCloudSyncStore.getState().signOut()}
              className="mt-6 min-h-12 w-full border border-[#3a3a48] px-6 text-[#c9c6d8] hover:border-white"
            >
              {t("wall.signOut")}
            </button>
          </>
        )}

        {status === "error" && (
          <>
            <p role="alert" className="mt-4 text-[#ffc2bb]">{t("wall.error")}</p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="mt-6 min-h-12 w-full bg-white px-6 font-bold text-[#09090e]"
            >
              {t("wall.retry")}
            </button>
          </>
        )}
      </section>
    </main>
  );
}
