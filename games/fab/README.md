# Flesh and Blood engine (browser build of tcg-engines)

Command Table's Flesh and Blood rules engine is the Flesh and Blood engine from
[TheCardGoat/tcg-engines](https://github.com/TheCardGoat/tcg-engines) (MIT,
© TheCardGoat), the same source as the Lorcana engine. This folder builds it
for the browser, plus a card database for the deck builder.

Nothing from tcg-engines is committed here. `upstream.json` pins the commit, and
`build.mjs` fetches only the Flesh and Blood workspace, installs it and bundles it.

```bash
cd games/fab && pnpm install --ignore-workspace   # build tools only
node games/fab/build.mjs            # -> dist/fab-engine.js and dist/fab-cards.json
node games/fab/build.mjs --smoke    # ...and play AI-vs-AI matches in Node and Chromium
node --test games/fab/build.test.mjs
```

Set `FAB_PLAYWRIGHT` to a Playwright module path to use a machine's own
Playwright install for `--smoke`.

## Outputs

- `dist/fab-engine.js` (about 12 MB): `playBotMatch({ seed, decks })` plays the
  engine's heuristic AI against itself; `PREBUILT_DECKS` lists the 55 tournament
  decks the AI is tuned on; `PLAYABLE_CARD_IDS` lists the cards the engine has
  rules for.
- `dist/fab-cards.json` (about 3 MB): one record per card (5,195) with text,
  types, keywords, pitch, cost, power, defense, health, intellect, format
  legality, the first English printing's image link, and `playable`. 5,168
  cards are playable in this build.

## Known limits

- **Two players only.** Upstream supports exactly two seats; multiplayer formats
  are outside its scope.
- **Card data is as of the pinned commit.** The engine carries its own copy of
  the-fab-cube data (fetched 2026-09-11 at this pin). Newer sets arrive with a
  pin bump.
- **No game screen yet.** This is stage 1 (engine and card database), like
  Lorcana's first step. The table, deck builder and online play follow.
- **Card text and art** belong to Legend Story Studios. They are not part of
  tcg-engines' MIT license. Images are not bundled; `fab-cards.json` links to
  them for loading at runtime.
