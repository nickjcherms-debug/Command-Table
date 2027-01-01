import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { profileAvatarIdentity } from "../../services/members/profile";
import { loadMemberCard, type MemberCard } from "../../services/members/profileDetails";
import { AvatarFace } from "../chrome/ProfileDialog";
import { WORLDS } from "../hub/hubWorlds";
import { ModalPanelShell } from "../ui/ModalPanelShell";

/** Another member's card, as far as they share it. Results are never part of it. */
export function MemberCardDialog({ userId, name, onClose }: { userId: string; name: string; onClose: () => void }) {
  const { t, i18n } = useTranslation("members");
  const [card, setCard] = useState<MemberCard | null | "loading" | "failed">("loading");
  useEffect(() => {
    let live = true;
    loadMemberCard(userId).then(
      (loaded) => live && setCard(loaded),
      () => live && setCard("failed"),
    );
    return () => {
      live = false;
    };
  }, [userId]);

  return (
    <ModalPanelShell title={name} eyebrow={t("profile.card")} onClose={onClose} maxWidthClassName="max-w-md" bodyClassName="flex flex-col gap-4 p-5 text-parchment">
      {card === "loading" ? (
        <p role="status">{t("profile.loading")}</p>
      ) : card === "failed" ? (
        <p role="alert">{t("profile.loadError")}</p>
      ) : card === null ? (
        <p>{t("profile.cardHidden")}</p>
      ) : (
        <>
          <div className="flex items-center gap-4">
            <AvatarFace identity={profileAvatarIdentity(card.avatar)} label={card.displayName} size="lg" />
            <div className="min-w-0 text-sm text-rune">
              {card.region && <p>{card.region}</p>}
              <p>{t("profile.joined", { date: new Date(card.joinedAt).toLocaleDateString(i18n.language, { month: "long", year: "numeric" }) })}</p>
            </div>
          </div>
          {card.bio && <p className="break-words">{card.bio}</p>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {card.favoriteGame && (
              <>
                <dt className="text-rune">{t("profile.favoriteGame")}</dt>
                <dd>{WORLDS.find((world) => world.key === card.favoriteGame)?.name}</dd>
              </>
            )}
            {card.favoriteCard && (
              <>
                <dt className="text-rune">{t("profile.favoriteCard")}</dt>
                <dd className="break-words">{card.favoriteCard}</dd>
              </>
            )}
          </dl>
        </>
      )}
    </ModalPanelShell>
  );
}
