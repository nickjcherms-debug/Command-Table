# Hub games — bringing Magic's table features to the other games

Digimon, Flesh and Blood, Gundam, Lorcana, One Piece and Star Wars: Unlimited all play against the AI, on one device and online. This is what they still lack next to Magic, in the order we build it.

**Rule for every step:** each table keeps its own layout; features are added to it. The engine overlay (`games/<game>/overlay/view.ts`) supplies every value, and the client only shows it. Shared pieces go in `client/src/games/shared/hud/`.

| # | Step | Status |
| --- | --- | --- |
| 1 | Turn track and player portraits | Done |
| 2 | Game log drawer | Done |
| 3 | Animations and sound | Next |
| 4 | Attack lines and keyboard shortcuts | Planned |
| 5 | Deck builder for Flesh and Blood, then Lorcana, Gundam and Star Wars | Planned |
| 6 | A stronger Star Wars AI | Idea |

## 1. Turn track and player portraits

`TurnTrack` lights the engine's current phase, and its step during combat. `SeatAvatar` shows the signed-in member's avatar on their own seat and a first letter elsewhere. An online opponent's avatar is not sent between players, so they get the letter.

## 2. Game log drawer

`MatchLog` shows the engine's own sentences. Each seat's view carries only what that player may know: the overlay drops lines and card names meant for the other player, and the engine smoke tests for Flesh and Blood and Lorcana fail if the AI's drawn cards appear. Log lines are English in every language, because the engines write them.

- Star Wars keeps its log in the side panel on wide screens and uses the drawer on narrow ones.
- Digimon already had its own drawer.

## 3. Animations and sound

Magic's are in `client/src/components/animation/` and driven by its engine's events. First find what each game's engine reports (moves between zones, damage, attacks), then play shared effects from that. Respect the reduced-motion and volume settings.

## 4. Attack lines and keyboard shortcuts

A line from attacker to target, from the ids each view's combat already has, and keys for pass, confirm and cancel.

## 5. Deck builder

The Flesh and Blood builder and its shared `ArchidektBuilder` were written on the `fab-deck-builder` branch (PR 91) and never reached `main`. Port them to the deck store `main` has now (`client/src/services/gameDecks.ts`), then reuse them. Only Digimon and One Piece have builders today.

## Known gaps in the engines

See "Known limits" in each `games/<game>/README.md`.
