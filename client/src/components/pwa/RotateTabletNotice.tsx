import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { isTouchTablet } from "../../pwa/tabletOrientation";

const PORTRAIT = "(orientation: portrait)";

/**
 * Tablets are laid out to be held sideways. A touch tablet held upright gets
 * this screen until it is turned; "Continue anyway" stays available for a
 * tablet in a stand that can't turn. Phones and computers never see it.
 */
export function RotateTabletNotice() {
  const { t } = useTranslation("common");
  const [portrait, setPortrait] = useState(() => typeof window !== "undefined" && window.matchMedia?.(PORTRAIT).matches === true);
  const [dismissed, setDismissed] = useState(false);
  const [tablet] = useState(isTouchTablet);

  useEffect(() => {
    const query = window.matchMedia?.(PORTRAIT);
    if (!query) return;
    const update = () => setPortrait(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  if (!tablet || !portrait || dismissed) return null;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="rotate-title" className="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-5 bg-[#0b0910] px-8 text-center text-[#ecebf3]">
      <svg aria-hidden viewBox="0 0 64 64" className="h-24 w-24 text-[#c9a45c]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <rect x="18" y="6" width="28" height="44" rx="4" opacity="0.45" />
        <rect x="8" y="24" width="48" height="30" rx="4" />
        <path d="M50 10c5 3 8 8 8 14M58 24l-4-3M58 24l3-4" />
      </svg>
      <h2 id="rotate-title" className="text-2xl font-semibold">{t("rotateTablet.title")}</h2>
      <p className="max-w-sm text-base text-[#ecebf3]/80">{t("rotateTablet.body")}</p>
      <button type="button" onClick={() => setDismissed(true)} className="min-h-11 rounded px-4 text-sm text-[#ecebf3]/70 underline hover:text-white">
        {t("rotateTablet.continue")}
      </button>
    </div>
  );
}
