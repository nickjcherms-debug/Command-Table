# One Piece engine (browser build of tcg-engines)

Command Table's One Piece Card Game rules engine is the One Piece engine from
[TheCardGoat/tcg-engines](https://github.com/TheCardGoat/tcg-engines) (MIT,
© TheCardGoat), the same source as the Lorcana and Flesh and Blood engines. It
replaces the earlier demo engine, which had 26 made-up cards without effects.
This folder builds it for the browser, plus a card database for the deck builder.

Nothing from tcg-engines is committed here. `upstream.json` pins the commit, and
`build.mjs` fetches only the One Piece workspace and the shared engine packages
it needs, then bundles them with the overlay in `overlay/`.

```bash
cd games/onepiece && pnpm install --ignore-workspace   # build tools only
node games/onepiece/build.mjs            # -> dist/onepiece-engine.js and dist/onepiece-cards.json
node games/onepiece/build.mjs --smoke    # ...and play AI-vs-AI, person-vs-AI and random-deck matches in Node and Chromium
node games/onepiece/build.mjs --client   # ...and copy both files into client/public/onepiece/ for the /onepiece pages
```

Set `ONEPIECE_PLAYWRIGHT` to a Playwright module path to use a machine's own
Playwright install for `--smoke`.

## Outputs

- `dist/onepiece-engine.js` (about 4 MB):
  - `OnePieceSession` runs a two-seat match. People pick from the engine's own
    legal commands (an attack is one choice per legal target) and answer its
    prompts (Counter step, [Trigger], blockers, choices of cards, ordering, and
    which Character to trash when playing into a full Character area).
    Bot seats use the engine's strategies: easy is `greedy`, normal is
    `heuristic`, hard is `aggressive`. Judge prompts resolve automatically.
  - `seatView(session, seat)` is what one seat may see: the engine's own
    projection, which hides the other hand, both decks and Life cards.
  - `PREBUILT_DECKS` lists the verified starter deck (ST01) and the engine's six
    tuned test decks. `checkDeck` runs the engine's standard-format validator
    and also lists cards whose printed effect the engine has no rules for.
  - `randomDeck({ color, trait, seed })` rolls a Leader and 50 playable cards on
    a cost curve; every roll is checked by the validator and rerolled if it
    fails. `randomDeckThemes()` lists the colors and the common traits.
  - `importDeckText` and `exportDeckText` read and write "Nx CARD-ID" lists.
- `dist/onepiece-cards.json` (about 1.3 MB): one record per card (2,818) with
  text, [Trigger], cost, power, counter, life, colors, traits, an image link and
  `playable`.

The deploy copies both files to R2 (`scripts/deploy-cf.sh`) and leaves
`engine.json` on the site with their `url` and `cardsUrl`; the worker
(`client/src/games/onepiece/engine/onepiece.worker.ts`) loads them on first use.

## Known limits

- **Two players only.** Upstream supports exactly two seats.
- **"Playable" is a coarse check.** A card counts as playable when it has no
  effect text or the engine's data carries structured effects for it. A card
  can pass this check and still have an effect the engine handles imperfectly.
- **Card data is as of the pinned commit.** Newer sets arrive with a pin bump.
- **Card text and art** belong to Bandai and Eiichiro Oda/Shueisha. They are not
  part of tcg-engines' MIT license. Images are not bundled; `onepiece-cards.json`
  links to optcgapi.com and Bandai's card list for loading at runtime.
