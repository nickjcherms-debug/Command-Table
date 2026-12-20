# Star Wars: Unlimited engine

The rules engine is Karabast's [forceteki](https://github.com/SWU-Karabast/forceteki)
(MIT), the server behind karabast.net, pinned to one commit in `upstream.json`.
It implements over 2,000 cards and runs in Node.

```sh
node games/swu/build.mjs           # fetch forceteki, install, download card data, compile
node games/swu/build.mjs --smoke   # ...and play random AI-vs-AI matches in Node
```

- **Node 26.** forceteki refuses older Node versions.
- **Card data.** forceteki's `get-cards` downloads the card list from the
  official card API (back.starwarsunlimited.com) at build time. Card text and
  art belong to their publishers; the data is never committed. CI keeps a copy
  for three days as a workflow artifact, for debugging.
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

- **Stage 1 only.** There is no table yet, and the AI plays at random. forceteki
  has no AI of its own, so a real bot is part of the table stage.
- **Rare engine errors.** About 1 in 60 random matches stops on an error inside
  a card's code. The smoke seeds are ones that finish; report others upstream.
- **Card data drift.** The card API changes as sets release, so a smoke seed can
  play differently from week to week.
- **Server engine.** forceteki is built for Node, not the browser; the table
  stage decides between bundling it for a worker and running it on a server.
