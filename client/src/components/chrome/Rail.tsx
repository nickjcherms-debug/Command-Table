import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router";

import { BuildBadge } from "./BuildBadge";
import { activeNavKey, navItemsFor } from "./navItems";
import { SettingsNavIcon, WhatsNewNavIcon } from "./navIcons";
import { SocialBar } from "./SocialBar";
import { usePreferencesStore } from "../../stores/preferencesStore";

/**
 * Desktop navigation bar (≥820px) — the "Arcana" top bar. Logo + wordmark, the
 * primary destinations (each a grimoire name over its plain word), then the
 * social strip, What's New and Settings. Sticky at the top of the document and
 * exactly `--shell-top-bar` tall, so the deck builder's fixed-height shell can
 * subtract it. The right padding (`--shell-chrome-reserve`) keeps everything
 * clear of the fixed ChromeControls cluster in the top-right corner. Hidden
 * below 820px, where the top chrome row + TabBar take over.
 *
 * Kept under the `Rail` name so the shell's wiring (and its tests) are
 * unchanged by the move from a side rail to a top bar.
 */
interface RailProps {
  onSettings: (launcher: HTMLButtonElement) => void;
  onWhatsNew: () => void;
  /** When true, an unread dot rides the "What's New" button. */
  hasUnread: boolean;
}

const UTILITY_BUTTON =
  "group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-ember/30 transition-colors hover:border-ember/60 hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60";

export function Rail({ onSettings, onWhatsNew, hasUnread }: RailProps) {
  const { t } = useTranslation("menu");
  const navigate = useNavigate();
  const experimentalTournamentsEnabled = usePreferencesStore((s) => s.experimentalTournamentsEnabled);
  const navItems = navItemsFor(experimentalTournamentsEnabled);
  const active = activeNavKey(useLocation().pathname, navItems);

  return (
    <nav
      className="sticky top-0 z-30 hidden h-[var(--shell-top-bar)] w-full shrink-0 items-center gap-3 border-b border-ember/25 bg-[rgba(22,15,34,0.94)] pl-4 pr-[var(--shell-chrome-reserve)] shadow-[0_8px_28px_rgba(0,0,0,0.25)] backdrop-blur-xl min-[820px]:flex"
      aria-label={t("nav.label")}
    >
      <button
        type="button"
        onClick={() => navigate("/")}
        className="flex shrink-0 cursor-pointer items-center gap-3 rounded-[10px] px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
        aria-label={t("nav.allGames")}
        title={t("nav.allGames")}
      >
        <img src="/logo_only.webp" alt="" aria-hidden="true" className="h-10 w-10" />
        <img src="/wordmark.webp" alt="CommandTable" className="hidden h-3.5 w-auto 2xl:block" />
      </button>

      <div className="flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto">
        {navItems.map(({ key, path, labelKey, themedKey, themedShortKey, Icon }) => {
          const on = active === key;
          return (
            <Link
              key={key}
              to={path}
              aria-current={on ? "page" : undefined}
              className={`group flex shrink-0 flex-col items-center justify-center gap-0.5 min-h-11 rounded-[10px] border px-2.5 py-1 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 xl:flex-row xl:gap-2.5 xl:px-3 ${
                on
                  ? "border-ember/50 bg-[#241838]"
                  : "border-transparent hover:border-ember/25 hover:bg-white/[0.03]"
              }`}
            >
              <Icon
                className={`h-8 w-8 transition-opacity duration-150 ${on ? "opacity-100" : "opacity-75 group-hover:opacity-100"}`}
              />
              <span className="flex flex-col items-center leading-none xl:items-start">
                {/* Short grimoire name until the bar has room (xl), then the full one. */}
                <span className={`whitespace-nowrap font-grimoire text-[15px] font-bold leading-tight xl:text-[17px] ${on ? "text-ember-text" : "text-fg"}`}>
                  <span className="xl:hidden">{t(themedShortKey)}</span>
                  <span className="hidden xl:inline">{t(themedKey)}</span>
                </span>
                <span className="mt-0.5 whitespace-nowrap text-[9.5px] font-semibold uppercase tracking-[0.14em] text-fg-meta">
                  {t(labelKey)}
                </span>
              </span>
            </Link>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="hidden xl:block">
          <SocialBar />
        </div>
        <button
          type="button"
          onClick={onWhatsNew}
          aria-label={t("nav.whatsNew")}
          title={`${t("navThemed.whatsNew")} · ${t("nav.whatsNew")}`}
          className={UTILITY_BUTTON}
        >
          <WhatsNewNavIcon className="h-8 w-8 opacity-80 group-hover:opacity-100" />
          {hasUnread && (
            <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-[#160f22]">
              <span className="sr-only">{t("whatsNew.unread")}</span>
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={(event) => onSettings(event.currentTarget)}
          aria-label={t("nav.settings")}
          title={`${t("navThemed.settings")} · ${t("nav.settings")}`}
          className={UTILITY_BUTTON}
        >
          <SettingsNavIcon className="h-8 w-8 opacity-80 group-hover:opacity-100" />
        </button>
        {/* The version chip yields its space to the destinations below lg. */}
        <div className="hidden lg:block">
          <BuildBadge compact />
        </div>
      </div>
    </nav>
  );
}
