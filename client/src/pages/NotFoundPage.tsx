import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { GameShell } from "../components/chrome/GameShell";

/** Any address the site doesn't have: say so, and offer the ways back in. */
export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <GameShell>
      <main className="flex flex-1 flex-col items-center justify-center gap-5 px-4 py-20 text-center text-parchment">
        <h1 className="ty-section !text-4xl">{t("notFound.title")}</h1>
        <p className="max-w-md text-[17px] leading-relaxed text-rune">{t("notFound.body")}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link to="/" className="inline-flex min-h-12 items-center rounded-lg bg-ember px-6 text-[15px] font-bold text-abyss no-underline hover:bg-ember-bright">
            {t("notFound.home")}
          </Link>
          <Link to="/setup" className="inline-flex min-h-12 items-center rounded-lg border border-ember/60 px-6 text-[15px] font-semibold text-parchment no-underline hover:bg-ember/10">
            {t("notFound.play")}
          </Link>
        </div>
      </main>
    </GameShell>
  );
}
