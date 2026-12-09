import { useState } from "react";
import { useTranslation } from "react-i18next";

import { copyText } from "../../services/copyText";

interface InviteLinkProps {
  /** Full invite URL from `formatInviteUrl`. */
  url: string;
}

/** The host's shareable invite: the link itself, Copy, and the device share sheet when available. */
export function InviteLink({ url }: InviteLinkProps) {
  const { t } = useTranslation("multiplayer");
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div className="flex w-full max-w-md flex-col gap-2">
      <label className="text-xs uppercase tracking-wider text-slate-400" htmlFor="invite-link">
        {t("invite.label")}
      </label>
      <div className="flex gap-2">
        <input
          id="invite-link"
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-chip border border-hairline bg-surface-panel px-3 py-2 font-mono text-xs text-slate-200"
        />
        <button
          type="button"
          onClick={() => void copyText(url).then(setCopied)}
          className="rounded-chip border border-ember/60 px-3 py-2 text-sm text-ember-text hover:bg-ember/10"
        >
          {copied ? t("invite.copied") : t("invite.copy")}
        </button>
        {canShare && (
          <button
            type="button"
            // A dismissed share sheet rejects; nothing to report.
            onClick={() => void navigator.share({ title: t("invite.shareTitle"), url }).catch(() => {})}
            className="rounded-chip bg-ember px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-ember-bright"
          >
            {t("invite.share")}
          </button>
        )}
      </div>
    </div>
  );
}
