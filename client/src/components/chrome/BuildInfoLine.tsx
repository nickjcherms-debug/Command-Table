import { useTranslation } from "react-i18next";

import { useCardDataMeta } from "../../hooks/useCardDataMeta.ts";
import { displayedBuildHash } from "../../services/buildInfo.ts";

/**
 * The app version, build commit and card-data commit, each linking to the
 * repository. Shown in the in-game Help sheet; it used to sit at the foot of
 * the game menu.
 */
export function BuildInfoLine({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  const cardDataMeta = useCardDataMeta();
  const buildHash = displayedBuildHash();

  return (
    <div
      className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 ${className}`}
    >
      <a
        href={buildHash ? `${__GIT_REPO_URL__}/commit/${buildHash}` : __GIT_REPO_URL__}
        target="_blank"
        rel="noopener noreferrer"
        className="transition-colors hover:text-white"
      >
        v{__APP_VERSION__}{buildHash && ` ${buildHash}`}
      </a>
      {cardDataMeta && (
        <>
          <span aria-hidden className="text-slate-700">·</span>
          <a
            href={`${__GIT_REPO_URL__}/commit/${cardDataMeta.commit}`}
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-white"
            title={t("gameMenu.cardDataTitle", { date: cardDataMeta.generated_at })}
          >
            {t("gameMenu.cards", { commit: cardDataMeta.commit_short })}
          </a>
        </>
      )}
    </div>
  );
}
