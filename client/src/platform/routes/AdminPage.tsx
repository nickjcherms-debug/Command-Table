import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import {
  AdminError,
  cancelInvite,
  inviteMember,
  loadMembersAndInvites,
  revokeMember,
  setMemberRole,
  setMemberStatus,
  type InviteRow,
  type MemberRow,
} from "../../services/members/admin";
import { useMemberStore } from "../../stores/memberStore";

/** Owner/admin page: invite friends, disable, re-enable, promote, revoke. */
export function AdminPage() {
  const { t, i18n } = useTranslation("members");
  const me = useMemberStore((s) => s.member);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"player" | "admin">("player");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language);
  const describe = (e: unknown) =>
    e instanceof AdminError && e.code
      ? t(`admin.errors.${e.code}`)
      : t("admin.errors.generic", { message: e instanceof Error ? e.message : String(e) });

  const reload = useCallback(async () => {
    try {
      const data = await loadMembersAndInvites();
      setMembers(data.members);
      setInvites(data.invites);
    } catch (e) {
      setError(describe(e));
    }
    // `describe` only reads the translator, which is stable per language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const act = async (action: () => Promise<void>, done?: string) => {
    setError(null);
    setNotice(null);
    try {
      await action();
      if (done) setNotice(done);
      await reload();
    } catch (e) {
      setError(describe(e));
    }
  };

  const submitInvite = (event: FormEvent) => {
    event.preventDefault();
    const target = email.trim().toLowerCase();
    void act(() => inviteMember(target, role), t("admin.inviteCreated", { email: target })).then(() => setEmail(""));
  };

  if (!me || (me.role !== "owner" && me.role !== "admin")) {
    return <p className="p-8 text-[#c9c6d8]">{t("admin.notAllowed")}</p>;
  }

  const roleLabel = (r: MemberRow["role"]) =>
    r === "owner" ? t("admin.roleOwner") : r === "admin" ? t("admin.roleAdmin") : t("admin.rolePlayer");
  // Mirrors can_manage() in platform.sql; the database enforces it regardless.
  const canManage = (m: MemberRow) =>
    m.user_id !== me.userId && m.role !== "owner" && (me.role === "owner" || m.role === "player");

  return (
    <main className="mx-auto max-w-4xl px-6 py-8 text-[#ecebf3]">
      <Link to="/" className="flex items-center gap-2 text-sm text-[#b9b6c9] no-underline hover:text-white">
        <img src="/logo_only.webp" alt="" aria-hidden="true" className="h-8 w-8" />← COMMANDTABLE
      </Link>
      <h1 className="mt-4 text-3xl font-bold">{t("admin.title")}</h1>
      <p className="mt-1 text-sm text-[#9d99b3]">{t("admin.subtitle")}</p>

      {notice && <p role="status" className="mt-4 border border-[#2e6b4c] bg-[#0b1f17] p-3 text-sm">{notice}</p>}
      {error && <p role="alert" className="mt-4 border border-[#8c2a24] bg-[#1a1414] p-3 text-sm text-[#ffc2bb]">{error}</p>}

      <section aria-labelledby="invite-h" className="mt-8 border border-[#26262f] bg-[#121219] p-5">
        <h2 id="invite-h" className="text-lg font-bold">{t("admin.inviteHeading")}</h2>
        <form onSubmit={submitInvite} className="mt-3 flex flex-wrap items-end gap-3">
          <label className="flex min-w-[260px] flex-1 flex-col gap-1 text-sm text-[#b9b6c9]">
            {t("admin.emailLabel")}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-11 border border-[#3a3a48] bg-[#09090e] px-3 text-[#ecebf3]"
            />
          </label>
          {me.role === "owner" && (
            <label className="flex flex-col gap-1 text-sm text-[#b9b6c9]">
              {t("admin.roleLabel")}
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as "player" | "admin")}
                className="min-h-11 border border-[#3a3a48] bg-[#09090e] px-3 text-[#ecebf3]"
              >
                <option value="player">{t("admin.rolePlayer")}</option>
                <option value="admin">{t("admin.roleAdmin")}</option>
              </select>
            </label>
          )}
          <button type="submit" className="min-h-11 bg-white px-5 font-bold text-[#09090e]">
            {t("admin.sendInvite")}
          </button>
        </form>
      </section>

      <section aria-labelledby="pending-h" className="mt-6 border border-[#26262f] bg-[#121219] p-5">
        <h2 id="pending-h" className="text-lg font-bold">{t("admin.pendingHeading")}</h2>
        {invites.length === 0 ? (
          <p className="mt-2 text-sm text-[#9d99b3]">{t("admin.noPending")}</p>
        ) : (
          <ul className="mt-2 divide-y divide-[#22222b]">
            {invites.map((invite) => (
              <li key={invite.email} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span>
                  {invite.email} · {roleLabel(invite.role)}
                  {invite.expires_at && (
                    <span className="ml-2 text-sm text-[#9d99b3]">{t("admin.expires", { date: date(invite.expires_at) })}</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => void act(() => cancelInvite(invite.email))}
                  className="min-h-10 border border-[#3a3a48] px-3 text-sm text-[#c9c6d8]"
                >
                  {t("admin.cancel")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="members-h" className="mt-6 border border-[#26262f] bg-[#121219] p-5">
        <h2 id="members-h" className="text-lg font-bold">{t("admin.membersHeading")}</h2>
        <ul className="mt-2 divide-y divide-[#22222b]">
          {members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-[220px] flex-1">
                <span className="block font-semibold">{m.display_name}</span>
                <span className="text-sm text-[#9d99b3]">
                  {m.email} · {roleLabel(m.role)} ·{" "}
                  {m.status === "active" ? t("admin.statusActive") : t("admin.statusDisabled")} ·{" "}
                  {m.last_seen_at ? t("admin.lastSeen", { date: date(m.last_seen_at) }) : t("admin.neverSeen")}
                </span>
              </span>
              {canManage(m) && (
                <span className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void act(() => setMemberStatus(m.user_id, m.status === "active" ? "disabled" : "active"))}
                    className="min-h-10 border border-[#3a3a48] px-3 text-sm"
                  >
                    {m.status === "active" ? t("admin.disable") : t("admin.enable")}
                  </button>
                  {me.role === "owner" && (
                    <button
                      type="button"
                      onClick={() => void act(() => setMemberRole(m.user_id, m.role === "admin" ? "player" : "admin"))}
                      className="min-h-10 border border-[#3a3a48] px-3 text-sm"
                    >
                      {m.role === "admin" ? t("admin.makePlayer") : t("admin.makeAdmin")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(t("admin.confirmRevoke", { name: m.display_name }))) {
                        void act(() => revokeMember(m.user_id));
                      }
                    }}
                    className="min-h-10 border border-[#8c2a24] px-3 text-sm text-[#ffc2bb]"
                  >
                    {t("admin.revoke")}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
