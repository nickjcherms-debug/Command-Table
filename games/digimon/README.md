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

## What the build changes

Aegis's engine runs on Node. The bundle keeps all of its rules and card code and
replaces only the server plumbing.

| Upstream | Browser build |
|---|---|
| `node:crypto` SHA-256 / HMAC (seeded shuffles) | `@noble/hashes`, byte-identical digests (`shims/node.mjs`) |
| `node:async_hooks` `AsyncLocalStorage` | a synchronous scope stack (see Known limits) |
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
- **Same-device wedge (open).** In some two-person matches the engine stops mid-effect
  and nobody can act. It has been seen after a triggered `<Delay>` from Saneiketsu
  Invitation. The table shows a notice after 15 seconds and logs what the engine was
  resolving. It has not been reproduced outside the page yet.
- **Async scopes.** Browsers have no `AsyncLocalStorage`, so the shim keeps scopes on a
  synchronous stack, and a scope set around an `await` does not follow the
  continuation. Under Node the bundle uses the real one. Scripted matches finish
  under both, but the same seed can play out differently, so some continuous effects
  that span awaited steps may resolve differently in the browser.
- **Bundle size.** About 17 MB minified (2 MB gzipped), mostly card modules and card
  data. The client will load it lazily, only on the Digimon routes.
- **Card text and art** belong to Bandai. They are not part of Aegis's MIT license
  and are not bundled. Card images are loaded at runtime, as Magic's are from Scryfall.
