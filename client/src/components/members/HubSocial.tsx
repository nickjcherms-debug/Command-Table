import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useMemberPresence, type PresenceState } from "../../hooks/useMemberPresence";
import { loadMyCardReports, type MyCardReport } from "../../services/members/cardReports";
import {
  acceptFriend,
  loadDirectory,
  loadRecentMatches,
  removeFriend,
  requestFriend,
  type DirectoryEntry,
  type MatchRecordRow,
} from "../../services/members/social";
import { useMemberStore } from "../../stores/memberStore";
import { MemberCardDialog } from "./MemberCardDialog";

const ISSUE_URL = "https://github.com/nickjcherms-debug/Command-Table/issues/";

/** The hub's Friends, Recent matches and (once there are any) card report panels. */
export function HubSocial() {
  const { t } = useTranslation("members");
  const me = useMemberStore((s) => s.member);
  const presence = useMemberPresence();
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [matches, setMatches] = useState<MatchRecordRow[]>([]);
  const [reports, setReports] = useState<MyCardReport[]>([]);

  const [openCard, setOpenCard] = useState<DirectoryEntry | null>(null);

  const reload = useCallback(async () => {
    if (!me) return;
    // Best effort: a failed read leaves the panels empty rather than blocking the hub.
    const [dir, recent, mine] = await Promise.allSettled([
      loadDirectory(me.userId),
      loadRecentMatches(),
      loadMyCardReports(me.userId),
    ]);
    if (dir.status === "fulfilled") setDirectory(dir.value);
    if (recent.status === "fulfilled") setMatches(recent.value);
    if (mine.status === "fulfilled") setReports(mine.value);
  }, [me]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const act = (action: () => Promise<void>) => void action().then(reload, reload);
  const friends = directory.filter((d) => d.friend === "friend");
  const others = directory.filter((d) => d.friend !== "friend");
  const byPresence = (a: DirectoryEntry, b: DirectoryEntry) =>
    Number(presence.has(b.userId)) - Number(presence.has(a.userId));
  const onlineCount = friends.filter((f) => presence.has(f.userId)).length;

  const stateLabel = (state: PresenceState | undefined) =>
    state === "in_digimon_match" ? t("hub.inDigimonMatch") : state === "in_match" ? t("hub.inMatch") : state === "online" ? t("hub.online") : t("hub.offline");

  const row = (entry: DirectoryEntry) => {
    const state = presence.get(entry.userId);
    return (
      <li key={entry.userId} className="flex items-center gap-2.5 border-b border-[#22222b] py-2 last:border-b-0">
        <span
          aria-hidden="true"
          className={`h-2 w-2 shrink-0 rounded-full ${state ? "bg-[#7ee2a8]" : "border border-[#6d6a80]"}`}
        />
        <span className="min-w-0 flex-1">
          <button type="button" onClick={() => setOpenCard(entry)} aria-label={t("profile.viewCard", { name: entry.displayName })} className="block max-w-full truncate text-left font-medium underline-offset-4 hover:underline">
            {entry.displayName}
          </button>
          <span className="text-xs text-[#b9b6c9]">{stateLabel(state)}</span>
        </span>
        {entry.friend === "none" && (
          <button type="button" onClick={() => act(() => requestFriend(entry.userId))} className="min-h-9 border border-[#3a3a48] px-3 text-[13px]">
            {t("hub.addFriend")}
          </button>
        )}
        {entry.friend === "incoming" && (
          <button type="button" onClick={() => act(() => acceptFriend(entry.userId))} className="min-h-9 bg-white px-3 text-[13px] font-bold text-[#09090e]">
            {t("hub.accept")}
          </button>
        )}
        {entry.friend === "outgoing" && <span className="text-xs text-[#9d99b3]">{t("hub.requested")}</span>}
        {entry.friend === "friend" && (
          <button type="button" onClick={() => act(() => removeFriend(entry.userId))} className="min-h-9 px-2 text-[13px] text-[#9d99b3] hover:text-white">
            {t("hub.remove")}
          </button>
        )}
      </li>
    );
  };

  return (
    <>
      <section aria-labelledby="friends-h" className="border border-[#26262f] bg-[#121219] p-5">
        <h2 id="friends-h" className="mb-1.5 text-xs uppercase tracking-[0.15em] text-[#9d99b3]">
          {t("hub.friendsOnline", { count: onlineCount })}
        </h2>
        {friends.length === 0 ? (
          <p className="py-2 text-sm text-[#b9b6c9]">{t("hub.noFriends")}</p>
        ) : (
          <ul>{[...friends].sort(byPresence).map(row)}</ul>
        )}
        {others.length > 0 && (
          <>
            <h3 className="mb-1 mt-4 text-xs uppercase tracking-[0.15em] text-[#9d99b3]">{t("hub.otherMembers")}</h3>
            <ul>{[...others].sort(byPresence).map(row)}</ul>
          </>
        )}
      </section>

      <section aria-labelledby="history-h" className="border border-[#26262f] bg-[#121219] p-5">
        <h2 id="history-h" className="mb-1.5 text-xs uppercase tracking-[0.15em] text-[#9d99b3]">{t("hub.recentMatches")}</h2>
        {matches.length === 0 ? (
          <p className="py-2 text-sm text-[#b9b6c9]">{t("hub.noMatches")}</p>
        ) : (
          <ul className="text-[13px]">
            {matches.map((m) => (
              <li key={m.id} className="flex justify-between gap-3 border-b border-[#22222b] py-2 last:border-b-0">
                <span className="min-w-0 truncate">
                  {m.format} · {t("hub.vs", { names: m.opponents.join(", ") })}
                </span>
                <span className={m.outcome === "won" ? "font-bold text-[#7ee2a8]" : "text-[#b9b6c9]"}>{t(`hub.${m.outcome}`)}</span>
              </li>
            ))}
          </ul>
        )}
        <Link to="/profile" className="mt-2 inline-flex min-h-9 items-center text-[13px] text-[#b9b6c9] underline underline-offset-4 hover:text-white">
          {t("profile.allStats")}
        </Link>
      </section>

      {openCard && <MemberCardDialog userId={openCard.userId} name={openCard.displayName} onClose={() => setOpenCard(null)} />}

      {reports.length > 0 && (
        <section aria-labelledby="reports-h" className="border border-[#26262f] bg-[#121219] p-5">
          <h2 id="reports-h" className="mb-1.5 text-xs uppercase tracking-[0.15em] text-[#9d99b3]">{t("hub.cardReports")}</h2>
          <ul className="text-[13px]">
            {reports.map((r) => (
              <li key={r.id} className="border-b border-[#22222b] py-2 last:border-b-0">
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{r.card_name}</span>
                  <span className={r.status === "fixed" ? "font-bold text-[#7ee2a8]" : "text-[#b9b6c9]"}>
                    {t(`hub.report_${r.status}`)}
                  </span>
                </div>
                {r.status === "not_a_bug" && r.verdict && <p className="mt-0.5 text-xs text-[#9d99b3]">{r.verdict}</p>}
                {r.issue_number != null && (
                  <a href={`${ISSUE_URL}${r.issue_number}`} target="_blank" rel="noreferrer" className="text-xs text-[#9d99b3] underline hover:text-white">
                    {t("hub.reportIssue", { number: r.issue_number })}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
