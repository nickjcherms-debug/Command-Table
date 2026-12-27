# Star Wars: Unlimited engine

The rules engine is Karabast's [forceteki](https://github.com/SWU-Karabast/forceteki)
(MIT), the server behind karabast.net, pinned to one commit in `upstream.json`.
It implements over 2,000 cards and runs in Node.

```sh
pnpm --dir games/swu install
node games/swu/build.mjs           # fetch forceteki, install, download card data, compile,
                                   # bundle for the browser, pack the card data
node games/swu/build.mjs --smoke   # ...and play random AI-vs-AI matches in Node and Chromium
node games/swu/build.mjs --client  # ...and copy both files into client/public/swu/ for /swu
SWU_REUSE_UPSTREAM=1 node games/swu/build.mjs --smoke   # reuse the last build, offline
```

- **Node 26.** forceteki refuses older Node versions.
- **Card data.** forceteki's `get-cards` downloads the card list from the
  official card API (back.starwarsunlimited.com) at build time. Card text and
  art belong to their publishers; the data is never committed. CI keeps a copy
  for three days as a workflow artifact, for debugging.
- **Browser bundle.** `dist/swu-engine.js` (about 3 MB) is forceteki bundled
  for the browser from `overlay/browser.cjs`. Its card index walks a folder at
  startup, so the build writes a copy that names every card file; the snapshot
  serializer (`node:v8`) becomes `structuredClone`, and the logger and
  server-only modules are stubbed. `dist/swu-cards.json` (about 2 MB) is the card
  folder as one file, read by `MemoryCardDataGetter`. The smoke replays a seeded
  match in Chromium and checks it matches the Node build move for move.
- **Table.** `overlay/session.cjs` (`SwuSession`) runs the `/swu` table: two
  seats, each seeing forceteki's own state summary for that player (the other
  hand and both decks stay hidden). People answer the engine's prompts with the
  same commands Karabast's client sends; the engine checks each one. Upgrades
  and captured cards are nested under their card for display. The smoke also
  plays a person against the AI using only the seat view. A seat may bring an
  SWUDB/Karabast JSON deck (`decks`); `checkDeck(getter, text)`
  (overlay/decks.cjs) checks it with forceteki's `DeckValidator` in open format,
  and the smoke builds one from the card data and plays it.
- **Self-play.** `overlay/selfplay.cjs` builds a random 50-card Premier deck
  for each seat from the implemented cards (one leader and base, cards in their
  aspects, three copies at most) and answers every prompt at random through the
  same calls Karabast's client makes. The game's shuffles use the match seed, so
  a seed replays the same match for the same card data.

## Bumping upstream

Change `commit` in `upstream.json` and run the build with `--smoke`. Read
forceteki's changes for anything that moves `Game`, `Deck`,
`LocalFolderCardDataGetter` or the prompt state the self-play reads.

## Limits

- **Random decks and a random AI.** Each seat gets a random 50-card deck for
  its leader, and the AI picks among its legal choices at random (leaning to
  playing and attacking). Deck building and a stronger AI are later stages.
- **Card pictures are linked, not copied.** The build keeps each card's picture
  link from the official card API and the browser loads it from the publisher's
  host. A card without one (tokens, for example) or that fails to load shows text.
- **Rare engine errors.** About 1 in 60 random matches stops on an error inside
  a card's code. The smoke seeds are ones that finish; report others upstream.
- **Card data drift.** The card API changes as sets release, so a smoke seed can
  play differently from week to week.
- **Bundle shims.** A forceteki change that adds a Node-only import, or
  reshapes `cards/Index.js`, breaks the bundle; the build fails loudly on the
  second, the Chromium smoke on the first.
