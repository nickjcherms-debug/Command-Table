# CommandTable • Local match lab

This is an opt-in development slice. The six supported identifiers are digimon, lorcana, onepiece, fab, swu and gundam. All support two-seat session contracts. The first two have adapters for the worker APIs in the saved Game-First source. The last four require their own adapters. No production routes or rules have been replaced.

## Play the offline demo

Open Relay-Duel.html in a modern browser. Start with a seed, upgrade it, then pass the device. Attack on your next turn. Break three security cards and attack once more. No account, network or install is needed. This original teaching game deliberately uses a small deck, four units per side and simplified combat. It has no official cards, breeding, blockers, official deck validation or tournament rules.

## Apply to a checkout

The patch adds files only. Check it against the latest checkout before applying. It was authored against the saved Command-Table-Game-First archive, not verified against current main. Use either the patch or the included source tree, once.

    git switch -c feature/local-match-core
    git apply --check CommandTable-Local-Match.patch
    git apply CommandTable-Local-Match.patch

Use Node 22+, TypeScript and esbuild. Set TSC and ESBUILD to their executable paths if they are not in client/node_modules/.bin. Run at repository root.

    sh games/match-lab/check.sh
    sh games/match-lab/build.sh
    node games/match-lab/ui.cjs Relay-Duel.html
    python games/match-lab/browser.py Relay-Duel.html

The last command requires Python Playwright with Chromium. To run the native two-human-seat test with the project's pinned dependency installed, use the existing Digimon build instructions then run node games/digimon/build.mjs --test. That test exercises both seat views and passing to deck exhaustion. It does not establish all-card correctness.

## Connect an isolated local table

Create the port before starting a fresh worker. The screen owns the engine and should dispose it after the match.

    import { LocalSession } from "../shared/match/session";
    import { digimonPort } from "./engine/localPort";
    const port = digimonPort(engine);
    const match = new LocalSession(port);
    await engine.start(seed, seats);
    const frame = match.read(seat);
    const result = await match.play(seat, frame.revision, chosenIntent);

Render only the current seat. Refresh after worker snapshots, hide the hand during seat changes and display rejection reasons. Recreate the controller for each match. Call port.close() before disposing the engine. Use the native decision and counter panels for complex prompts. Suggestions are projections, and the worker remains authoritative. A local history is private. Replay requires the same seed, decks, engine version and actions. No online trust or authentication boundary is provided.

For Lorcana use lorcanaPort with the worker and pass an action index or "pass". For each remaining game, implement MatchPort using its own projected state, decision owner, final result and validated worker submission. Update revision on every frame. Add a native test for a legal play, an invalid target, a response window, a hidden hand and a completed match before connecting the live route.
