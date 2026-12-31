import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";

import { CollectorCrest } from "../components/brand/Emblems";
import { CardShopLink } from "../components/hub/CardShopLink";
import { SyncPrompt } from "../components/hub/SyncPrompt";
import { GameShell } from "../components/chrome/GameShell";
import { HubFeatures } from "../components/hub/HubFeatures";
import { GamesGlimpse, WorldFan } from "../components/hub/HubPreviews";
import { PUBLIC_WORLDS, WORLDS, type World } from "../components/hub/hubWorlds";
import { HubSocial } from "../components/members/HubSocial";
import { SETUP_FORMATS } from "../data/formatRegistry";
import { useResumables } from "../hooks/useResumables";
import { useMemberStore } from "../stores/memberStore";

/**
 * The hub: the site's front door for every game. Every world has its own tile,
 * all the same size and all in view, open games first. Magic opens its dashboard
 * at /mtg and each other game its own page. Each world keeps its own colour
 * inside its tile; the frame is stone and gold.
 */

const STATUS_CHIP: Record<World["status"], string> = {
  openNow: "bg-ember text-abyss border-ember",
  preview: "border-parchment/70 text-parchment",
  nextUp: "border-rune/50 text-rune",
  planned: "border-rune/50 text-rune",
};

const STATUS_RANK: Record<World["status"], number> = { openNow: 0, preview: 1, nextUp: 2, planned: 3 };

const isLive = (world: World) => world.status === "openNow" || world.status === "preview";

/** One game: its cards, status, blurb, the way in and where to buy its cards. */
function WorldTile({ world }: { world: World }) {
  const { t } = useTranslation("members");
  const action = t(world.status === "openNow" ? "hub.openTable" : "hub.openPreview");
  return (
    <li
      style={{ borderTopColor: world.accent, backgroundImage: `radial-gradient(ellipse at 50% 15%, color-mix(in srgb, ${world.accent} 18%, transparent), transparent 65%)` }}
      className="stone-panel flex w-full items-center gap-4 border-t-[3px] p-4 sm:w-[calc(50%-0.5rem)] sm:flex-col sm:items-stretch sm:p-5 lg:w-[calc(25%-0.75rem)]"
    >
      <WorldFan world={world} className="order-last w-[34%] shrink-0 sm:order-none sm:mx-auto sm:w-full sm:max-w-72 sm:py-2" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <span className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${STATUS_CHIP[world.status]}`}>{t(`hub.${world.status}`)}</span>
        <h3 style={{ color: world.accent }} className="font-display text-xl font-bold leading-tight">{world.name}</h3>
        <p className="text-[15px] leading-relaxed text-parchment/90">{t(world.key === "mtg" ? "hub.mtgBlurb" : `hub.${world.key}`)}</p>
        <div className="mt-auto flex w-full flex-col items-start gap-1.5 pt-2">
          {isLive(world) && (
            <Link
              to={`/${world.key}`}
              aria-label={`${action} — ${world.name}`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-ember px-5 text-center text-[15px] font-bold text-abyss no-underline hover:bg-ember-bright sm:w-full"
            >
              {action}
            </Link>
          )}
          <CardShopLink game={world.key} className="text-parchment decoration-ember/60" />
        </div>
      </div>
    </li>
  );
}

export function HubPage() {
  const { t } = useTranslation("members");
  const navigate = useNavigate();
  const member = useMemberStore((s) => s.member);
  const { match, matchSummary, resumeMatch } = useResumables();
  const isManager = member?.role === "owner" || member?.role === "admin";
  // Unfinished games stay visible to the people who build and test them.
  const worlds = [...(isManager ? WORLDS : PUBLIC_WORLDS)].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]);

  return (
    <GameShell current="games">
      <div className="relative flex-1 overflow-hidden text-parchment">
        <div aria-hidden="true" className="arcane-backdrop pointer-events-none absolute inset-x-0 top-0 h-[1100px]" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[1100px] bg-[radial-gradient(ellipse_at_65%_30%,rgb(109_63_192/0.28),transparent_60%)]" />

        <div className="relative flex flex-col gap-6 px-4 pb-20 pt-4 sm:gap-10 sm:px-[3vw] sm:pt-8">
          {match && (
            <section aria-labelledby="hub-continue" className="stone-panel frame-corners flex flex-wrap items-center gap-4 px-5 py-4">
              <CollectorCrest game="mtg" size={52} />
              <div className="min-w-0 flex-1 basis-48">
                <h2 id="hub-continue" className="text-xs font-bold uppercase tracking-[0.18em] text-ember">{t("hub.continueTitle")}</h2>
                <p className="mt-1 text-[15px] font-semibold">
                  {matchSummary ? t("hub.resumeTurn", { turn: matchSummary.turn }) : "Magic: The Gathering"}
                  {matchSummary && <span className="font-normal text-rune"> · {matchSummary.isYourTurn ? t("hub.yourTurn") : t("hub.theirTurn")}</span>}
                </p>
              </div>
              <button type="button" onClick={resumeMatch} className="min-h-11 rounded-lg max-sm:w-full bg-ember px-5 font-bold text-abyss hover:bg-ember-bright">
                {t("hub.returnToTable")}
              </button>
            </section>
          )}

          <section aria-labelledby="hub-hero" className="grid items-center gap-8 pt-2 lg:grid-cols-[1fr_1.1fr]">
            <div className="flex flex-col items-start gap-5">
              {member && <p className="text-sm text-rune">{t("hub.welcome", { name: member.displayName })}</p>}
              <p className="eyebrow">{t("hub.landing.eyebrow")}</p>
              <h1 id="hub-hero" className="ty-hero max-sm:!text-4xl">
                {t("hub.landing.title")} <em className="accent-word">{t("hub.landing.accent")}</em>
              </h1>
              <p className="max-w-[34rem] text-[18px] leading-relaxed text-rune">{t("hub.landing.lede")}</p>
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => document.getElementById("worlds-h")?.scrollIntoView()} className="min-h-12 rounded-lg bg-ember px-6 text-[15px] font-bold text-abyss shadow-[0_8px_24px_rgb(233_196_106/0.25)] hover:bg-ember-bright">
                  {t("hub.chooseWorld")}
                </button>
                <button type="button" onClick={() => navigate("/multiplayer")} className="min-h-12 rounded-lg border border-ember/60 bg-rampart/60 px-6 text-[15px] font-semibold text-parchment hover:bg-ember/10">
                  {t("hub.landing.playOnline")}
                </button>
              </div>
              <ul aria-label={t("hub.landing.statsLabel")} className="mt-2 hidden sm:grid w-full max-w-[34rem] grid-cols-2 gap-3 sm:grid-cols-4">
                {[t("hub.landing.stats.games", { count: worlds.length }), t("hub.landing.stats.formats", { count: SETUP_FORMATS.length }), t("hub.landing.stats.rivals"), t("hub.landing.stats.levels")].map((stat) => (
                  <li key={stat} className="frame-corners rounded-lg border border-rampart-edge bg-rampart/50 px-3 py-2 text-center text-[13px] text-parchment">{stat}</li>
                ))}
              </ul>
            </div>
            <div className="hidden min-w-0 lg:block"><GamesGlimpse /></div>
          </section>

          <section aria-labelledby="worlds-h" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="worlds-h" className="scroll-mt-24 ty-section !text-3xl">{t("hub.chooseWorld")}</h2>
              <span className="text-sm text-rune">{t("hub.worldsStatus", {
                open: worlds.filter((world) => world.status === "openNow").length,
                preview: worlds.filter((world) => world.status === "preview").length,
              })}</span>
            </div>
            <ul aria-labelledby="worlds-h" className="flex flex-wrap justify-center gap-4">
              {worlds.map((world) => <WorldTile key={world.key} world={world} />)}
            </ul>
          </section>

          {/* After the games: a new visitor sees what the site is before being asked to sign in. */}
          <SyncPrompt />

          <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
            {/* Friends and match history belong to an account. */}
            {member && <HubSocial />}
            {isManager && (
              <section aria-labelledby="owner-h" className="rounded-xl border-2 border-dashed border-ember/40 p-5">
                <h2 id="owner-h" className="mb-1 text-xs uppercase tracking-[0.15em] text-rune">{t("hub.ownerTools")}</h2>
                <p className="mb-3 text-sm text-parchment/85">{t("hub.ownerToolsBody")}</p>
                <Link to="/admin" className="inline-flex min-h-11 items-center rounded-md border-2 border-parchment/70 px-3.5 font-semibold text-parchment no-underline hover:bg-white/5">
                  {t("hub.manageMembers")}
                </Link>
              </section>
            )}
          </div>

          <HubFeatures />
        </div>
      </div>
    </GameShell>
  );
}
