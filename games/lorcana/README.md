# Lorcana engine (browser build of tcg-engines)

Command Table's Disney Lorcana rules engine is the Lorcana engine from
[TheCardGoat/tcg-engines](https://github.com/TheCardGoat/tcg-engines) (MIT,
© TheCardGoat). It implements sets 1–14 with card modules, a deck list
resolver and bot strategies. This folder builds it for the browser so it can run
in the client the way Magic's WASM engine and the Digimon engine do, without a
game server.

Nothing from tcg-engines is committed here. `upstream.json` pins the commit, and
`build.mjs` fetches it, installs it and bundles it.

```bash
cd games/lorcana && pnpm install --ignore-workspace   # build tools only
node games/lorcana/build.mjs              # -> games/lorcana/dist/lorcana-engine.js
node games/lorcana/build.mjs --smoke      # ...and play AI-vs-AI matches in Node and Chromium
node games/lorcana/build.mjs --client     # ...and copy it to client/public/lorcana/
```

Set `LORCANA_PLAYWRIGHT` to a Playwright module path to use a machine's own
Playwright install for `--smoke`.

## The bundle's API (`overlay/entry.ts`)

- `new LorcanaSession({ seed, decks, seats })` runs a match. It wires one
  authoritative `LorcanaServer` to one `LorcanaClient` per seat over in-memory
  transports, as the engine's multiplayer harness does. Each seat reads
  `board(seat)` and `availableMoves(seat)` from its own client, so the other
  hand and both decks stay hidden. People act with `actAt`, answer an
  effect's question (targets, discards, cards looked at) with `choose`, and take their mulligan with `alterHand`;
  `actor()` says whose decision it is, and `stepBot()` takes one bot action when
  that seat is a bot (`easy`/`normal` use the engine's default lore-race strategy,
  `hard` its deck-aware one).
- `resolveDeck(text)` checks a deck list ("N Card Name - Subtitle" per line)
  against the card pool. `PREBUILT_DECKS` are the eight lists the engine's bots
  are tuned on, read from the pinned upstream at build time.
- `cardInfo(id)` returns card text, stats and the printing (set code and
  collector number) for loading the image at runtime.
- `playBotMatch` is the AI-vs-AI smoke match.

## The client

`client/src/games/lorcana/` loads the bundle in a Web Worker and serves the
`/lorcana` preview: against the AI (easy, normal, hard) or two players on one
device, with any of the eight decks. The table shows each player's lore race,
ink, hand, deck and discard, both play areas and the person's hand; picking a
card lists what the engine allows it to do. The deploy workflow builds the
bundle with `--client`, and the **Lorcana engine** workflow runs `--smoke` on
pull requests that touch this folder.

## Rule fixes

`build.mjs` patches the engine's `alter-hand.ts` while bundling: a mulligan
shuffles the deck (Comprehensive Rules 2.2.2.3) and refuses a repeated card. The
build stops if upstream changes those lines. `--smoke` checks both.

It also patches `automation/planner.ts`, which picks the AI's moves and lists a
person's choices. Upstream plans "look at the top N cards" with the bottom of the
deck, so the AI's choice was refused and it conceded; and it never considers more
than 8 cards, so an effect that needs 9 or more offered nothing and the match
stopped. `--smoke` replays matches that hit both.

## Known limits

- **Not deterministic per seed.** The engine numbers card copies with
  `Math.random`, so the same seed can deal a different game. Replays will need
  the engine's own snapshot, not a seed.
- **Some choices still come from the bot planner.** Cards and players are picked
  freely (`overlay/choice.ts`, built on upstream's `lorcana-interaction`), but
  naming a card offers only the planner's suggestions, "up to N" damage always
  moves or heals as much as it can, and a card with no legal target is not offered.
- **Desktop app.** The Tauri app's content security policy allows Scryfall
  images only, so Lorcast card images (like Digimon's) don't show there yet.
- **Bundle size.** About 8.5 MB minified, mostly card modules. The client loads
  it lazily, only on the Lorcana routes.
- **Card text and art** belong to Disney and Ravensburger. They are not part of
  tcg-engines' MIT license. Card images are not bundled and are loaded at
  runtime, as Magic's are from Scryfall. In 2024 Disney asked the fan client
  Pixelborn to stop using Lorcana cards; this preview carries the same exposure.
