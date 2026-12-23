# One Piece engine (browser build of tcg-engines)

The One Piece Card Game engine from
[TheCardGoat/tcg-engines](https://github.com/TheCardGoat/tcg-engines) (MIT,
© TheCardGoat), the same source as the Lorcana, Flesh and Blood and Gundam
engines. It is meant to replace the small engine in
`client/src/games/onepiece/engine/`, which has no Events, Stages, Triggers, card
effects or AI. **The site does not use it yet**, so the deploy does not build it.

Nothing from tcg-engines is committed here. `upstream.json` pins the commit, and
`build.mjs` fetches the One Piece workspace and the packages it links to.

```bash
cd games/onepiece && pnpm install --ignore-workspace   # build tools only
node games/onepiece/build.mjs            # -> dist/
node games/onepiece/build.mjs --smoke    # ...and check rules, fairness and decks, and play matches in Node and Chromium
node games/onepiece/build.mjs --client   # ...and copy the engine and cards into client/public/onepiece/
node --test games/onepiece/build.test.mjs
```

Set `ONEPIECE_PLAYWRIGHT` to a Playwright module path to use a machine's own
Playwright install for `--smoke`. `--client` writes `rules-engine.json`, next to
the `engine.json` card list the current preview reads.

## Overlay

- `session.ts`: `OnePieceSession` runs a match between people and AI (easy,
  normal, hard). People pick from the engine's legal actions.
- `view.ts`: `seatView` is what one seat may see.
- `fairness.ts`: upstream's AI reads the whole game state, so `hideFrom` shuffles
  the cards it could not see before it chooses.
- `decks.ts`: pasted deck lists, checked by the engine's deck validation, and the
  ready-made decks.

## Known limits

- **Newest sets are missing** at the pinned commit: OP18, EB05, EB06, ST37 and
  ST38. They arrive with a pin bump.
- **39 of 2,818 cards** have text but no engine effects (`playable: false`).
- **The AI uses each activated ability once a turn.** Without that limit it
  repeats a free ability forever (OP10-030).
- **Card text and art** belong to their owners and are not part of tcg-engines'
  MIT license. Images are linked, not bundled.
