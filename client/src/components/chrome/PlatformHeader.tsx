import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useCloudSyncStore } from "../../stores/cloudSyncStore";
import { useMemberStore } from "../../stores/memberStore";
import { CommandTableLogo, CommandTableMark } from "../brand/Emblems";
import { AccountControl } from "./AccountControl";
import { ProfileDialog } from "./ProfileDialog";
import { HomeIcon, OnlineNavIcon } from "./navIcons";

// No platform-wide decks link: each game's decks are reached only inside that game.
export type PlatformSection = "games" | "online";

const SECTIONS = [
  { key: "games", path: "/", labelKey: "nav.games", Icon: HomeIcon },
  { key: "online", path: "/multiplayer", labelKey: "nav.online", Icon: OnlineNavIcon },
] as const;

/**
 * The platform's top bar, the same on the hub, Magic and every other game:
 * the CommandTable mark, the platform destinations (games and online play) and the account menu.
 * Each game keeps its own bar below it.
 */
export function PlatformHeader({ current }: { current?: PlatformSection }) {
  const { t } = useTranslation("platform");
  const { t: tSettings } = useTranslation("settings");
  const member = useMemberStore((s) => s.member);
  const [profileOpen, setProfileOpen] = useState(false);
  const summaryRef = useRef<HTMLElement>(null);
  const isManager = member?.role === "owner" || member?.role === "admin";
  const menuRef = useRef<HTMLDetailsElement>(null);

  // A native <details> only toggles from its summary: close it on Escape or a
  // click anywhere outside it, as a menu should.
  useEffect(() => {
    const close = (event: Event) => {
      const menu = menuRef.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener("keydown", close);
    document.addEventListener("mousedown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("mousedown", close);
    };
  }, []);

  return (
    <header className="stone-panel relative z-20 flex min-h-16 items-center gap-3 rounded-none border-x-0 border-t-0 border-b-2 border-b-ember/60 px-3 text-parchment sm:gap-6 sm:px-6">
      <Link to="/" aria-label="CommandTable" className="flex-none no-underline">
        <span className="hidden sm:inline"><CommandTableLogo size={40} /></span>
        <span className="sm:hidden"><CommandTableMark size={36} /></span>
      </Link>
      <nav aria-label={t("nav.label")} className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
        {SECTIONS.map(({ key, path, labelKey, Icon }) => (
          <Link
            key={key}
            to={path}
            aria-current={current === key ? "page" : undefined}
            className={`flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2.5 text-sm font-semibold no-underline max-[479px]:flex-col max-[479px]:justify-center max-[479px]:gap-0.5 max-[479px]:px-1.5 max-[479px]:text-[11px] max-[479px]:leading-tight sm:px-3 ${
              current === key ? "bg-ember/15 text-ember" : "text-parchment hover:bg-white/5 hover:text-ember-text"
            }`}
          >
            <Icon className="h-5 w-5 flex-none" />
            <span className="max-w-full truncate max-[349px]:sr-only">{t(labelKey)}</span>
          </Link>
        ))}
      </nav>
      {/* Cloud sign-in and sync, the same control the Magic portal shows. */}
      <AccountControl />
      {member && (
        <details ref={menuRef} className="relative flex-none">
          <summary
            ref={summaryRef}
            aria-label={`${member.displayName}, ${t("profile.menu")}`}
            className="flex min-h-11 max-w-[6.5rem] cursor-pointer sm:max-w-[11rem] list-none items-center [&::-webkit-details-marker]:hidden gap-2 rounded-md border border-rampart-edge px-3 text-sm hover:border-ember/60"
          >
            <span className="truncate">{member.displayName}</span>
            <span aria-hidden="true" className="text-ember">▾</span>
          </summary>
          <div className="stone-panel absolute right-0 mt-2 flex w-48 flex-col gap-1 p-2">
            <Link to="/profile" className="flex min-h-11 items-center rounded px-3 text-sm text-parchment no-underline hover:bg-white/5">
              {t("profile.view")}
            </Link>
            <button
              type="button"
              onClick={() => {
                if (menuRef.current) menuRef.current.open = false;
                setProfileOpen(true);
              }}
              className="flex min-h-11 items-center rounded px-3 text-left text-sm text-parchment hover:bg-white/5"
            >
              {tSettings("profile.edit")}
            </button>
            {isManager && (
              <Link to="/admin" className="flex min-h-11 items-center rounded px-3 text-sm text-parchment no-underline hover:bg-white/5">
                {t("profile.admin")}
              </Link>
            )}
            <button
              type="button"
              onClick={() => void useCloudSyncStore.getState().signOut()}
              className="flex min-h-11 items-center rounded px-3 text-left text-sm text-parchment hover:bg-white/5"
            >
              {t("profile.signOut")}
            </button>
          </div>
        </details>
      )}
      {profileOpen && member && (
        <ProfileDialog member={member} onClose={() => setProfileOpen(false)} returnFocusRef={summaryRef} />
      )}
    </header>
  );
}
