# Digimon engine (browser build of Aegis)

Command Table's Digimon Card Game rules engine is [Aegis](https://github.com/vinicius3333/aegis-digimon-tcg)
(MIT, © Vinícius Luiz). Aegis is a complete engine with its own card modules,
a deck validator and a bot. This folder builds it for the browser so it can run in
the client the way Magic's WASM engine does, without a game server.

Nothing from Aegis is committed here. `aegis.json` pins the commit, and
`build.mjs` fetches it, installs it and bundles it.

```bash
cd games/digimon && pnpm install          # build tools only
node games/digimon/build.mjs              # -> games/digimon/dist/digimon-engine.js
node games/digimon/build.mjs --test       # ...type-check and test overlay/ against Aegis's source
node games/digimon/build.mjs --smoke      # ...and play one AI-vs-AI match in Chromium
node games/digimon/build.mjs --client     # ...and copy it to client/public/digimon/ for the /digimon page
```

The first run fetches Aegis into `games/digimon/.aegis/` and installs its
dependencies (about a minute). Later runs reuse that folder until the pin changes.

In production the deploy runs `--client`, then `scripts/deploy-cf.sh` uploads the
bundle to R2 (`data.commandtable.win/digimon/engine-<commit>.js`, brotli, immutable)
and leaves only `engine.json` on the site, with a `url` pointing at it. Locally
there is no `url`, so the worker loads the file from `client/public/digimon/`.

`aegis.json` pins the Aegis commit. Every Monday `.github/workflows/aegis-sync.yml`
opens a PR when Aegis has moved; the **Digimon engine** check on that PR builds the
new commit, runs these tests and plays a match before it is merged.

## What the build changes

Aegis's engine runs on Node. The bundle keeps all of its rules and card code and
replaces only the server plumbing.

| Upstream | Browser build |
|---|---|
| `node:crypto` SHA-256 / HMAC (seeded shuffles) | `@noble/hashes`, byte-identical digests (`shims/node.mjs`) |
| `node:async_hooks` `AsyncLocalStorage` | a scope that follows promise continuations (see Known limits) |
| `Buffer`, `process`, timer `unref()` | globals from `shims/globals.mjs` |
| bot search in a `worker_threads` pool | runs on the calling thread (`overlay/runLiveSearchInThread.ts`); the client runs the whole engine in a Web Worker |
| engine fingerprint hashed from source files | the pinned commit (`overlay/getEngineCodeFingerprint.ts`) |
| file logs, replay files | no-ops |
| `uWebSockets.js` (game server only) | a local stub, so installs don't fetch it |

`overlay/entry.ts` is the bundle's public API:

- `createSession({ seed, seats })` runs a match with each seat a person or an Aegis
  bot. People act with `submit(seat, intent)` (Aegis's intent protocol). Each seat
  reads `view(seat)`, which is Aegis's state after that seat's view filter, encoded
  and decoded exactly as the room does it, so hidden zones stay hidden. It also
  reads `decision(seat)`. `view.inputSeat` and `view.engineBusy` say who may act and
  what the engine is resolving. Each Digimon carries `sources`, its digivolution
  cards newest first with level and inherited effect (issue #38,
  `overlay/digivolutionSources.ts`). `overlay/*.test.ts` cover it.
- `cardInfo(cardId)` returns card text and image URLs. `prebuiltDecks()` returns
  the official starter recipes and Aegis's validated tournament decks.
- Deck building (`overlay/decks.ts`): `searchCards(query)` filters every deckable card
  by text, color, type, level and set; `checkDeck(deck)` runs Aegis's server-side deck
  validator and returns each card's copy limit; `importDeckList(text)` reads text lists
  (DigimonCard.io, digimoncard.app, Untap, DCGO) and Tabletop Simulator codes;
  `exportDeckList(deck)` writes the DigimonCard.io text format.
- `playBotMatch` is the AI-vs-AI smoke match.

The client loads the bundle in a Web Worker (`client/src/games/digimon/engine/`).

## Taking upstream changes

Change `commit` in `aegis.json` to a newer Aegis commit and run
`node games/digimon/build.mjs --smoke`. The **Digimon engine** workflow runs the
same check on every pull request that touches this folder.

## Known limits

- **Bot pacing.** Aegis's real-time bot pacing waits on presentation reports from the
  room's clients. A local match has no such reports, so the session paces bots with
  a plain think delay (`BOT_PACE_SCALE` of Aegis's timings), the same way Aegis's
  headless harness drives them.
- **Same-device wedge (#47).** Some two-person matches stopped mid-effect, seen after a
  triggered `<Delay>` from Saneiketsu Invitation. The likely cause was the async-scope
  gap below, now fixed. If it happens again, the table's stall notice has **Copy match
  log**: save it to a file and run `node games/digimon/replay.mjs <file>` to replay the
  match in Node with the real `AsyncLocalStorage`. The replay also fails when the
  engine went idle without telling the page (a "stale update"). Logs that once
  stalled live in `fixtures/` and replay in every `--smoke` run.
- **Silent idle after a digivolve (stall notice, Dec 2026).** A digivolve's draw
  finishes in the main verb's async tail without an event, so the page's last update
  still said "busy" and the table showed the stall notice with nothing to do. The
  session's input watcher now compares against what the page was last sent.
- **Async scopes.** Browsers have no `AsyncLocalStorage`. The bundle is built with
  async/await lowered to promise chains, and the shim (`shims/node.mjs`) carries the
  current scope through every `then`, `setTimeout` and `queueMicrotask`, so a scope set
  around an `await` follows its continuation as in Node (`shims/node.test.mjs`). Under
  Node the bundle uses the real one.
- **Bundle size.** About 17 MB minified (2 MB gzipped), mostly card modules and card
  data. The client will load it lazily, only on the Digimon routes.
- **Card text and art** belong to Bandai. They are not part of Aegis's MIT license
  and are not bundled. Card images are loaded at runtime, as Magic's are from Scryfall.
