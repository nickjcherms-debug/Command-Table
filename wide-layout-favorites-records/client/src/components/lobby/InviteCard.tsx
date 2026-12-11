import { useTranslation } from "react-i18next";

import { DEFAULT_SERVER, formatInviteUrl, isValidWebSocketUrl } from "../../services/serverDetection";
import { useMultiplayerStore } from "../../stores/multiplayerStore";
import { menuButtonClass } from "../menu/buttonStyles";
import { InviteLink } from "../multiplayer/InviteLink";

interface InviteCardProps {
  /** Opens Host Game; the invite link appears once the table is hosted. */
  onHost: () => void;
}

/**
 * The Online page's invite surface. While you host a table it shows the room
 * code with Copy and Share; otherwise it explains the three-step invite and
 * offers a one-click way to host.
 */
export function InviteCard({ onHost }: InviteCardProps) {
  const { t } = useTranslation("multiplayer");
  const hostGameCode = useMultiplayerStore((s) => s.hostGameCode);
  // Guests reach a P2P room through the lobby the host is hosting on.
  const hostingServer = useMultiplayerStore((s) => s.hostingServer);
  const lobbyUrl = hostingServer !== null && isValidWebSocketUrl(hostingServer) ? hostingServer : DEFAULT_SERVER;

  return (
    <section
      aria-labelledby="invite-card-title"
      className="flex w-full flex-col gap-3 border-t border-ember/20 pt-4"
    >
      <div id="invite-card-title" className="text-[0.68rem] uppercase tracking-[0.22em] text-slate-500">
        {t("lobbyView.inviteTitle")}
      </div>
      {hostGameCode ? (
        <>
          <p className="text-sm text-slate-300">{t("lobbyView.inviteActive")}</p>
          <div className="w-fit rounded-[8px] border border-ember/40 bg-black/30 px-3 py-1.5 font-mono text-base tracking-[0.2em] text-ember-text">
            {hostGameCode}
          </div>
          <InviteLink url={formatInviteUrl(hostGameCode, lobbyUrl, window.location.origin)} />
        </>
      ) : (
        <>
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-slate-400 marker:text-ember">
            <li>{t("lobbyView.inviteStepHost")}</li>
            <li>{t("lobbyView.inviteStepShare")}</li>
            <li>{t("lobbyView.inviteStepJoin")}</li>
          </ol>
          <button
            type="button"
            onClick={onHost}
            className={menuButtonClass({ tone: "neutral", size: "md", className: "self-start" })}
          >
            {t("lobbyView.inviteHostButton")}
          </button>
        </>
      )}
    </section>
  );
}
