import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { GameShell } from "../components/chrome/GameShell";
import { AvatarFace, ProfileDialog } from "../components/chrome/ProfileDialog";
import { WORLDS } from "../components/hub/hubWorlds";
import { AboutForm } from "../components/members/AboutForm";
import { isBundledDeck } from "../components/menu/deckHelpers";
import { getDeckMeta, listSavedDeckNames } from "../constants/storage";
import { gamesIn, libraryStats, winShare } from "../services/deckStats";
import { milestones, played, summarizeMatches, winRate, type Named, type Tally } from "../services/members/playerStats";
import { profileAvatarIdentity } from "../services/members/profile";
import { loadOwnProfile, type OwnProfile } from "../services/members/profileDetails";
import { loadRecentMatches, type MatchRecordRow } from "../services/members/social";
import { useMemberStore, type Member } from "../stores/memberStore";

/** PostgREST returns at most this many rows; far more than 90 days of play. */
const MAX_MATCHES = 1000;
const TOP = 5;

const PANEL = "stone-panel frame-corners flex flex-col gap-3 p-5";
const HEADING = "text-xs font-bold uppercase tracking-[0.18em] text-ember";
const percent = (share: number | null) => (share === null ? "—" : `${Math.round(share * 100)}%`);

/** The signed-in member's own page: who they are, and what their saved games say. */
export function ProfilePage() {
  const { t } = useTranslation("members");
  const member = useMemberStore((s) => s.member);
  return (
    <GameShell>
      <main className="arcane-backdrop flex-1 overflow-y-auto text-parchment">
        {member ? <Profile key={member.userId} member={member} /> : <p className="p-8">{t("profile.signedOut")}</p>}
      </main>
    </GameShell>
  );
}

function Profile({ member }: { member: Member }) {
  const { t, i18n } = useTranslation("members");
  const [own, setOwn] = useState<OwnProfile | null>(null);
  const [rows, setRows] = useState<MatchRecordRow[] | null>(null);
  const [ownFailed, setOwnFailed] = useState(false);
  const [rowsFailed, setRowsFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    loadOwnProfile(member.userId).then((loaded) => live && (loaded ? setOwn(loaded) : setOwnFailed(true)), () => live && setOwnFailed(true));
    loadRecentMatches(MAX_MATCHES).then((loaded) => live && setRows(loaded), () => live && setRowsFailed(true));
    return () => {
      live = false;
    };
  }, [member.userId]);

  const stats = useMemo(() => rows && summarizeMatches(rows), [rows]);
  const deckNames = useMemo(() => listSavedDeckNames().filter((name) => !isBundledDeck(name)), []);
  const decks = useMemo(() => libraryStats(deckNames, getDeckMeta), [deckNames]);
  const reached = stats && milestones(stats, { saved: deckNames.length, mostGames: decks?.mostPlayed ? gamesIn(decks.mostPlayed.record) : 0 });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center gap-5">
        <AvatarFace identity={profileAvatarIdentity(member.profile?.avatar ?? null)} label={member.displayName} size="lg" />
        <div className="min-w-0 flex-1 basis-48">
          <p className="eyebrow">{t("profile.eyebrow")}</p>
          <h1 className="ty-section mt-1 break-words">{member.displayName}</h1>
          <p className="text-sm text-rune">
            {[
              member.profile?.region,
              own && t("profile.joined", { date: new Date(own.joinedAt).toLocaleDateString(i18n.language, { month: "long", year: "numeric" }) }),
            ].filter(Boolean).join(" · ")}
          </p>
        </div>
        <button ref={editRef} type="button" onClick={() => setEditing(true)} className="min-h-11 rounded-lg border border-ember/60 px-4 font-semibold hover:bg-ember/10">
          {t("profile.edit")}
        </button>
      </header>

      <section aria-labelledby="profile-record" className={PANEL}>
        <h2 id="profile-record" className={HEADING}>{t("profile.record")}</h2>
        {!stats ? (
          <Waiting failed={rowsFailed} />
        ) : played(stats.total) === 0 ? (
          <p className="text-sm text-rune">{t("profile.noGames")}</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Fact label={t("profile.overall")} value={percent(winRate(stats.total))} detail={<TallyText tally={stats.total} />} />
              <Fact label={t("profile.vsPeople")} value={percent(winRate(stats.people))} detail={<TallyText tally={stats.people} />} />
              <Fact label={t("profile.vsAi")} value={percent(winRate(stats.ai))} detail={<TallyText tally={stats.ai} />} />
              <Fact label={t("profile.currentStreak")} value={String(stats.currentStreak)} />
              <Fact label={t("profile.bestStreak")} value={String(stats.bestStreak)} />
            </dl>
            <div className="grid items-start gap-5 md:grid-cols-3">
              <Breakdown title={t("profile.byGame")} entries={stats.games.map((g) => ({ ...g, name: WORLDS.find((world) => world.key === g.name)?.name ?? g.name }))} />
              <Breakdown title={t("profile.byFormat")} entries={stats.formats.slice(0, TOP)} />
              {stats.opponents.length > 0 && (
                <div className="flex flex-col gap-2">
                  <Breakdown title={t("profile.rivals")} entries={stats.opponents.slice(0, TOP)} />
                  {stats.toughest && <p className="text-sm">{t("profile.toughest", { name: stats.toughest.name })}</p>}
                  <p className="text-xs text-rune">{t("profile.rivalsNote")}</p>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section aria-labelledby="profile-about" className={PANEL}>
          <h2 id="profile-about" className={HEADING}>{t("profile.about")}</h2>
          {own?.details ? <AboutForm details={own.details} /> : own ? <p className="text-sm text-rune">{t("profile.notSetUp")}</p> : <Waiting failed={ownFailed} />}
        </section>

        <div className="flex flex-col gap-6">
          <section aria-labelledby="profile-decks" className={PANEL}>
            <h2 id="profile-decks" className={HEADING}>{t("profile.decks")}</h2>
            <dl className="grid grid-cols-2 gap-3">
              <Fact label={t("profile.mostPlayedDeck")} value={decks?.mostPlayed?.name ?? "—"} />
              <Fact label={t("profile.bestDeck")} value={decks?.best?.name ?? "—"} detail={decks?.best && percent(winShare(decks.best.record))} />
            </dl>
            <Link to="/my-decks" className="inline-flex min-h-11 items-center self-start text-ember underline underline-offset-4">{t("profile.openDecks")}</Link>
          </section>

          {reached && (
            <section aria-labelledby="profile-milestones" className={PANEL}>
              <h2 id="profile-milestones" className={HEADING}>{t("profile.milestones")}</h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {reached.map(({ key, progress, goal }) => {
                  const done = progress >= goal;
                  return (
                    <li key={key} className={`rounded-xl border px-3 py-2 text-sm ${done ? "border-ember bg-ember/15" : "border-rampart-edge bg-rampart/60"}`}>
                      <strong className="block">{t(`profile.milestone.${key}`)}</strong>
                      <span className="text-rune">{done ? t("profile.reached") : t("profile.progress", { progress, goal })}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-rune">{t("profile.milestonesNote")}</p>
            </section>
          )}
        </div>
      </div>
      {editing && <ProfileDialog member={member} onClose={() => setEditing(false)} returnFocusRef={editRef} />}
    </div>
  );
}

function Waiting({ failed }: { failed: boolean }) {
  const { t } = useTranslation("members");
  return failed ? (
    <p role="alert" className="text-sm text-rose-300">{t("profile.loadError")}</p>
  ) : (
    <p role="status" className="text-sm text-rune">{t("profile.loading")}</p>
  );
}

function TallyText({ tally }: { tally: Tally }) {
  const { t } = useTranslation("members");
  return t("profile.tally", { ...tally });
}

function Fact({ label, value, detail }: { label: string; value: string; detail?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-rampart-edge bg-rampart/60 px-3 py-2">
      <dt className="text-[11px] uppercase tracking-[0.14em] text-rune">{label}</dt>
      <dd>
        <span className="block break-words font-book text-2xl">{value}</span>
        {detail && <span className="block text-xs leading-snug tabular-nums text-rune">{detail}</span>}
      </dd>
    </div>
  );
}

function Breakdown({ title, entries }: { title: string; entries: Named[] }) {
  return (
    <table className="w-full text-sm">
      <caption className="pb-1 text-left text-rune">{title}</caption>
      <tbody>
        {entries.map(({ name, tally }) => (
          <tr key={name} className="border-t border-rampart-edge/60">
            <th scope="row" className="break-words py-1.5 pr-3 text-left font-normal">{name}</th>
            <td className="py-1.5 text-right tabular-nums"><TallyText tally={tally} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
