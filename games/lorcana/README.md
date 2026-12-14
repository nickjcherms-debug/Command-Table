# Lorcana engine

CommandTable plays Disney Lorcana on the MIT-licensed engine from
[TheCardGoat/tcg-engines](https://github.com/TheCardGoat/tcg-engines), built for
the browser from the commit pinned in `engine.json`. The upstream source is
fetched at build time into `.tcg/` (gitignored) and never committed here.

| File | What it is |
| --- | --- |
| `engine.json` | The pinned upstream commit |
| `rules.json` | Rules-version registry: the Comprehensive Rules version we target and the test for each rule |
| `conformance/` | Rules tests, each named after the CR rule it checks |
| `overlay/entry.ts` | The browser entry point: `createMatch`, `playBotMatch`, `aiStep`, `sampleDeck` |
| `AUDIT.md` | The audit that chose this engine, and its known gaps |
| `build.mjs` | Fetch, install, test, bundle, smoke |

## Build

```sh
pnpm --dir games/lorcana install
node games/lorcana/build.mjs --test --smoke
```

`--test` needs [Bun](https://bun.sh) (the upstream tests use `bun:test`).
`--smoke` needs Chromium: `pnpm --dir games/lorcana exec playwright install chromium-headless-shell`.
Output: `games/lorcana/dist/lorcana-engine.js`.

## Taking upstream changes

1. Set `commit` in `engine.json` to the new upstream commit.
2. Run `node games/lorcana/build.mjs --test --smoke`.
3. If a conformance test fails, the new engine changed a rule we check: read the
   rule, then fix the engine choice or the test, never the test alone.

## A new rules version

When Ravensburger publishes new Comprehensive Rules, don't change the engine
automatically. Read the release notes' change list, add or update a conformance
test for each changed rule, then bump `version`, `effective` and `source` in
`rules.json`. The build fails if `rules.json` names a test that doesn't exist.
