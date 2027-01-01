# Hub games — bringing Magic's table features to the other games

Digimon, Flesh and Blood, Gundam, Lorcana, One Piece and Star Wars: Unlimited all play against the AI, on one device and online. This is what they still lack next to Magic, in the order we build it.

**Rule for every step:** each table keeps its own layout; features are added to it. The engine overlay (`games/<game>/overlay/view.ts`) supplies every value, and the client only shows it. Shared pieces go in `client/src/games/shared/hud/`.

| # | Step | Status |
| --- | --- | --- |
| 1 | Turn track and player portraits | Done |
| 2 | Game log drawer | Done |
| 3 | Animations and sound | Done |
| 4 | Attack lines and keyboard shortcuts | Next |
| 5 | Deck builder for Flesh and Blood, then Lorcana, Gundam and Star Wars | Planned |
| 6 | A stronger Star Wars AI | Idea |

## 1. Turn track and player portraits

`TurnTrack` lights the engine's current phase, and its step during combat. `SeatAvatar` shows the signed-in member's avatar on their own seat and a first letter elsewhere. An online opponent's avatar is not sent between players, so they get the letter.

## 2. Game log drawer

`MatchLog` shows the engine's own sentences. Each seat's view carries only what that player may know: the overlay drops lines and card names meant for the other player, and the engine smoke tests for Flesh and Blood and Lorcana fail if the AI's drawn cards appear. Log lines are English in every language, because the engines write them.

- Star Wars keeps its log in the side panel on wide screens and uses the drawer on narrow ones.
- Digimon already had its own drawer.

## 3. Animations and sound

Each overlay turns its engine's own events into `cues` (a card was played, 3 damage to this card, a player drew 2), built from what that seat may know. Digimon's events already reached the client, so `eventCues.ts` maps them there. `MatchEffects` plays them on every table: Magic's sounds, numbers that float off a card or a player, cards that fly between zones, a banner for each new turn, and the win or loss fanfare. Battle music runs while a match is open.

- It follows the sound, animation speed and effects quality settings, and the system's reduced motion setting stops all movement.
- Cards are found by `data-card-id` and players by `data-hud-seat`. `MatchEffects` must sit directly inside the table, because it looks for them in its parent.
- Flesh and Blood's log names cards but not which copy, so its numbers show only on players.
- Star Wars has no turn banner: its players alternate actions instead of taking turns.

## 4. Attack lines and keyboard shortcuts

A line from attacker to target, from the ids each view's combat already has, and keys for pass, confirm and cancel.

## 5. Deck builder

The Flesh and Blood builder and its shared `ArchidektBuilder` were written on the `fab-deck-builder` branch (PR 91) and never reached `main`. Port them to the deck store `main` has now (`client/src/services/gameDecks.ts`), then reuse them. Only Digimon and One Piece have builders today.

## Known gaps in the engines

See "Known limits" in each `games/<game>/README.md`.
