#!/usr/bin/env node
// Builds the browser Flesh and Blood engine and its card database from the
// pinned tcg-engines commit.
//
//   node games/fab/build.mjs            fetch (if needed), install, bundle, write the card database
//   node games/fab/build.mjs --smoke    ...and play AI-vs-AI matches in Node and in Chromium
//   node games/fab/build.mjs --client   ...and copy the engine and card database into client/public/fab/
//
// Output (gitignored): games/fab/dist/fab-engine.js (ES module) and
// games/fab/dist/fab-cards.json (every card: text, stats, legality, image, and
// whether the engine can play it). The upstream source is fetched into
// games/fab/.upstream (gitignored) and never committed; upstream.json pins it.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, "upstream.json"), "utf8"));
const upstream = join(here, ".upstream");
const workspace = join(upstream, "submodules", "flesh-and-blood");
const enginePkg = join(workspace, "packages", "engine");
const generated = join(workspace, "packages", "cards", "src", "generated");
const overlayDir = join(enginePkg, "__commandtable");
const outFile = join(here, "dist", "fab-engine.js");
const cardsFile = join(here, "dist", "fab-cards.json");
const clientDir = join(here, "..", "..", "client", "public", "fab");
const require = createRequire(import.meta.url);

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, CI: "1" } });
const git = (args) => execFileSync("git", ["-C", upstream, ...args], { encoding: "utf8" }).trim();

function fetchUpstream() {
  if (existsSync(join(upstream, ".git"))) {
    if (git(["rev-parse", "HEAD"]) === pin.commit) return false;
  } else {
    mkdirSync(upstream, { recursive: true });
    git(["init", "-q"]);
    git(["remote", "add", "origin", pin.repository]);
    // Only Flesh and Blood and the one shared package its types use, not the other games.
    git(["sparse-checkout", "set", "submodules/flesh-and-blood", "submodules/agnostic-simulator/packages/card-model"]);
  }
  console.log(`[fab] fetching tcg-engines ${pin.commit.slice(0, 12)}`);
  run("git", ["-C", upstream, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", pin.commit]);
  run("git", ["-C", upstream, "checkout", "-q", "--force", "FETCH_HEAD"]);
  run("git", ["-C", upstream, "clean", "-q", "-fdx", "-e", "node_modules"]);
  return true;
}

function install() {
  const pinned = JSON.parse(readFileSync(join(workspace, "package.json"), "utf8")).packageManager ?? "pnpm@10";
  run("npx", ["-y", pinned, "install", "--ignore-scripts", "--no-frozen-lockfile", "--filter", "@tcg/flesh-and-blood-engine..."], workspace);
}

function placeOverlay() {
  rmSync(overlayDir, { recursive: true, force: true });
  cpSync(join(here, "overlay"), overlayDir, { recursive: true });
}

// Upstream's @tcg/* packages export built files from dist/, which the install
// never builds; bundle their TypeScript sources (each export's "types" entry).
const tcgSourcePlugin = {
  name: "tcg-sources",
  setup(build) {
    build.onResolve({ filter: /^@tcg\// }, ({ path, resolveDir }) => {
      const [scope, name, ...rest] = path.split("/");
      const pkgDir = dirname(require.resolve(`${scope}/${name}/package.json`, { paths: [resolveDir] }));
      const exportsMap = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).exports ?? {};
      const entry = exportsMap[rest.length ? `./${rest.join("/")}` : "."];
      const target = typeof entry === "string" ? entry : (entry?.types ?? entry?.default);
      if (!target) return undefined;
      return { path: join(pkgDir, target) };
    });
    // The engine reads printings for set and format checks, not for their
    // image links and artist credits (most of the 13 MB); the deck builder gets
    // those from fab-cards.json instead.
    build.onLoad({ filter: /flesh-and-blood-printings\.json$/ }, ({ path }) => {
      const full = JSON.parse(readFileSync(path, "utf8"));
      const drop = new Set(["imageUrl", "boardImageUrl", "artists", "externalIds"]);
      const slim = Object.fromEntries(
        Object.entries(full.printingsByCanonicalId).map(([id, list]) => [
          id,
          list.map((printing) => Object.fromEntries(Object.entries(printing).filter(([key]) => !drop.has(key)))),
        ]),
      );
      return { contents: JSON.stringify({ ...full, printingsByCanonicalId: slim }), loader: "json" };
    });
  },
};

async function bundle() {
  const esbuild = require("esbuild");
  mkdirSync(dirname(outFile), { recursive: true });
  await esbuild.build({
    entryPoints: [join(overlayDir, "entry.ts")],
    outfile: outFile,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    legalComments: "eof",
    banner: {
      js: `/*! Flesh and Blood engine: tcg-engines ${pin.repository} @ ${pin.commit}\n${readFileSync(join(upstream, "LICENSE"), "utf8").replaceAll("*/", "* /")}*/`,
    },
    logLevel: "warning",
    tsconfig: join(enginePkg, "tsconfig.json"),
    nodePaths: [join(enginePkg, "node_modules"), join(workspace, "node_modules")],
    plugins: [tcgSourcePlugin],
  });
  console.log(`[fab] wrote ${relative(process.cwd(), outFile)} (${(statSync(outFile).size / 1e6).toFixed(1)} MB)`);
}

/**
 * One record per card, for the deck builder and card viewer. Text and stats
 * come from the engine's pinned copy of the-fab-cube data; the image is the
 * first English printing's. `playable` says whether the engine has rules for it.
 */
export function buildCardDatabase(cardData, printings, playableIds) {
  return {
    game: "fab",
    source: cardData.provenance,
    cards: cardData.cards.map((card) => {
      const printing = (printings[card.canonicalId] ?? []).find((p) => p.locale === "en-US" && p.imageUrl);
      return {
        id: card.canonicalId,
        name: card.name,
        types: card.types,
        typeText: card.typeText,
        text: card.functionalTextPlain ?? "",
        keywords: card.cardKeywords,
        ...Object.fromEntries(["pitch", "cost", "power", "defense", "health", "intelligence", "arcane"].filter((k) => card[k] !== undefined).map((k) => [k, card[k]])),
        legalities: card.legalities ?? {},
        image: printing?.imageUrl ?? null,
        printing: printing ? `${printing.setCode} ${printing.collectorNumber}` : null,
        playable: playableIds.has(card.canonicalId),
      };
    }),
  };
}

async function writeCardDatabase(engine) {
  const cardData = JSON.parse(readFileSync(join(generated, "flesh-and-blood-card-data.json"), "utf8"));
  const printings = JSON.parse(readFileSync(join(generated, "flesh-and-blood-printings.json"), "utf8")).printingsByCanonicalId;
  const db = buildCardDatabase(cardData, printings, new Set(engine.PLAYABLE_CARD_IDS));
  writeFileSync(cardsFile, JSON.stringify(db));
  const playable = db.cards.filter((c) => c.playable).length;
  console.log(`[fab] wrote ${relative(process.cwd(), cardsFile)}: ${db.cards.length} cards, ${playable} playable (${(statSync(cardsFile).size / 1e6).toFixed(1)} MB)`);
}

function checkMatch(label, result) {
  console.log(`[fab] ${label}:`, JSON.stringify(result));
  if (result.crashed || result.error) throw new Error(`${label} failed: ${result.crashed ?? result.error}`);
  if (result.termination !== "life" || !result.winner) throw new Error(`${label}: the match ended without a winner (${result.termination})`);
}

/**
 * A person against the AI through the table's session API: the person always
 * takes their first listed action. Checks the seat view hides the other hand,
 * offers actions exactly when the engine waits on the person, and survives
 * postMessage.
 */
export function checkSeatSession(engine, seed, decks) {
  const session = new engine.FabSession({ seed, decks, seats: [{ kind: "human" }, { kind: "bot", level: "normal" }] });
  let steps = 0;
  while (!session.ended() && steps++ < 3000) {
    const actor = session.actor();
    if (!actor) throw new Error("no seat can act and the game has not ended");
    if (session.isBot(actor)) {
      const step = session.stepBot();
      if (step.error) throw new Error(`bot: ${step.error}`);
      continue;
    }
    const view = structuredClone(engine.seatView(session, actor));
    const leak = view.log.find((line) => /^\{player_two\} drew: /.test(line.text));
    if (leak) throw new Error(`the person's log names the AI's hidden cards: ${leak.text}`);
    if (view.actions.length === 0) throw new Error("the person must act but has no actions");
    if (view.players.player_two.hand.some((card) => card !== null)) throw new Error("the AI's hand is visible");
    const result = session.actAt(actor, 0, view.stateId);
    if (!result.success) throw new Error(`person: ${result.error}`);
  }
  const final = engine.seatView(session, "player_one");
  if (final.log.length === 0) throw new Error("the game log is empty");
  if (!final.cues.some((cue) => cue.kind === "attack")) throw new Error("the match has no attack cue for the table's effects");
  const summary = { winner: final.winner ?? null, termination: final.endReason, steps };
  console.log("[fab] person vs AI session:", JSON.stringify(summary));
  if (!final.ended || !final.winner) throw new Error(`the session game ended without a winner (${final.endReason})`);
  return summary;
}

/** The power and defense a seat sees right before a pass resolves damage are the ones the engine then uses. */
export function checkCombatTotals(engine) {
  const session = new engine.FabSession({ seed: "commandtable-smoke-combat", decks: [engine.PREBUILT_DECKS[3].id, engine.PREBUILT_DECKS[11].id], seats: [{ kind: "human" }, { kind: "human" }] });
  let rng = 3;
  let compared = 0;
  for (let step = 0; !session.ended() && step < 3000; step += 1) {
    const actor = session.actor();
    const view = engine.seatView(session, actor);
    rng = (rng * 1103515245 + 12345) % 2 ** 31;
    const action = view.actions[(rng >> 8) % view.actions.length];
    const link = () => session.runtime.getState().combat?.activeLink;
    const attack = link()?.resolvedAttackLki ? undefined : link()?.activeAttack.sourceObjectId;
    session.actAt(actor, action.index, view.stateId);
    const resolved = link()?.resolvedAttackLki;
    if (!attack || !resolved || action.move !== "pass" || link().activeAttack.sourceObjectId !== attack) continue;
    const { power, defense } = view.combat.active;
    if (power !== resolved.power || defense !== resolved.totalDefense) throw new Error(`combat totals: shown ${power}-${defense}, resolved ${resolved.power}-${resolved.totalDefense}`);
    compared += 1;
  }
  if (compared < 3) throw new Error(`combat totals: only ${compared} attacks compared`);
  console.log(`[fab] combat totals: ${compared} attacks match`);
}

/** A prebuilt deck pasted back in must pass the deck check and play; broken lists must not pass. */
export function checkImportedDeck(engine) {
  const text = engine.prebuiltDeckText(engine.PREBUILT_DECKS[5].id);
  const good = engine.checkDeck(text);
  if (!good.ok) throw new Error(`a prebuilt deck pasted back failed its check: ${JSON.stringify(good)}`);
  const lines = text.split("\n");
  const short = engine.checkDeck(lines.slice(0, lines.indexOf("Deck cards") + 4).join("\n"));
  if (short.ok || short.errors.some((error) => error.startsWith("no hero"))) throw new Error(`a short deck passed the deck check: ${JSON.stringify(short)}`);
  if (engine.checkDeck(`${text}\n3x Not A Real Card (red)`).ok) throw new Error("an unknown card passed the deck check");
  console.log(`[fab] imported deck: ${good.cards} cards checked`);
  return checkSeatSession(engine, "commandtable-smoke-imported", [text, engine.PREBUILT_DECKS[9].id]);
}

async function smoke(engine) {
  for (const [i, seed] of ["commandtable-smoke-1", "commandtable-smoke-2"].entries()) {
    checkMatch(`node bot match ${i + 1}`, engine.playBotMatch({ seed, decks: [engine.PREBUILT_DECKS[i].id, engine.PREBUILT_DECKS[i + 2].id] }));
  }
  checkSeatSession(engine, "commandtable-smoke-session", [engine.PREBUILT_DECKS[5].id, engine.PREBUILT_DECKS[9].id]);
  checkImportedDeck(engine);
  checkCombatTotals(engine);
  const { chromium } = require(process.env.FAB_PLAYWRIGHT ?? "playwright");
  const { createServer } = await import("node:http");
  const page = `<script type="module">
    import { playBotMatch } from "/engine.js";
    import { PREBUILT_DECKS } from "/engine.js";
    try { window.result = playBotMatch({ seed: "commandtable-smoke-1", decks: [PREBUILT_DECKS[0].id, PREBUILT_DECKS[2].id] }); }
    catch (e) { window.result = { crashed: String(e?.stack ?? e) }; }
  </script>`;
  const server = createServer((req, res) => {
    const js = req.url === "/engine.js";
    res.setHeader("content-type", js ? "text/javascript" : "text/html");
    res.end(js ? readFileSync(outFile) : page);
  });
  await new Promise((ok) => server.listen(0, ok));
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage();
    const errors = [];
    tab.on("pageerror", (e) => errors.push(String(e)));
    // The match runs while the page loads, so don't wait for the load event.
    await tab.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "commit" });
    await tab.waitForFunction(() => window.result, null, { timeout: 420_000 });
    const result = await tab.evaluate(() => window.result);
    if (errors.length) result.crashed ??= errors.join("\n");
    checkMatch("chromium bot match", result);
  } finally {
    await browser.close();
    server.close();
  }
}

function copyToClient() {
  rmSync(clientDir, { recursive: true, force: true });
  mkdirSync(clientDir, { recursive: true });
  const tag = pin.commit.slice(0, 12);
  // The hash keeps a cached bundle from outliving a change to the overlay.
  const hash = createHash("sha256").update(readFileSync(outFile)).digest("hex").slice(0, 8);
  const file = `engine-${tag}-${hash}.js`;
  const cards = `cards-${tag}.json`;
  cpSync(outFile, join(clientDir, file));
  cpSync(cardsFile, join(clientDir, cards));
  writeFileSync(join(clientDir, "engine.json"), `${JSON.stringify({ file, cards, commit: pin.commit })}\n`);
  console.log(`[fab] copied to client/public/fab/${file} and ${cards}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = new Set(process.argv.slice(2));
  const fetched = fetchUpstream();
  if (fetched || !existsSync(join(workspace, "node_modules"))) install();
  placeOverlay();
  await bundle();
  const engine = await import(pathToFileURL(outFile).href);
  await writeCardDatabase(engine);
  if (args.has("--smoke")) await smoke(engine);
  if (args.has("--client")) copyToClient();
}
