<p align="center">
  <img src="client/public/logo.png" alt="CommandTable" width="240" />
</p>

<h1 align="center">Command Table</h1>

<p align="center"><strong>Play Magic: The Gathering in your browser — Commander pods, AI opponents, and games with friends, with the rules handled for you.</strong></p>

<p align="center"><a href="https://commandtable.win">Play at commandtable.win</a></p>

---

## What CommandTable is for

CommandTable is a free, non-commercial home for Magic players who want to sit down at a table without shuffling physical cards or learning a clunky client. Bring your own decks, pick your opponents, and play.

- **Commander first.** Four-player pods, commander damage, the command zone, color identity and Commander brackets all work out of the box. Two-player Standard, Modern, Pioneer and other formats are supported too.
- **A real rules engine.** Turns, priority, the stack, combat, triggers, replacement effects, layers and state-based actions are applied automatically, following the Comprehensive Rules. You make decisions; the table keeps track of everything else.
- **Every card, kept current.** Card text, types and rulings for 34,000+ cards come from Scryfall and MTGJSON and are refreshed weekly, so new sets show up on their own. Each card's abilities are read from its Oracle text into game logic; cards with an unsupported clause are flagged in the deck builder so you know before you play them.
- **AI opponents at every level.** From Very Easy to cEDH, plus **Intense** for players who want the AI to think longer, attack readily, and focus the real threat at a four-player table. Fill empty seats in any pod.
- **Play with friends online.** Host a room, share the code, and play peer-to-peer with reconnect support if someone drops. Optional turn timers keep games moving.
- **Your decks, synced.** Link your Archidekt account to bring in all your public decks, or import any Archidekt or Moxfield list and keep it synced as you edit it. Paste MTGA, `.dck` and `.dec` lists too.
- **Deck building and testing.** Search cards, build visually, check format legality and bracket, and play test games against the AI.
- **Readable games.** Card animations for casts, ability activations, triggers, mana, combat, counters and board wipes, with speed controls and reduced-motion support.

## Who it helps

- **Playgroups** who can't always meet in person.
- **Commander players** testing a new build or a swap before buying cards.
- **New players** learning how the stack, triggers and combat work, with the engine enforcing the rules.
- **Deck builders** who want to see how a list actually plays across many games.

## Running it yourself

Requirements: Rust (see `rust-toolchain.toml`), Node 24 + pnpm, and the `wasm32-unknown-unknown` target.

```bash
./scripts/setup.sh          # downloads card data, builds the engine to WASM, installs the client
cd client && pnpm dev       # http://localhost:5173
```

Deck import and Archidekt sync run in the Cloudflare Worker in `lobby-worker/`. Run `npx wrangler dev` from that directory to use it through the client dev server's proxy. See the [game directory](games/README.md) for Digimon, Lorcana, and One Piece previews.

## Deployment (Cloudflare)

`.github/workflows/commandtable-deploy.yml` builds and deploys on every push to `main` and once a week (Tuesdays) to pick up new cards:

| Piece | Where it runs |
|---|---|
| Web client | Worker `command-table` static assets (`client/wrangler.jsonc`) → `commandtable.win` |
| Card data, rulings, engine WASM | R2 bucket `commandtable-data` → `data.commandtable.win` |
| Lobby, deck import, Archidekt sync | Worker `commandtable-lobby` → `lobby.commandtable.win` |
| Card report triage | Worker `commandtable-reports` |
| Accounts, deck sync, and social data | Supabase |

Required repository secrets: `CLOUDFLARE_API_TOKEN` (R2 and Workers edit permissions) and `CLOUDFLARE_ACCOUNT_ID`. See `docs/DEPLOY-COMMANDTABLE.md` for the one-time Cloudflare setup.

## Project layout

| Change | Start here |
|---|---|
| Magic rules, Oracle parsing, AI, or browser bindings | [Rust workspace](crates/) |
| Game selection, member administration, or desktop handoff | [Platform routes](client/src/platform/routes/) |
| Magic, Digimon, Lorcana, or One Piece | [Game directory](games/README.md) |
| Lobby, deck imports, or card reports | [Lobby Worker](lobby-worker/) and [reports Worker](reports-worker/) |
| Accounts, platform data, or database policies | [Supabase SQL](supabase/) |
| Build, deploy, or upstream sync | [Repository guide](docs/REPOSITORY.md) |

## Legal

CommandTable is unofficial Fan Content permitted under the [Wizards of the Coast Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy). It is not approved or endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC. Card images and symbols are fetched from Scryfall at runtime; nothing from Wizards is bundled here. CommandTable is free and has no ads.

Source code is available under the MIT or Apache-2.0 license, at your option (`LICENSE-MIT`, `LICENSE-APACHE`). See `NOTICE` for attributions.
