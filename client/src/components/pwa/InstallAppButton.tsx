import { useState } from "react";
import { useTranslation } from "react-i18next";

import { promptInstall, useInstallState } from "../../pwa/installPrompt";

/**
 * "Install app": opens the browser's own install dialog where it has one
 * (Chrome, Edge, Samsung Internet), and otherwise shows the steps for the
 * person's browser. Hidden once the site runs as the installed app.
 */
export function InstallAppButton({ className }: { className?: string }) {
  const { t } = useTranslation("common");
  const { canPrompt, installed, platform } = useInstallState();
  const [help, setHelp] = useState(false);

  if (installed) return null;

  const onClick = async () => {
    if (canPrompt && (await promptInstall()) !== "unavailable") return;
    setHelp(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void onClick()}
        className={
          className ??
          "inline-flex min-h-11 items-center gap-2 rounded border border-[#c9a45c]/60 px-3 text-sm text-[#ecebf3] hover:bg-[#c9a45c]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a45c]"
        }
      >
        <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
          <path d="M10 2.5a.75.75 0 0 1 .75.75v7.69l2.72-2.72a.75.75 0 1 1 1.06 1.06l-4 4a.75.75 0 0 1-1.06 0l-4-4a.75.75 0 1 1 1.06-1.06l2.72 2.72V3.25A.75.75 0 0 1 10 2.5ZM3.75 14a.75.75 0 0 1 .75.75v1.5c0 .14.11.25.25.25h10.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 15.25 18H4.75A1.75 1.75 0 0 1 3 16.25v-1.5a.75.75 0 0 1 .75-.75Z" />
        </svg>
        {t("install.button")}
      </button>
      {help && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" onClick={() => setHelp(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-help-title"
            onClick={(event) => event.stopPropagation()}
            className="flex w-full max-w-md flex-col gap-3 rounded-xl border border-[#c9a45c]/50 bg-[#14111c] p-5 text-[#ecebf3] shadow-2xl"
          >
            <h2 id="install-help-title" className="text-lg font-semibold">{t("install.title")}</h2>
            <p className="text-sm text-[#ecebf3]/80">{t("install.why")}</p>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm">
              {t(`install.steps.${platform}`)
                .split("\n")
                .map((step) => (
                  <li key={step}>{step}</li>
                ))}
            </ol>
            <button
              type="button"
              autoFocus
              onClick={() => setHelp(false)}
              className="mt-1 min-h-11 self-end rounded bg-[#c9a45c] px-4 text-sm font-semibold text-[#14111c] hover:bg-[#d8b56d]"
            >
              {t("install.close")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
