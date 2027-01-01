import { useEffect, useMemo, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { usePlayerAvatarImage } from "../../hooks/usePlayerAvatarImage";
import { SEAT_COLORS } from "../../hooks/useSeatColor";
import { getCardNames } from "../../services/cardNames";
import { searchNames } from "../../services/cardNameSearch";
import {
  avatarFileProblem,
  AVATAR_MIME_TYPES,
  profileAvatarIdentity,
  PROFILES_NOT_SET_UP,
  removeAvatarUpload,
  saveProfile,
  uploadAvatar,
} from "../../services/members/profile";
import { CURATED_AVATAR_CARDS, type PlayerAvatarIdentity } from "../../services/playerAvatars";
import {
  EMPTY_PROFILE,
  useMemberStore,
  type Member,
  type ProfileAvatar,
} from "../../stores/memberStore";
import { ModalPanelShell } from "../ui/ModalPanelShell";

type AvatarTab = "default" | "curated" | "search" | "upload";

const MAX_SUGGESTIONS = 8;
const NAME_MAX = 40;
const REGION_MAX = 60;

const FIELD =
  "w-full rounded-[10px] border border-white/12 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-300/60 focus:outline-none";
const LABEL = "text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-slate-400";
const BUTTON =
  "rounded-[10px] border border-white/12 bg-white/5 px-3 py-2 text-sm text-slate-200 transition-colors hover:border-white/24 hover:bg-white/10 disabled:opacity-50";

function initialTab(avatar: ProfileAvatar | null): AvatarTab {
  if (!avatar) return "default";
  if (avatar.kind === "upload") return "upload";
  return CURATED_AVATAR_CARDS.includes(avatar.cardName) ? "curated" : "search";
}

export function AvatarFace({ identity, label, size }: { identity: PlayerAvatarIdentity | null; label: string; size: "sm" | "lg" }) {
  const image = usePlayerAvatarImage(identity);
  const box = size === "lg" ? "h-20 w-20 text-2xl" : "h-12 w-12 text-base";
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white/15 bg-slate-800 font-bold text-slate-300 ${box}`}>
      {image.src ? (
        <img
          src={image.src}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
          onError={() => image.advanceFailedSource(image.src as string)}
        />
      ) : (
        label.charAt(0).toUpperCase()
      )}
    </span>
  );
}

/**
 * Edits the signed-in member's profile: display name, avatar (game default,
 * curated card art, any card's art, or an uploaded image), seat colour and
 * region. The avatar and colour show on the member's own player bar.
 */
export function ProfileDialog({
  member,
  onClose,
  returnFocusRef,
}: {
  member: Member;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation("settings");
  const applyProfile = useMemberStore((s) => s.applyProfile);
  const saved = member.profile ?? EMPTY_PROFILE;

  const [displayName, setDisplayName] = useState(member.displayName);
  const [tab, setTab] = useState<AvatarTab>(() => initialTab(saved.avatar));
  const [cardName, setCardName] = useState(saved.avatar?.kind === "card" ? saved.avatar.cardName : "");
  const [query, setQuery] = useState("");
  const [allNames, setAllNames] = useState<readonly string[]>([]);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [seatColor, setSeatColor] = useState<string | null>(saved.seatColor);
  const [region, setRegion] = useState(saved.region ?? "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (tab !== "search" || allNames.length > 0) return;
    let live = true;
    void getCardNames().then((names) => {
      if (live) setAllNames(names);
    });
    return () => {
      live = false;
    };
  }, [tab, allNames.length]);

  useEffect(() => {
    if (!uploadFile) {
      setUploadPreview(null);
      return;
    }
    const url = URL.createObjectURL(uploadFile);
    setUploadPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [uploadFile]);

  const suggestions = useMemo(
    () => (query.trim().length >= 2 ? searchNames(allNames, query.trim(), MAX_SUGGESTIONS) : []),
    [allNames, query],
  );

  // What the avatar will be if saved now. An upload not yet sent previews from the local file.
  const keptUpload = saved.avatar?.kind === "upload" ? saved.avatar : null;
  const pendingAvatar: ProfileAvatar | null =
    tab === "default"
      ? null
      : tab === "upload"
        ? keptUpload
        : cardName
          ? { kind: "card", cardName }
          : null;
  const previewIdentity: PlayerAvatarIdentity | null =
    tab === "upload" && uploadPreview
      ? { kind: "external", url: uploadPreview }
      : profileAvatarIdentity(pendingAvatar);

  const nameValid = displayName.trim().length > 0;
  const avatarReady =
    tab === "default" || (tab === "upload" ? Boolean(uploadFile || keptUpload) : Boolean(cardName));

  const chooseFile = (file: File | undefined) => {
    setFileError(null);
    if (!file) return;
    const problem = avatarFileProblem(file);
    if (problem) {
      setUploadFile(null);
      setFileError(t(problem === "type" ? "profile.uploadErrorType" : "profile.uploadErrorSize"));
      return;
    }
    setUploadFile(file);
  };

  const save = async () => {
    if (!nameValid || !avatarReady) return;
    setSaving(true);
    setSaveError(null);
    try {
      const avatar: ProfileAvatar | null =
        tab === "upload" && uploadFile
          ? { kind: "upload", path: await uploadAvatar(member.userId, uploadFile) }
          : pendingAvatar;
      const profile = {
        avatar,
        seatColor,
        region: region.trim() ? region.trim().slice(0, REGION_MAX) : null,
      };
      const name = displayName.trim().slice(0, NAME_MAX);
      await saveProfile(name, profile);
      // The previous upload is no longer shown anywhere once the new profile is saved.
      if (keptUpload && (avatar?.kind !== "upload" || avatar.path !== keptUpload.path)) {
        void removeAvatarUpload(keptUpload.path);
      }
      applyProfile(name, profile);
      onClose();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setSaveError(message === PROFILES_NOT_SET_UP ? t("profile.notSetUp") : t("profile.saveError", { message }));
    } finally {
      setSaving(false);
    }
  };

  const tabs: { id: AvatarTab; label: string }[] = [
    { id: "default", label: t("profile.avatarDefault") },
    { id: "curated", label: t("profile.avatarCurated") },
    { id: "search", label: t("profile.avatarSearch") },
    { id: "upload", label: t("profile.avatarUpload") },
  ];

  return (
    <ModalPanelShell
      title={t("profile.title")}
      subtitle={t("profile.subtitle")}
      onClose={onClose}
      returnFocusRef={returnFocusRef}
      maxWidthClassName="max-w-xl"
      bodyClassName="flex flex-col gap-5"
    >
      <label className="flex flex-col gap-1.5">
        <span className={LABEL}>{t("profile.displayName")}</span>
        <input
          className={FIELD}
          value={displayName}
          maxLength={NAME_MAX}
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </label>

      <section className="flex flex-col gap-2" aria-labelledby="profile-avatar-heading">
        <span id="profile-avatar-heading" className={LABEL}>{t("profile.avatar")}</span>
        <div className="flex items-start gap-4">
          <AvatarFace identity={previewIdentity} label={displayName || "?"} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div role="radiogroup" aria-labelledby="profile-avatar-heading" className="flex flex-wrap gap-1.5">
              {tabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    tab === item.id
                      ? "border-cyan-300/60 bg-cyan-950/70 text-cyan-100"
                      : "border-white/12 text-slate-300 hover:border-white/24"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {tab === "default" && <p className="text-xs text-slate-400">{t("profile.avatarDefaultHint")}</p>}

            {tab === "curated" && (
              <div className="grid grid-cols-5 gap-2" data-testid="profile-curated-avatars">
                {CURATED_AVATAR_CARDS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    title={name}
                    aria-label={name}
                    aria-pressed={cardName === name}
                    onClick={() => setCardName(name)}
                    className={`flex justify-center rounded-full p-0.5 ${cardName === name ? "ring-2 ring-cyan-300" : ""}`}
                  >
                    <AvatarFace identity={{ kind: "card", cardName: name }} label={name} size="sm" />
                  </button>
                ))}
              </div>
            )}

            {tab === "search" && (
              <div className="flex flex-col gap-2">
                <input
                  className={FIELD}
                  value={query}
                  placeholder={t("profile.searchPlaceholder")}
                  aria-label={t("profile.searchPlaceholder")}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query.trim().length >= 2 && suggestions.length === 0 && allNames.length > 0 && (
                  <p className="text-xs text-slate-500">{t("profile.searchNoResults")}</p>
                )}
                {suggestions.length > 0 && (
                  <ul className="flex flex-col overflow-hidden rounded-[10px] border border-white/10">
                    {suggestions.map((name) => (
                      <li key={name}>
                        <button
                          type="button"
                          aria-pressed={cardName === name}
                          onClick={() => setCardName(name)}
                          className={`w-full px-3 py-1.5 text-left text-sm ${
                            cardName === name ? "bg-cyan-950/70 text-cyan-100" : "text-slate-200 hover:bg-white/5"
                          }`}
                        >
                          {name}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {cardName && <p className="text-xs text-slate-400">{t("profile.chosenCard", { name: cardName })}</p>}
              </div>
            )}

            {tab === "upload" && (
              <div className="flex flex-col gap-1.5">
                <label className={`${BUTTON} w-fit cursor-pointer`}>
                  {t("profile.uploadChoose")}
                  <input
                    type="file"
                    accept={AVATAR_MIME_TYPES.join(",")}
                    className="sr-only"
                    onChange={(event) => chooseFile(event.target.files?.[0])}
                  />
                </label>
                <p className="text-xs text-slate-500">{t("profile.uploadHint")}</p>
                {fileError && <p role="alert" className="text-xs text-rose-400">{fileError}</p>}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="profile-color-heading">
        <span id="profile-color-heading" className={LABEL}>{t("profile.seatColor")}</span>
        <div role="radiogroup" aria-labelledby="profile-color-heading" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            role="radio"
            aria-checked={seatColor === null}
            onClick={() => setSeatColor(null)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              seatColor === null ? "border-cyan-300/60 bg-cyan-950/70 text-cyan-100" : "border-white/12 text-slate-300"
            }`}
          >
            {t("profile.seatColorDefault")}
          </button>
          {SEAT_COLORS.map((color) => {
            const value = color.toLowerCase();
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={seatColor === value}
                aria-label={value}
                onClick={() => setSeatColor(value)}
                className={`h-7 w-7 rounded-full border-2 ${seatColor === value ? "border-white" : "border-transparent"}`}
                style={{ backgroundColor: value }}
              />
            );
          })}
          <label className="flex items-center gap-1.5 text-xs text-slate-300">
            <input
              type="color"
              value={seatColor ?? "#94a3b8"}
              onChange={(event) => setSeatColor(event.target.value.toLowerCase())}
              className="h-7 w-9 cursor-pointer rounded border border-white/12 bg-transparent"
            />
            {t("profile.seatColorCustom")}
          </label>
        </div>
      </section>

      <label className="flex flex-col gap-1.5">
        <span className={LABEL}>{t("profile.region")}</span>
        <input
          className={FIELD}
          value={region}
          maxLength={REGION_MAX}
          placeholder={t("profile.regionPlaceholder")}
          onChange={(event) => setRegion(event.target.value)}
        />
        <span className="text-xs text-slate-500">{t("profile.regionHint")}</span>
      </label>

      {saveError && <p role="alert" className="text-sm text-rose-400">{saveError}</p>}

      <div className="flex justify-end gap-2">
        <button type="button" className={BUTTON} onClick={onClose} disabled={saving}>
          {t("profile.cancel")}
        </button>
        <button
          type="button"
          className={`${BUTTON} border-cyan-300/50 bg-cyan-900/50 text-cyan-50`}
          onClick={() => void save()}
          disabled={saving || !nameValid || !avatarReady}
        >
          {saving ? t("profile.saving") : t("profile.save")}
        </button>
      </div>
    </ModalPanelShell>
  );
}
