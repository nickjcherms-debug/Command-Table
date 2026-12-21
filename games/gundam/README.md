# Gundam engine (browser build of tcg-engines)

Command Table's Gundam Card Game rules engine is the Gundam engine from
[TheCardGoat/tcg-engines](https://github.com/TheCardGoat/tcg-engines) (MIT,
© TheCardGoat), the same source as the Lorcana and Flesh and Blood engines.
This folder builds it for the browser, plus a card database for the deck builder.

Nothing from tcg-engines is committed here. `upstream.json` pins the commit, and
`build.mjs` fetches only the Gundam workspace and the shared packages it links
to, installs them and bundles the engine.

```bash
cd games/gundam && pnpm install --ignore-workspace   # build tools only
node games/gundam/build.mjs            # -> dist/gundam-engine.js and dist/gundam-cards.json
node games/gundam/build.mjs --smoke    # ...and play AI-vs-AI matches in Node and Chromium
node games/gundam/build.mjs --client   # ...and copy both files into client/public/gundam/ for /gundam
node --test games/gundam/build.test.mjs
```

Set `GUNDAM_PLAYWRIGHT` to a Playwright module path to use a machine's own
Playwright install for `--smoke`.

## Outputs

- `dist/gundam-engine.js` (about 2.5 MB): `playBotMatch({ seed, decks })` plays
  the engine's combat-aware AI against itself; `PREBUILT_DECKS` lists the 13
  decks upstream benchmarks its AI on; `allCards()` returns every card
  definition. `GundamSession` and `seatView` (overlay/session.ts, view.ts) run
  the `/gundam` table: two seats, people pick from the engine's enumerated legal
  actions, bots use upstream's planner (easy: greedy-legal, normal:
  combat-aware, hard: iter-production), and each seat sees only the engine's
  board projection for that seat. A session deck is a prebuilt id or a pasted
  list ("4 ST01-005", resources included); `checkDeck(text)` (overlay/decks.ts)
  runs the engine's `validateDeckList` on it.
- `dist/gundam-cards.json` (about 0.3 MB): one record per card number (1,060)
  with text, type, level, cost, AP, HP, color, traits, set, legality and image
  link. `scripted` is true for 1,023: cards with engine effects or no rules
  text. It can't tell a partly scripted card from a complete one.

## Known limits

- **Two players only**, the standard game; multiplayer is outside upstream's scope.
- **Card data is as of the pinned commit** (tcg-engines public sync 2026-W41).
  Newer sets arrive with a pin bump.
- **Prebuilt decks only.** The table at `/gundam` plays upstream's 13 bench
  decks; the deck builder and online play follow.
- **Capped choices.** The engine's action enumerator caps very large target
  combinations, so a rare multi-target effect may offer fewer choices than the
  rules allow.
- **Card text and art** belong to Bandai Namco. They are not part of
  tcg-engines' MIT license. Images are not bundled; `gundam-cards.json` links
  to them for loading at runtime.
