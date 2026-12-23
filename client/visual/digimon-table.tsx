import { GameShell } from "../src/components/chrome/GameShell";
import type { PermanentView, PlayerView, SeatView } from "../src/games/digimon/engine/types";
import { DigimonTable } from "../src/games/digimon/table/DigimonTable";
import { mountPage } from "./harness";

// A mid-game Digimon table, to pin the full-screen match layout.
const digimon = (permanentId: string, controllerSeat: 0 | 1): PermanentView => ({
  permanentId,
  controllerSeat,
  topCard: { instanceId: `${permanentId}-top`, cardId: "BT1-010", ownerSeat: controllerSeat, faceUp: true },
  stack: [],
  linked: [],
  currentDP: 3000,
  isSuspended: false,
  inBreeding: false,
  keywords: [],
  grantedKeywords: [],
  attackablePermanentIds: [],
  canAttackPlayer: false,
});

const player = (seat: 0 | 1, battleArea: PermanentView[], handCount: number): PlayerView => ({
  seat,
  deckCount: 38,
  eggDeckCount: 4,
  handCount,
  securityCount: 5,
  battleArea,
  trash: [],
  hasMulliganed: true,
  lost: false,
  hand: seat === 0 ? Array.from({ length: handCount }, (_, i) => ({ instanceId: `h${i}`, cardId: "BT1-020", ownerSeat: 0, faceUp: true })) : undefined,
});

const view: SeatView = {
  phase: "Main",
  turnCount: 3,
  turnSeat: 0,
  memory: 3,
  players: [player(0, [digimon("a", 0), digimon("b", 0)], 5), player(1, [digimon("c", 1)], 4)],
  gameOver: false,
  winnerSeat: -1,
  inputSeat: 0,
};

mountPage(
  <GameShell>
    <DigimonTable
      view={view}
      seat={0}
      decision={undefined}
      cards={{}}
      names={["You", "Rival"]}
      log={[]}
      rejection={null}
      onDismissRejection={() => undefined}
      submit={() => undefined}
      onLeave={() => undefined}
      onNewSetup={() => undefined}
      matchLog={async () => ""}
    />
  </GameShell>,
);
