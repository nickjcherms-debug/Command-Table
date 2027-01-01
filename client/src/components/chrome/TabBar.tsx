import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";

import { BuildBadge } from "./BuildBadge";
import { activeNavKey, navItemsFor } from "./navItems";
import { usePreferencesStore } from "../../stores/preferencesStore";

/**
 * Mobile bottom tab bar (<820px) — the rail's counterpart, with the same
 * primary destinations; the rail is hidden at this width. What's New lives in
 * Settings.
 */
export function TabBar() {
  const { t } = useTranslation("menu");
  const experimentalTournamentsEnabled = usePreferencesStore((s) => s.experimentalTournamentsEnabled);
  const navItems = navItemsFor(experimentalTournamentsEnabled);
  const active = activeNavKey(useLocation().pathname, navItems);

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-50 flex items-stretch justify-around gap-0.5 border-t border-ember/30 bg-[rgba(22,15,34,0.97)] px-1.5 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] min-[820px]:hidden"
      aria-label={t("nav.label")}
    >
      {/* Update chip, shown only while an update is under way so it never sits on
          top of page content otherwise; Settings always has the version and any
          updater issue. Anchored just above the bar's real top edge
          (`bottom-full`) — no magic viewport offset to keep in sync with the
          bar's height. Absolutely positioned so it stays out of the nav's flex
          flow; `tab-bar-chip` lifts the setup page's pinned bar (index.css). */}
      <BuildBadge inline onlyWhileUpdating className="tab-bar-chip absolute bottom-full left-2 mb-2" />
      {navItems.map(({ key, path, labelKey, themedShortKey, Icon }) => {
        const on = active === key;
        return (
          <Link
            key={key}
            to={path}
            aria-current={on ? "page" : undefined}
            className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-[8px] border px-0.5 py-1.5 text-[10.5px] font-semibold transition-colors ${
              on ? "border-ember/45 bg-[#241838] text-ember-text" : "border-transparent text-fg"
            }`}
          >
            <Icon
              className={`h-7 w-7 transition-opacity ${on ? "opacity-100" : "opacity-50"}`}
            />
            <span className="flex min-w-0 max-w-full flex-col items-center leading-none">
              <span className="max-w-full truncate font-grimoire text-[11.5px] font-bold leading-tight">{t(themedShortKey)}</span>
              <span className="mt-0.5 text-[8.5px] font-semibold uppercase tracking-[0.1em] text-fg-meta">{t(labelKey)}</span>
            </span>
          </Link>
        );
      })}

    </nav>
  );
}
