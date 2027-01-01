import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { PROFILES_NOT_SET_UP } from "../../services/members/profile";
import { saveProfileDetails, VISIBILITIES, type ProfileDetails, type ProfileVisibility } from "../../services/members/profileDetails";
import { PUBLIC_WORLDS, type World } from "../hub/hubWorlds";

const BIO_MAX = 200;
const CARD_MAX = 200;
const FIELD = "min-h-11 w-full rounded-lg border border-rampart-edge bg-abyss/70 px-3 py-2 text-parchment focus:border-ember focus:outline-none";

/** Edits what the member's card says about them, and who may open it. */
export function AboutForm({ details }: { details: ProfileDetails }) {
  const { t } = useTranslation("members");
  const [form, setForm] = useState(details);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error" | "notSetUp">("idle");
  const change = (patch: Partial<ProfileDetails>) => {
    setForm((current) => ({ ...current, ...patch }));
    setStatus("idle");
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setStatus("saving");
    try {
      await saveProfileDetails(form);
      setStatus("saved");
    } catch (error) {
      setStatus(error instanceof Error && error.message === PROFILES_NOT_SET_UP ? "notSetUp" : "error");
    }
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3 text-sm">
      <label className="flex flex-col gap-1">
        {t("profile.bio")}
        <textarea className={FIELD} rows={3} maxLength={BIO_MAX} value={form.bio ?? ""} onChange={(e) => change({ bio: e.target.value || null })} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          {t("profile.favoriteGame")}
          <select className={FIELD} value={form.favoriteGame ?? ""} onChange={(e) => change({ favoriteGame: (e.target.value || null) as World["key"] | null })}>
            <option value="">{t("profile.none")}</option>
            {PUBLIC_WORLDS.map((world) => <option key={world.key} value={world.key}>{world.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {t("profile.favoriteCard")}
          <input className={FIELD} maxLength={CARD_MAX} value={form.favoriteCard ?? ""} onChange={(e) => change({ favoriteCard: e.target.value || null })} />
        </label>
      </div>
      <label className="flex flex-col gap-1">
        {t("profile.visibility")}
        <select className={FIELD} value={form.visibility} onChange={(e) => change({ visibility: e.target.value as ProfileVisibility })}>
          {VISIBILITIES.map((value) => <option key={value} value={value}>{t(`profile.visibleTo.${value}`)}</option>)}
        </select>
        <span className="text-rune">{t("profile.visibilityHint")}</span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={status === "saving"} className="min-h-11 rounded-lg bg-ember px-5 font-bold text-abyss hover:bg-ember-bright disabled:opacity-60">
          {t("profile.save")}
        </button>
        <span role="status">{status === "saved" && t("profile.saved")}</span>
        {(status === "error" || status === "notSetUp") && (
          <span role="alert" className="text-rose-300">{t(status === "error" ? "profile.saveError" : "profile.notSetUp")}</span>
        )}
      </div>
    </form>
  );
}
