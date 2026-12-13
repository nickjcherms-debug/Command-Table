import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";

import { HubSocial } from "../components/members/HubSocial";
import { useResumables } from "../hooks/useResumables";
import { useCloudSyncStore } from "../stores/cloudSyncStore";
import { useMemberStore } from "../stores/memberStore";

/**
 * The multiverse-portal hub: the site's front door for every game. Magic opens
 * its existing dashboard at /mtg; the other worlds show their status until
 * their engines exist. Each world keeps its own colours and emblem.
 */

const SKY_STYLE = {
  backgroundColor: "#09090e",
  backgroundImage: [
    "radial-gradient(1px 1px at 12% 18%, #ffffff55 50%, transparent 51%)",
    "radial-gradient(1px 1px at 68% 32%, #ffffff40 50%, transparent 51%)",
    "radial-gradient(1.5px 1.5px at 84% 12%, #ffffff60 50%, transparent 51%)",
    "radial-gradient(1px 1px at 32% 64%, #ffffff35 50%, transparent 51%)",
    "radial-gradient(1px 1px at 52% 8%, #ffffff45 50%, transparent 51%)",
  ].join(", "),
};

type WorldKey = "lorcana" | "onepiece" | "digimon" | "fab" | "swu" | "gundam";

interface World {
  key: WorldKey;
  name: string; // proper noun, not translated
  status: "preview" | "nextUp" | "planned";
  bg: string;
  border: string;
  text: string;
  accent: string;
  font: string;
  emblem: ReactNode;
}

const WORLDS: World[] = [
  {
    key: "lorcana", name: "Disney Lorcana", status: "nextUp",
    bg: "#13204a", border: "#e8c46a", text: "#f4ecd6", accent: "#f3d993",
    font: "font-['Cormorant_Garamond'] italic text-[28px] font-semibold",
    emblem: (<><path d="M22 3L39 12.5V31.5L22 41L5 31.5V12.5Z" fill="none" stroke="#e8c46a" strokeWidth="1.5" /><path d="M22 12C27 19 29 22 29 26A7 7 0 0 1 15 26C15 22 17 19 22 12Z" fill="#e8c46a" /></>),
  },
  {
    key: "onepiece", name: "One Piece", status: "planned",
    bg: "#0f4c5c", border: "#f2e6c9", text: "#f2e6c9", accent: "#ffd8c4",
    font: "font-serif font-black uppercase text-[24px] tracking-wide",
    emblem: (<><circle cx="22" cy="22" r="18" fill="none" stroke="#f2e6c9" strokeWidth="1.5" /><path d="M22 3L26 22L22 41L18 22Z" fill="#e24b36" /><path d="M3 22L22 18L41 22L22 26Z" fill="#f2e6c9" /></>),
  },
  {
    key: "digimon", name: "DIGIMON_", status: "preview",
    bg: "#05080a", border: "#39ff88", text: "#d9ffe9", accent: "#39ff88",
    font: "font-['JetBrains_Mono_Variable'] text-[24px]",
    emblem: (<><path d="M22 3L39 12.5V31.5L22 41L5 31.5V12.5Z" fill="none" stroke="#39ff88" strokeWidth="1.5" /><path d="M14 22H30M22 14V30" stroke="#22d3ee" strokeWidth="1.5" /><circle cx="14" cy="22" r="2.5" fill="#39ff88" /><circle cx="30" cy="22" r="2.5" fill="#39ff88" /><circle cx="22" cy="14" r="2.5" fill="#22d3ee" /><circle cx="22" cy="30" r="2.5" fill="#22d3ee" /></>),
  },
  {
    key: "fab", name: "Flesh and Blood", status: "planned",
    bg: "#1a1414", border: "#8c2a24", text: "#eee3dc", accent: "#ff8a7f",
    font: "font-display text-[24px]",
    emblem: (<><path d="M22 4L38 10V22C38 31 31 37 22 40C13 37 6 31 6 22V10Z" fill="#2a1f1f" stroke="#9aa3ab" strokeWidth="1.5" /><path d="M13 13L31 31M31 13L13 31" stroke="#d1392f" strokeWidth="2.5" /></>),
  },
  {
    key: "swu", name: "Star Wars: Unlimited", status: "planned",
    bg: "#070b1d", border: "#5cc8ff", text: "#e4f4ff", accent: "#ffc77a",
    font: "font-sans font-extrabold uppercase tracking-wider text-[20px]",
    emblem: (<><circle cx="22" cy="22" r="11" fill="#14305e" stroke="#5cc8ff" strokeWidth="1.5" /><ellipse cx="22" cy="22" rx="20" ry="6" fill="none" stroke="#ffb347" strokeWidth="1.5" transform="rotate(-20 22 22)" /><circle cx="37" cy="8" r="1.8" fill="#e4f4ff" /></>),
  },
  {
    key: "gundam", name: "Gundam Card Game", status: "planned",
    bg: "#2b2f36", border: "#f5c518", text: "#e9edf2", accent: "#f5c518",
    font: "font-sans font-extrabold uppercase tracking-wide text-[24px] [font-stretch:condensed]",
    emblem: (<><path d="M6 8L22 26L38 8" fill="none" stroke="#f5c518" strokeWidth="3" /><path d="M14 30H30L26 38H18Z" fill="#e9edf2" /><circle cx="22" cy="26" r="3" fill="#ff5a36" /></>),
  },
];

const CREST_PATHS = (
  <>
    <path d="M17 2L31 17L17 32L3 17Z" fill="none" stroke="#c9a24a" strokeWidth="1.5" />
    <path d="M17 8L25 17L17 26L9 17Z" fill="#2a1b3d" stroke="#c9a24a" />
    <circle cx="17" cy="17" r="2.5" fill="#e0c27a" />
  </>
);

function Crest({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true">
      {CREST_PATHS}
    </svg>
  );
}

/**
 * The portal's orbit: Magic at the top, then every other world clockwise in
 * card order. Built from WORLDS so the graphic and the cards stay in sync.
 */
const ORBIT_CENTER = 210;
const ORBIT_RADIUS = 180;
const PLANET_RADIUS = 24;
const ORBIT_PLANETS = [
  { key: "mtg", name: "Magic: The Gathering", bg: "#2a1b3d", border: "#c9a24a", emblem: CREST_PATHS, viewBox: 34 },
  ...WORLDS.map((w) => ({ key: w.key, name: w.name, bg: w.bg, border: w.border, emblem: w.emblem, viewBox: 44 })),
];

function PortalOrbit({ label }: { label: string }) {
  const emblemSize = PLANET_RADIUS * 1.25;
  return (
    <svg viewBox="0 0 420 420" role="img" aria-label={label} className="h-auto w-full max-w-[400px] flex-[0_1_400px]">
      <circle cx={ORBIT_CENTER} cy={ORBIT_CENTER} r={ORBIT_RADIUS} fill="none" stroke="#2c2c38" />
      <circle cx={ORBIT_CENTER} cy={ORBIT_CENTER} r="140" fill="none" stroke="#3a3a48" strokeDasharray="2 6" />
      <circle cx={ORBIT_CENTER} cy={ORBIT_CENTER} r="104" fill="#120f1a" stroke="#4a3f66" />
      <circle cx={ORBIT_CENTER} cy={ORBIT_CENTER} r="70" fill="none" stroke="#c9a24a" strokeOpacity="0.5" />
      <path d="M210 168L252 210L210 252L168 210Z" fill="#2a1b3d" stroke="#c9a24a" strokeWidth="2" />
      <circle cx={ORBIT_CENTER} cy={ORBIT_CENTER} r="7" fill="#e0c27a" />
      {ORBIT_PLANETS.map((planet, i) => {
        const angle = (i / ORBIT_PLANETS.length) * 2 * Math.PI;
        const cx = ORBIT_CENTER + ORBIT_RADIUS * Math.sin(angle);
        const cy = ORBIT_CENTER - ORBIT_RADIUS * Math.cos(angle);
        return (
          <g key={planet.key}>
            <title>{planet.name}</title>
            <circle cx={cx} cy={cy} r={PLANET_RADIUS} fill={planet.bg} stroke={planet.border} strokeWidth="2" />
            <svg
              x={cx - emblemSize / 2}
              y={cy - emblemSize / 2}
              width={emblemSize}
              height={emblemSize}
              viewBox={`0 0 ${planet.viewBox} ${planet.viewBox}`}
              aria-hidden="true"
            >
              {planet.emblem}
            </svg>
          </g>
        );
      })}
    </svg>
  );
}

export function HubPage() {
  const { t } = useTranslation("members");
  const navigate = useNavigate();
  const member = useMemberStore((s) => s.member);
  const { match, matchSummary, resumeMatch } = useResumables();
  const isManager = member?.role === "owner" || member?.role === "admin";
  const name = member?.displayName ?? "";

  return (
    <div style={SKY_STYLE} className="min-h-screen text-[#ecebf3]">
      <header className="border-b border-[#24242e]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-6 px-8 py-3.5">
          <Link to="/" className="flex items-center gap-3 text-[#ecebf3] no-underline">
            <Crest size={32} />
            <span className="font-display text-[19px] font-bold tracking-[0.2em]">COMMANDTABLE</span>
          </Link>
          <span className="flex-1" />
          {isManager && (
            <Link to="/admin" className="text-sm text-[#b9b6c9] hover:text-white">{t("admin.title")}</Link>
          )}
          <button
            type="button"
            onClick={() => void useCloudSyncStore.getState().signOut()}
            className="min-h-11 border border-[#2c2c38] bg-[#15151d] px-4 text-sm text-[#ecebf3] hover:border-white"
          >
            {t("hub.signOut")}
          </button>
        </div>
      </header>

      <section aria-labelledby="hub-hero" className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-10 px-8 pb-6 pt-12">
        <div className="min-w-[280px] flex-[1_1_480px]">
          <p className="mb-3 text-xs uppercase tracking-[0.25em] text-[#9d99b3]">{t("hub.welcome", { name })}</p>
          <h1 id="hub-hero" className="text-5xl font-bold leading-[1.02] tracking-tight min-[900px]:text-[64px]">
            {t("hub.headline1")}
            <br />
            {t("hub.headline2")}
          </h1>
          <p className="mb-7 mt-4 max-w-[520px] text-[17px] leading-normal text-[#c9c6d8]">{t("hub.lede")}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => navigate("/setup")} className="min-h-12 bg-white px-6 text-[15px] font-bold text-[#09090e] hover:bg-[#e6e4ef]">
              {t("hub.playMagic")}
            </button>
            <button type="button" onClick={() => navigate("/multiplayer")} className="min-h-12 border border-white px-6 text-[15px] font-semibold text-white hover:bg-white/10">
              {t("hub.privateRoom")}
            </button>
          </div>
        </div>
        <PortalOrbit label={t("hub.portalLabel")} />
      </section>

      <main className="mx-auto flex max-w-[1360px] flex-wrap items-start gap-8 px-8 pb-12 pt-4">
        <section aria-labelledby="worlds-h" className="min-w-0 flex-[999_1_600px]">
          <div className="mb-3.5 flex items-baseline justify-between">
            <h2 id="worlds-h" className="text-[22px] font-bold">{t("hub.chooseWorld")}</h2>
            <span className="text-sm text-[#9d99b3]">{t("hub.worldsStatus")}</span>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-4">
            <article className="flex min-h-[220px] items-center gap-6 border border-[#c9a24a] bg-[#2a1b3d] p-6 text-[#efe6d2] min-[620px]:col-span-2">
              <span className="hidden shrink-0 min-[520px]:block"><Crest size={96} /></span>
              <div className="min-w-0 flex-1">
                <span className="bg-[#c9a24a] px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.15em] text-[#1a1024]">{t("hub.openNow")}</span>
                <h3 className="mb-1.5 mt-3 font-display text-[26px]">Magic: The Gathering</h3>
                <p className="mb-4 text-[#d7cbe6]">{t("hub.mtgBlurb")}</p>
                <Link to="/mtg" className="inline-flex min-h-11 items-center bg-[#c9a24a] px-5 font-bold text-[#1a1024] no-underline hover:bg-[#e0c27a]">
                  {t("hub.openTable")}
                </Link>
              </div>
            </article>
            {WORLDS.map((world) => (
              <article
                key={world.key}
                style={{ background: world.bg, borderColor: world.border, color: world.text }}
                className="flex min-h-[220px] flex-col gap-2 border p-5"
              >
                <div className="flex items-center justify-between">
                  <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">{world.emblem}</svg>
                  <span style={{ borderColor: world.border, color: world.accent }} className="border px-2 py-0.5 text-[11px] uppercase tracking-wider">
                    {t(`hub.${world.status}`)}
                  </span>
                </div>
                <h3 style={{ color: world.key === "digimon" ? world.accent : undefined }} className={`mt-1.5 ${world.font}`}>{world.name}</h3>
                <p className="flex-1 opacity-85">{t(`hub.${world.key}`)}</p>
                {world.status === "preview" && (
                  <Link
                    to={`/${world.key}`}
                    style={{ background: world.accent, color: world.bg }}
                    className="inline-flex min-h-11 items-center justify-center px-4 font-bold no-underline hover:opacity-90"
                  >
                    {t("hub.openPreview")}
                  </Link>
                )}
              </article>
            ))}
          </div>
        </section>

        <aside aria-label={t("hub.yourTable")} className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
          <section aria-labelledby="resume-h" className="border border-[#c9a24a] bg-[#2a1b3d] p-5">
            <h2 id="resume-h" className="mb-2.5 text-xs uppercase tracking-[0.15em] text-[#e0c27a]">{t("hub.resume")}</h2>
            {match ? (
              <>
                <p className="text-[15px] font-semibold">
                  {matchSummary ? t("hub.resumeTurn", { turn: matchSummary.turn }) : "Magic: The Gathering"}
                </p>
                {matchSummary && (
                  <p className="mb-3.5 mt-1 text-sm text-[#d7cbe6]">{matchSummary.isYourTurn ? t("hub.yourTurn") : t("hub.theirTurn")}</p>
                )}
                <button type="button" onClick={resumeMatch} className="mt-2 min-h-11 w-full bg-[#c9a24a] font-bold text-[#1a1024] hover:bg-[#e0c27a]">
                  {t("hub.returnToTable")}
                </button>
              </>
            ) : (
              <p className="text-sm text-[#d7cbe6]">{t("hub.nothingToResume")}</p>
            )}
          </section>

          <HubSocial />

          {isManager && (
            <section aria-labelledby="owner-h" className="border border-dashed border-[#3a3a48] p-5">
              <h2 id="owner-h" className="mb-1 text-xs uppercase tracking-[0.15em] text-[#9d99b3]">{t("hub.ownerTools")}</h2>
              <p className="mb-3 text-sm text-[#b9b6c9]">{t("hub.ownerToolsBody")}</p>
              <Link to="/admin" className="inline-flex min-h-10 items-center border border-[#ecebf3] px-3.5 font-semibold text-[#ecebf3] no-underline hover:bg-white/10">
                {t("hub.manageMembers")}
              </Link>
            </section>
          )}
        </aside>
      </main>
    </div>
  );
}
