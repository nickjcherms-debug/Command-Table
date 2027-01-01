import { useOwnProfile } from "../../../hooks/useOwnProfile";
import { usePlayerAvatarImage } from "../../../hooks/usePlayerAvatarImage";
import { useMemberStore } from "../../../stores/memberStore";

/** A seat's round portrait: the signed-in member's own avatar on their seat, the name's first letter on any other. */
export function SeatAvatar({ name, mine }: { name: string; mine: boolean }) {
  // On a shared device the seats are "Player 1" and "Player 2", so neither is the member's.
  const isMember = useMemberStore((s) => mine && s.member?.displayName === name);
  const { avatarIdentity } = useOwnProfile();
  const image = usePlayerAvatarImage(isMember ? avatarIdentity : null);
  return (
    <span aria-hidden="true" className="inline-grid size-7 shrink-0 place-items-center overflow-hidden rounded-full border border-(--m-line) bg-(--m-chip) text-xs font-bold not-italic text-(--m-chip-ink)">
      {image.src ? (
        <img src={image.src} alt="" draggable={false} className="size-full object-cover" onError={() => image.advanceFailedSource(image.src as string)} />
      ) : (
        name.trim().charAt(0).toUpperCase()
      )}
    </span>
  );
}
