import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";

import { CommandTableLogo, GameEmblem, type EmblemGame } from "../components/brand/Emblems";
import { HubSocial } from "../components/members/HubSocial";
import { useResumables } from "../hooks/useResumables";
import { useCloudSyncStore } from "../stores/cloudSyncStore";
import { useMemberStore } from "../stores/memberStore";

/**
 * The hub: the site's front door for every game, drawn as a games table. A
 * walnut room, a felt table in the hero with one card per game fanned across
 * it, and a felt play mat for each game below. Magic opens its existing
 * dashboard at /mtg; each other game opens its own page.
 */

type WorldKey = EmblemGame;

interface World {
  key: WorldKey;
  name: string; // proper noun, not translated
  status: "openNow" | "preview" | "nextUp" | "planned";
  /** The game's own felt colour, and its lighter trim. */
  felt: string;
  trim: string;
}

const ALL_WORLDS: World[] = [
  { key: "mtg", name: "Magic: The Gathering", status: "openNow", felt: "#3a2350", trim: "#c9a3e8" },
  { key: "lorcana", name: "Disney Lorcana", status: "preview", felt: "#1c2a5e", trim: "#f3d993" },
  { key: "onepiece", name: "One Piece", status: "preview", felt: "#155e6e", trim: "#ffd8c4" },
  { key: "digimon", name: "DIGIMON_", status: "openNow", felt: "#0d2a1e", trim: "#39ff88" },
  { key: "fab", name: "Flesh and Blood", status: "preview", felt: "#4a1a18", trim: "#ff8a7f" },
  { key: "swu", name: "Star Wars: Unlimited", status: "preview", felt: "#0c1438", trim: "#8fd6ff" },
  { key: "gundam", name: "Gundam Card Game", status: "preview", felt: "#2b3038", trim: "#f5c518" },
];

/** Fine noise, used as a felt and paper texture over flat colour. */
const NOISE = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.22 0"/></filter><rect width="160" height="160" filter="url(#n)"/></svg>',
)}")`;

/** Walnut: dark wood with long grain lines. */
const WOOD: CSSProperties = {
  backgroundColor: "#2b1a0f",
  backgroundImage: [
    NOISE,
    "repeating-linear-gradient(92deg, transparent 0 22px, rgba(0,0,0,0.13) 22px 23px, transparent 23px 61px, rgba(255,220,170,0.05) 61px 62px)",
    "radial-gradient(ellipse at 50% 0%, #4a2e18 0%, transparent 70%)",
  ].join(", "),
};

const PLANK: CSSProperties = {
  backgroundColor: "#5a3820",
  backgroundImage: [NOISE, "repeating-linear-gradient(90deg, transparent 0 40px, rgba(0,0,0,0.12) 40px 41px)", "linear-gradient(#6b4426, #452a16)"].join(", "),
};

const felt = (color: string): CSSProperties => ({
  backgroundColor: color,
  backgroundImage: [NOISE, `radial-gradient(ellipse at 40% 30%, rgba(255,255,255,0.12), transparent 65%)`].join(", "),
});

const PARCHMENT: CSSProperties = {
  backgroundColor: "#f1e4c4",
  backgroundImage: [NOISE, "radial-gradient(ellipse at 30% 20%, #fbf3df, transparent 70%)"].join(", "),
};

/** The hero's fan of cards: one per game, each showing its emblem. */
function CardFan({ label }: { label: string }) {
  const spread = 13;
  const middle = (ALL_WORLDS.length - 1) / 2;
  return (
    <div role="img" aria-label={label} className="relative mx-auto h-[230px] w-full max-w-[520px] flex-[0_1_520px] origin-bottom scale-[0.7] sm:h-[300px] sm:scale-100">
      {ALL_WORLDS.map((world, i) => (
        <div
          key={world.key}
          style={{
            ...felt(world.felt),
            transform: `translateX(-50%) rotate(${(i - middle) * spread}deg) translateY(var(--lift, 0px))`,
            transformOrigin: "50% 140%",
          }}
          className="group absolute bottom-6 left-1/2 flex h-[176px] w-[122px] items-center justify-center rounded-[12px] border-[5px] border-[#f1e4c4] shadow-[0_10px_18px_rgba(0,0,0,0.45)] motion-safe:transition-transform motion-safe:duration-200 hover:z-10 hover:[--lift:-22px]"
        >
          <span className="absolute inset-1.5 rounded-[7px] border border-dashed" style={{ borderColor: `${world.trim}88` }} />
          {/* The corner index stays visible where the next card overlaps. */}
          <GameEmblem game={world.key} size={34} className="absolute left-1.5 top-1.5" />
          <GameEmblem game={world.key} size={84} className="motion-safe:transition-transform motion-safe:duration-200 group-hover:scale-110" />
        </div>
      ))}
    </div>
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
    <div style={WOOD} className="min-h-screen text-[#f6ecd4]">
      <header style={PLANK} className="border-b-[3px] border-[#d4a64a] shadow-[0_4px_12px_rgba(0,0,0,0.5)]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-6 px-6 py-3 sm:px-8">
          <Link to="/" aria-label="CommandTable" className="no-underline">
            <CommandTableLogo size={52} />
          </Link>
          <span className="flex-1" />
          {isManager && (
            <Link to="/admin" className="text-sm text-[#f1d9a8] underline-offset-4 hover:underline">{t("admin.title")}</Link>
          )}
          <button
            type="button"
            onClick={() => void useCloudSyncStore.getState().signOut()}
            className="min-h-11 rounded-md border-2 border-[#d4a64a] bg-[#2b1a0f]/60 px-4 text-sm font-semibold text-[#f6ecd4] hover:bg-[#2b1a0f]"
          >
            {t("hub.signOut")}
          </button>
        </div>
      </header>

      <section aria-labelledby="hub-hero" className="mx-auto max-w-[1360px] px-4 pt-8 sm:px-8">
        <div
          style={felt("#17573a")}
          className="flex flex-wrap overflow-hidden items-center gap-6 rounded-[36px] border-[12px] border-[#6b4426] px-6 py-8 shadow-[inset_0_0_60px_rgba(0,0,0,0.55),0_14px_30px_rgba(0,0,0,0.5)] outline outline-2 -outline-offset-[18px] outline-dashed outline-[#d4a64a]/50 sm:px-10"
        >
          <div className="min-w-[260px] flex-[1_1_440px]">
            <p className="mb-3 text-xs uppercase tracking-[0.25em] text-[#e2c98e]">{t("hub.welcome", { name })}</p>
            <h1 id="hub-hero" className="font-['Cormorant_Garamond'] text-5xl font-bold leading-[0.98] text-[#fbf3df] [text-shadow:0_3px_0_#0b2a1b] min-[900px]:text-[68px]">
              {t("hub.headline1")}
              <br />
              <span className="text-[#f0d38a]">{t("hub.headline2")}</span>
            </h1>
            <p className="mb-7 mt-4 max-w-[520px] text-[17px] leading-normal text-[#e6ecdf]">{t("hub.lede")}</p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate("/setup")}
                className="min-h-12 rounded-lg border-2 border-[#2a1a0e] bg-[#e2b85e] px-6 text-[15px] font-bold text-[#2a1a0e] shadow-[0_4px_0_#2a1a0e] hover:bg-[#f0d38a] active:translate-y-[2px] active:shadow-[0_2px_0_#2a1a0e]"
              >
                {t("hub.playMagic")}
              </button>
              <button
                type="button"
                onClick={() => navigate("/multiplayer")}
                className="min-h-12 rounded-lg border-2 border-[#f1e4c4] px-6 text-[15px] font-semibold text-[#f6ecd4] hover:bg-white/10"
              >
                {t("hub.privateRoom")}
              </button>
            </div>
          </div>
          <CardFan label={t("hub.portalLabel")} />
        </div>
      </section>

      <main className="mx-auto flex max-w-[1360px] flex-wrap items-start gap-8 px-4 pb-14 pt-10 sm:px-8">
        <section aria-labelledby="worlds-h" className="min-w-0 flex-[999_1_600px]">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="worlds-h" className="font-['Cormorant_Garamond'] text-[32px] font-bold text-[#fbf3df]">{t("hub.chooseWorld")}</h2>
            <span className="text-sm text-[#d9c29a]">{t("hub.worldsStatus")}</span>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-6 pt-6">
            {ALL_WORLDS.map((world) => (
              <article
                key={world.key}
                style={{ ...felt(world.felt), color: "#f6ecd4" }}
                className="relative flex min-h-[250px] flex-col gap-2 rounded-[22px] border-[7px] border-[#6b4426] px-5 pb-5 pt-12 shadow-[inset_0_0_30px_rgba(0,0,0,0.45),0_10px_20px_rgba(0,0,0,0.45)] motion-safe:transition-transform motion-safe:duration-200 hover:-translate-y-1"
              >
                <GameEmblem game={world.key} size={84} className="absolute -top-10 left-4 drop-shadow-[0_6px_8px_rgba(0,0,0,0.5)]" />
                <span
                  style={PARCHMENT}
                  className="absolute right-4 top-3 rounded-sm border border-[#2a1a0e] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#2a1a0e] shadow-[0_2px_0_rgba(0,0,0,0.35)]"
                >
                  {t(`hub.${world.status}`)}
                </span>
                <h3 style={{ color: world.trim }} className="mt-1.5 font-['Cormorant_Garamond'] text-[28px] font-bold leading-tight [text-shadow:0_2px_0_rgba(0,0,0,0.45)]">
                  {world.name}
                </h3>
                <p className="flex-1 text-[15px] text-[#ece3cf]">{t(world.key === "mtg" ? "hub.mtgBlurb" : `hub.${world.key}`)}</p>
                {(world.status === "openNow" || world.status === "preview") && (
                  <Link
                    to={`/${world.key}`}
                    aria-label={`${t(world.status === "openNow" ? "hub.openTable" : "hub.openPreview")} — ${world.name}`}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border-2 border-[#2a1a0e] bg-[#e2b85e] px-4 font-bold text-[#2a1a0e] no-underline shadow-[0_3px_0_#2a1a0e] hover:bg-[#f0d38a]"
                  >
                    {t(world.status === "openNow" ? "hub.openTable" : "hub.openPreview")}
                  </Link>
                )}
              </article>
            ))}
          </div>
        </section>

        <aside aria-label={t("hub.yourTable")} className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <section aria-labelledby="resume-h" style={PARCHMENT} className="relative rotate-[-0.6deg] rounded-sm p-5 text-[#2a1a0e] shadow-[0_8px_16px_rgba(0,0,0,0.45)]">
            <span aria-hidden="true" className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-[#2a1a0e] bg-[#c2402f]" />
            <h2 id="resume-h" className="mb-2.5 text-xs font-bold uppercase tracking-[0.15em] text-[#7a4a1c]">{t("hub.resume")}</h2>
            {match ? (
              <>
                <p className="text-[15px] font-semibold">
                  {matchSummary ? t("hub.resumeTurn", { turn: matchSummary.turn }) : "Magic: The Gathering"}
                </p>
                {matchSummary && <p className="mb-3.5 mt-1 text-sm text-[#5a4026]">{matchSummary.isYourTurn ? t("hub.yourTurn") : t("hub.theirTurn")}</p>}
                <button type="button" onClick={resumeMatch} className="mt-2 min-h-11 w-full rounded-lg border-2 border-[#2a1a0e] bg-[#e2b85e] font-bold text-[#2a1a0e] hover:bg-[#f0d38a]">
                  {t("hub.returnToTable")}
                </button>
              </>
            ) : (
              <p className="text-sm text-[#5a4026]">{t("hub.nothingToResume")}</p>
            )}
          </section>

          <HubSocial />

          {isManager && (
            <section aria-labelledby="owner-h" className="rounded-lg border-2 border-dashed border-[#d4a64a]/60 p-5">
              <h2 id="owner-h" className="mb-1 text-xs uppercase tracking-[0.15em] text-[#e2c98e]">{t("hub.ownerTools")}</h2>
              <p className="mb-3 text-sm text-[#e6d8bc]">{t("hub.ownerToolsBody")}</p>
              <Link to="/admin" className="inline-flex min-h-10 items-center rounded-md border-2 border-[#f1e4c4] px-3.5 font-semibold text-[#f6ecd4] no-underline hover:bg-white/10">
                {t("hub.manageMembers")}
              </Link>
            </section>
          )}
        </aside>
      </main>
    </div>
  );
}
