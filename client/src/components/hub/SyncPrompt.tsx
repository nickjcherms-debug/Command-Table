import { useTranslation } from "react-i18next";

import { isSupabaseConfigured } from "../../services/cloudSync/supabaseClient";
import { useCloudSyncStore } from "../../stores/cloudSyncStore";
import { GoogleIcon } from "../ui/ProviderIcons";

/**
 * The home screen's sign-in prompt for cloud sync, shown only to a signed-out
 * player on a deployment with sync set up. Once signed in, the top bar's account
 * control shows sync status and "Sync now".
 */
export function SyncPrompt() {
  const { t } = useTranslation("settings");
  const identity = useCloudSyncStore((s) => s.identity);
  const sessionResolved = useCloudSyncStore((s) => s.sessionResolved);
  const signIn = useCloudSyncStore((s) => s.signIn);
  if (!isSupabaseConfigured() || !sessionResolved || identity) return null;

  return (
    <section aria-labelledby="hub-sync" className="stone-panel frame-corners flex flex-wrap items-center gap-4 px-5 py-4">
      <div className="min-w-0 flex-1 basis-48">
        <h2 id="hub-sync" className="text-xs font-bold uppercase tracking-[0.18em] text-ember">{t("sync.title")}</h2>
        <p className="mt-1 text-sm text-rune">{t("sync.description")}</p>
      </div>
      <button
        type="button"
        onClick={() => void signIn("google")}
        className="flex min-h-11 items-center justify-center gap-2 max-sm:w-full rounded-lg bg-ember px-5 font-bold text-abyss hover:bg-ember-bright"
      >
        <GoogleIcon className="h-4 w-4" />
        {t("sync.signInWith", { provider: "Google" })}
      </button>
    </section>
  );
}
