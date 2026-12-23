import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";

import { useCloudSyncStore } from "../../stores/cloudSyncStore";
import { menuButtonClass } from "../menu/buttonStyles";
import { GoogleIcon } from "../ui/ProviderIcons";

/** Why the lobby did not open. The lobby Worker admits signed-in members only. */
export type LobbyClosedReason = "unreachable" | "signedOut";

const COPY = {
  unreachable: { title: "serverOfflinePrompt.title", message: "serverOfflinePrompt.message" },
  signedOut: { title: "serverOfflinePrompt.signInTitle", message: "serverOfflinePrompt.signInMessage" },
} as const;

interface ServerOfflinePromptProps {
  reason: LobbyClosedReason;
  /** Non-dismissive: the user must pick one of the options. */
  onUseDirect: () => void;
  onKeepWaiting: () => void;
  /** Server URL the client couldn't reach — shown so users hosting their own
   * instance can diagnose an obvious misconfiguration. */
  serverAddress?: string;
}

export function ServerOfflinePrompt({
  reason,
  onUseDirect,
  onKeepWaiting,
  serverAddress,
}: ServerOfflinePromptProps) {
  const { t } = useTranslation(["multiplayer", "settings"]);
  const signIn = useCloudSyncStore((s) => s.signIn);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70" />
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.18 }}
        className="relative z-10 w-full max-w-md rounded-[22px] border border-white/10 bg-[#1b1229]/96 p-6 shadow-2xl backdrop-blur-md"
      >
        <h2 className="text-base font-semibold text-white">
          {t(COPY[reason].title)}
        </h2>
        <p className="mt-3 text-sm leading-6 text-slate-300">
          {t(COPY[reason].message)}
        </p>
        {reason === "unreachable" && serverAddress && (
          <p className="mt-2 font-mono text-[10px] text-slate-500 break-all">
            {serverAddress}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {reason === "unreachable" && (
            <button
              type="button"
              onClick={onKeepWaiting}
              className={menuButtonClass({ tone: "neutral", size: "sm" })}
            >
              {t("serverOfflinePrompt.keepTrying")}
            </button>
          )}
          <button
            type="button"
            onClick={onUseDirect}
            className={menuButtonClass({ tone: "cyan", size: "sm" })}
          >
            {t("serverOfflinePrompt.useDirectCode")}
          </button>
          {reason === "signedOut" && (
            <button
              type="button"
              onClick={() => void signIn("google")}
              className="flex min-h-11 items-center gap-2 rounded-lg bg-ember px-5 font-bold text-abyss hover:bg-ember-bright"
            >
              <GoogleIcon className="h-4 w-4" />
              {t("settings:sync.signInWith", { provider: "Google" })}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
