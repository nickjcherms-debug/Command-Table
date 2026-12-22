import { GameEmblem, type EmblemGame } from "../brand/Emblems";

/** A game's loading screen: its emblem, gently pulsing, above the status text. */
export function GameLoading({ game, label }: { game: EmblemGame; label: string }) {
  return (
    <div className="mt-14 flex flex-col items-center gap-4">
      <GameEmblem game={game} size={112} className="motion-safe:animate-pulse" />
      <p role="status" className="text-center">{label}</p>
    </div>
  );
}
