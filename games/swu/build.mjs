// Builds Karabast's Star Wars: Unlimited engine (forceteki, MIT) at the commit
// pinned in upstream.json and plays AI-vs-AI matches on it.
//
//   node games/swu/build.mjs           fetch, install, download card data, compile,
//                                      bundle the engine for the browser, pack the card data
//   node games/swu/build.mjs --smoke   ...and play random AI-vs-AI matches in Node and Chromium
//   node games/swu/build.mjs --client  ...and copy both files into client/public/swu/ for /swu
//   SWU_REUSE_UPSTREAM=1 node games/swu/build.mjs --smoke   reuse the last build offline
//
// Needs Node 26 (forceteki's engines field) and network access to the official
// card API (back.starwarsunlimited.com), which forceteki's `get-cards` reads.
// Card text and art belong to their publishers; the card data is downloaded at
// build time and never committed.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, "upstream.json"), "utf8"));
const upstream = join(here, ".upstream");
const cardsDir = join(upstream, "test", "json");
const engineFile = join(here, "dist", "swu-engine.js");
const cardsFile = join(here, "dist", "swu-cards.json");
const clientDir = join(here, "..", "..", "client", "public", "swu");
// Seeds whose random matches finish; random play still trips rare upstream errors (see README).
const SMOKE_SEEDS = ["commandtable-smoke-1", "commandtable-smoke-4", "commandtable-smoke-5"];

function run(cmd, args, cwd = here, env = {}) {
  execFileSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
}

function fetchUpstream() {
  if (!existsSync(join(upstream, ".git"))) {
    mkdirSync(upstream, { recursive: true });
    run("git", ["init", "-q"], upstream);
    run("git", ["remote", "add", "origin", pin.repository], upstream);
  }
  console.log(`[swu] fetching forceteki ${pin.commit.slice(0, 12)}`);
  run("git", ["fetch", "-q", "--depth", "1", "origin", pin.commit], upstream);
  run("git", ["checkout", "-q", "--force", "FETCH_HEAD"], upstream);
  run("git", ["clean", "-q", "-fdx", "-e", "node_modules", "-e", "test/json"], upstream);
}

function build() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major !== 26) throw new Error(`forceteki needs Node 26; this is Node ${process.versions.node}`);
  run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], upstream);
  skipUnnumberedCards();
  keepCardImages();
  // Card data comes from the official API; forceteki checks its hash against the build.
  run("npm", ["run", "get-cards"], upstream);
  run("npm", ["run", "build"], upstream);
  rmSync(join(upstream, "commandtable"), { recursive: true, force: true });
  cpSync(join(here, "overlay"), join(upstream, "commandtable"), { recursive: true });
}

/**
 * The official API can list a card before it has a card number (a preview card).
 * forceteki's get-cards stops on such a record, which stops every deploy; skip the
 * printing with a warning instead. The engine has no class for an unreleased card.
 */
export function skipUnnumberedCards(file = join(upstream, "scripts", "cardData", "fetchCardData.ts")) {
  const source = readFileSync(file, "utf8");
  const loop = "    for (const printing of sortedPrintings) {\n";
  const skip = "        if (printing.card.cardUID == null || printing.card.cardUID === '') { console.warn(`[get-cards] skipping ${printing.card.title} (${printing.card.id}): no cardUID yet`); continue; }\n";
  if (source.includes(loop + skip)) return;
  if (!source.includes(loop)) throw new Error("forceteki's fetchCardData.ts changed shape; update skipUnnumberedCards");
  writeFileSync(file, source.replace(loop, loop + skip));
}

/**
 * forceteki drops the official records' picture links; have get-cards also write
 * them to test/json/_cardImages.json, keyed by card id. Printings come earliest
 * first and a card's id is its earliest printing's, so the first one seen is kept.
 */
export function keepCardImages(file = join(upstream, "scripts", "cardData", "fetchCardData.ts")) {
  let source = readFileSync(file, "utf8");
  if (source.includes("_cardImages.json")) return;
  const add = (anchor, text) => {
    if (!source.includes(anchor)) throw new Error("forceteki's fetchCardData.ts changed shape; update keepCardImages");
    source = source.replace(anchor, () => text);
  };
  const record = "        const recordId = printing.card.id;\n";
  add(record, record + "        cardImages[printing.card.cardUID.padStart(10, '0')] ??= cardImagesOf(printing);\n");
  const write = "    await writeOutputAsync(cards, mockCardNames);\n";
  add(write, write + "    await writeJsonAsync('_cardImages.json', cardImages);\n");
  const start = "function buildOfficialCards(";
  add(start, `const cardImages: Record<string, unknown> = {};\nconst cardImagesOf = ${cardImagesOf};\n${start}`);
  writeFileSync(file, source);
}

/** A printing's English pictures at table size: its front, and a leader's other side. */
export function cardImagesOf(printing) {
  const link = (side) => {
    const picture = side?.cardImage;
    const url = picture?.sizes?.w400?.url ?? picture?.url;
    return url ? new URL(url).href : null; // the API leaves spaces in its links
  };
  return { image: link(printing), backImage: link(printing.reverse) };
}

/**
 * forceteki's card index finds card classes by walking its folder at startup.
 * A bundle has no folder, so write a copy that requires each card file by name,
 * in the same order and with the same skips (files starting with `_`, `common/`).
 */
function writeStaticCardIndex() {
  const cardsRoot = join(upstream, "build", "server", "game", "cards");
  const walk = (dir) =>
    readdirSync(dir)
      .filter((name) => !name.startsWith("_"))
      .flatMap((name) => {
        const path = join(dir, name);
        if (lstatSync(path).isDirectory()) return path.endsWith(`${sep}common`) ? [] : walk(path);
        return name.endsWith(".js") && dir !== cardsRoot ? [path] : [];
      });
  const files = walk(cardsRoot).sort();
  const source = readFileSync(join(cardsRoot, "Index.js"), "utf8");
  const loop = "for (const filepath of allJsFiles(__dirname)) {\n    // eslint-disable-next-line @typescript-eslint/no-require-imports\n    const fileImported = require(filepath);";
  if (!source.includes(loop)) throw new Error("forceteki's cards/Index.js changed shape; update writeStaticCardIndex");
  const requires = files.map((f) => `  require(${JSON.stringify(`./${relative(cardsRoot, f).split(sep).join("/")}`)})`).join(",\n");
  const staticIndex = source
    .replace(/function allJsFiles[\s\S]*?\n}\n/, "")
    .replace(loop, `const allCardModules = [\n${requires}\n];\nfor (const fileImported of allCardModules) {\n    const filepath = "";`);
  writeFileSync(join(cardsRoot, "Index.static.js"), staticIndex);
  return { indexFile: join(cardsRoot, "Index.static.js"), count: files.length };
}

// Node modules the engine imports but never needs in a game: the snapshot
// serializer (structuredClone does the same job), the logger, and server-only code.
const browserShims = (indexFile) => ({
  name: "browser-shims",
  setup(build) {
    build.onResolve({ filter: /cards[\\/]Index(\.js)?$/ }, () => ({ path: indexFile }));
    build.onResolve({ filter: /^(node:)?(fs|http|https|os|util|zlib)$/ }, () => ({ path: "empty", namespace: "shim" }));
    build.onResolve({ filter: /^(node:)?v8$/ }, () => ({ path: "v8", namespace: "shim" }));
    build.onResolve({ filter: /(^|\/)logger(\.js)?$/ }, () => ({ path: "logger", namespace: "shim" }));
    // Karabast's client draws codes such as {keyword:raid:1} as icons; keep upstream's own words, which its tests use.
    build.onLoad({ filter: /TextHelper\.js$/ }, ({ path }) => {
      const source = readFileSync(path, "utf8");
      if (!source.includes("process.env.NODE_ENV === 'test'")) throw new Error("forceteki's TextHelper.js changed shape; update browserShims");
      return { loader: "js", contents: source.replaceAll("process.env.NODE_ENV === 'test'", "true") };
    });
    build.onResolve({ filter: /^path$/ }, () => ({ path: require.resolve("path-browserify", { paths: [upstream] }) }));
    build.onLoad({ filter: /.*/, namespace: "shim" }, ({ path }) => ({
      loader: "js",
      contents: {
        empty: "module.exports = {};",
        v8: "module.exports = { serialize: (value) => structuredClone(value), deserialize: (value) => structuredClone(value) };",
        logger:
          "const quiet = { info() {}, debug() {}, verbose() {}, silly() {}, warn: (...a) => console.warn(...a), error: (...a) => console.error(...a), child() { return quiet; } };\n" +
          "module.exports = { logger: quiet, jsonOnlyLogger: quiet };",
      }[path],
    }));
  },
});

async function bundle() {
  const esbuild = require("esbuild");
  const { indexFile, count } = writeStaticCardIndex();
  mkdirSync(dirname(engineFile), { recursive: true });
  await esbuild.build({
    entryPoints: [join(upstream, "commandtable", "browser.cjs")],
    outfile: engineFile,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    keepNames: true, // forceteki checks card class names for duplicates
    legalComments: "eof",
    define: { "process.env.NODE_ENV": '"production"', __dirname: '"/"' },
    banner: {
      js:
        `/*! Star Wars: Unlimited engine: forceteki ${pin.repository} @ ${pin.commit}\n${readFileSync(join(upstream, "LICENSE"), "utf8").replaceAll("*/", "* /")}*/\n` +
        'var process = globalThis.process ?? { env: {}, argv: [], version: "", versions: {}, platform: "browser", nextTick: (f, ...a) => queueMicrotask(() => f(...a)) };',
    },
    logLevel: "warning",
    plugins: [browserShims(indexFile)],
  });
  console.log(`[swu] wrote dist/swu-engine.js (${(statSync(engineFile).size / 1e6).toFixed(1)} MB, ${count} card files)`);
}

/** forceteki's card folder as one JSON file, for MemoryCardDataGetter.fromBundle. */
function packCards() {
  const read = (file) => JSON.parse(readFileSync(join(cardsDir, file), "utf8"));
  const cards = {};
  // Card data downloaded before pictures were kept has no _cardImages.json; those cards show text.
  const images = existsSync(join(cardsDir, "_cardImages.json")) ? read("_cardImages.json") : {};
  for (const file of readdirSync(join(cardsDir, "Card")).sort()) {
    const card = read(join("Card", file));
    cards[file.replace(/\.json$/, "")] = { ...card, ...images[card.id] };
  }
  const data = {
    cards,
    cardMap: read("_cardMap.json"),
    allNonLeaderCardTitles: read("_allNonLeaderCardTitles.json"),
    playableCardTitles: read("_playableCardTitles.json"),
    setCodeMap: read("_setCodeMap.json"),
    leaderNames: read("_leaderNames.json"),
  };
  writeFileSync(cardsFile, JSON.stringify(data));
  console.log(`[swu] wrote dist/swu-cards.json: ${Object.keys(cards).length} cards, ${Object.values(cards).filter((card) => card.image).length} with a picture (${(statSync(cardsFile).size / 1e6).toFixed(1)} MB)`);
}

function nodeMatch(seed) {
  // One process per match: forceteki keeps module-level state between games.
  const out = execFileSync(process.execPath, [join(upstream, "commandtable", "selfplay.cjs"), seed, cardsDir], { encoding: "utf8" });
  return JSON.parse(out.trim().split("\n").at(-1));
}

/** The same seeded match in headless Chromium, from the bundle and packed card data. */
async function browserMatch(seed) {
  const { chromium } = require("playwright");
  const files = { "/swu-engine.js": [engineFile, "text/javascript"], "/swu-cards.json": [cardsFile, "application/json"] };
  const server = createServer((req, res) => {
    const file = files[req.url];
    if (!file) return res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>swu smoke</title>");
    res.writeHead(200, { "content-type": file[1] }).end(readFileSync(file[0]));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage();
    await tab.goto(`http://127.0.0.1:${server.address().port}/`);
    return await tab.evaluate(async (matchSeed) => {
      const module = await import("/swu-engine.js");
      const engine = module.default ?? module;
      const data = await (await fetch("/swu-cards.json")).json();
      return engine.playMatch({ seed: matchSeed, getter: engine.MemoryCardDataGetter.fromBundle(data) });
    }, seed);
  } finally {
    await browser.close();
    server.close();
  }
}

function checkResult(label, result) {
  console.log(`[swu] ${label}: ${JSON.stringify(result)}`);
  if (!result.ended || !result.winner || ["concede", "playerLeft", "timeout"].includes(result.reason)) {
    throw new Error(`${label} did not end in a win by the game`);
  }
}

/** Every action the table could offer from one seat's view: the same reading the client does. */
export function viewActions(view) {
  const me = view.players[view.seat === "player_one" ? "p1" : "p2"];
  const prompt = me.promptState ?? {};
  const out = [];
  const cards = [];
  for (const player of Object.values(view.players)) {
    for (const pile of Object.values(player.cardPiles ?? {})) cards.push(...pile);
    cards.push(...(player.leaders ?? []), player.base);
  }
  const displayCards = prompt.displayCards ?? [];
  if (prompt.distributeAmongTargets) {
    const target = cards.find((c) => c?.selectable);
    out.push({ type: "distribute", values: target ? [{ uuid: target.uuid, amount: 1 }] : [] });
  } else if (prompt.selectNumber) {
    out.push({ type: "value", value: prompt.selectNumber.min });
  } else if ((prompt.dropdownListOptions ?? []).length > 0) {
    out.push(...prompt.dropdownListOptions.map((value) => ({ type: "value", value })));
  } else if (displayCards.length > 0) {
    for (const card of displayCards) {
      if (card.selectionState === "viewOnly") continue;
      for (const b of prompt.perCardButtons ?? []) out.push({ type: "perCard", arg: b.arg, cardUuid: card.cardUuid, method: b.method });
      if ((prompt.perCardButtons ?? []).length === 0 && card.selectionState === "selectable") out.push({ type: "value", value: card.cardUuid });
    }
  } else {
    for (const card of cards) if (card?.selectable) out.push({ type: "card", uuid: card.uuid });
  }
  for (const b of prompt.buttons ?? []) if (!b.disabled) out.push({ type: "button", arg: b.arg, uuid: b.uuid, method: b.method });
  return out;
}

/**
 * A person against the AI through the table's session API: the person reads
 * only their seat view and picks a random offered action. Checks the other
 * hand stays hidden, the view survives structuredClone, and the game ends.
 */
export async function checkSeatSession(engine, data, seed) {
  const getter = engine.MemoryCardDataGetter.fromBundle(data);
  const session = await engine.SwuSession.create({ seed, getter, leaders: [null, null], names: ["You", "AI"], seats: [{ kind: "human" }, { kind: "bot" }] });
  let n = 0;
  let pick = 7;
  for (; !session.ended() && n < 20000; n++) {
    const actors = session.actors();
    if (actors.length === 0) throw new Error("no seat can act and the game has not ended");
    if (actors.includes("player_one")) {
      const view = structuredClone(session.seatView("player_one"));
      if (view.players.p2.cardPiles.hand.some((c) => c.name)) throw new Error("the AI's hand is visible");
      const code = JSON.stringify(view).match(/\{(keyword|trait|resource):[^}]*\}|:(vigilance|command|aggression|cunning|villainy|heroism):/);
      if (code) throw new Error(`a raw text code reached the player: ${code[0]}`);
      const actions = viewActions(view);
      if (actions.length === 0) throw new Error(`the person must act but has no actions: ${JSON.stringify(view.players.p1.promptState).slice(0, 300)}`);
      pick = (pick * 1103515245 + 12345) % 2147483648;
      const result = session.act("player_one", actions[pick % actions.length]);
      if (!result.success) throw new Error(`person: ${result.error}`);
    } else {
      session.stepBot();
    }
  }
  const final = session.seatView("player_one");
  const summary = { winner: final.winner ?? null, reason: final.endReason, steps: n };
  console.log(`[swu] person vs AI session: ${JSON.stringify(summary)}`);
  if (!final.ended || !final.winner) throw new Error("the session game ended without a winner");
  if (!final.cues.some((cue) => cue.kind === "damage" && cue.cardId && cue.amount > 0)) throw new Error("the match has no damage cue for the table's effects");
  if (final.cues.some((cue) => ["draw", "resource"].includes(cue.kind) && cue.cardId)) throw new Error("a cue names a hidden card");
  return summary;
}

/**
 * An imported SWUDB deck: built from the card data (a leader, a base and 50
 * ordinary cards), it must pass the deck check, a short one must not, and a
 * session started with it must put that leader in play.
 */
export async function checkImportedDeck(engine, data) {
  const getter = engine.MemoryCardDataGetter.fromBundle(data);
  const setCode = (card) => `${card.setId.set}_${String(card.setId.number).padStart(3, "0")}`;
  const cards = Object.values(data.cards).filter((card) => card.setId && data.setCodeMap[setCode(card)] && !card.types.includes("token"));
  const code = (type) => setCode(cards.find((card) => card.types.includes(type)));
  const leaderCard = cards.find((card) => card.types.includes("leader"));
  const leader = setCode(leaderCard);
  const main = cards.filter((card) => card.types.includes("unit")).slice(0, 17).map((card) => ({ id: setCode(card), count: 3 }));
  const deck = (list) => JSON.stringify({ metadata: { name: "Smoke deck" }, leader: { id: leader, count: 1 }, base: { id: code("base"), count: 1 }, deck: list });
  const good = await engine.checkDeck(getter, deck(main));
  if (!good.ok || good.cards !== 51) throw new Error(`the imported deck failed its check: ${JSON.stringify(good)}`);
  const short = await engine.checkDeck(getter, deck(main.slice(0, 3)));
  if (short.ok) throw new Error("a 9-card deck passed the deck check");
  if ((await engine.checkDeck(getter, "not json")).ok) throw new Error("text that isn't a decklist passed the deck check");
  const session = await engine.SwuSession.create({
    seed: "commandtable-smoke-deck",
    getter,
    leaders: [null, null],
    decks: [deck(main), null],
    names: ["You", "AI"],
    seats: [{ kind: "human" }, { kind: "bot" }],
  });
  const view = session.seatView("player_one");
  if (!JSON.stringify(view.players.p1).includes(leaderCard.title)) throw new Error(`the imported leader ${leaderCard.title} is not in play`);
  console.log(`[swu] imported deck: ${good.cards} cards, leader ${leaderCard.title} in play`);
}

async function smoke() {
  const results = SMOKE_SEEDS.map((seed) => {
    const result = nodeMatch(seed);
    checkResult(`node match ${seed}`, result);
    return result;
  });
  const browser = await browserMatch(SMOKE_SEEDS[0]);
  checkResult(`chromium match ${SMOKE_SEEDS[0]}`, browser);
  // Same seed, same card data: the bundle must play the very match the Node build did.
  if (JSON.stringify(browser) !== JSON.stringify(results[0])) throw new Error("the browser bundle played a different match than Node");
  const module = await import(engineFile);
  const engine = module.default ?? module;
  const data = JSON.parse(readFileSync(cardsFile, "utf8"));
  // The API can move its picture links without failing the build; tokens have none.
  const pictured = Object.values(data.cards).filter((card) => card.image).length;
  if (existsSync(join(cardsDir, "_cardImages.json")) && pictured < Object.keys(data.cards).length * 0.9) throw new Error(`only ${pictured} cards have a picture; check cardImagesOf`);
  await checkSeatSession(engine, data, "commandtable-smoke-session");
  await checkImportedDeck(engine, data);
  console.log(`[swu] ${SMOKE_SEEDS.length} Node matches and the browser replay finished with a winner`);
}

function copyToClient() {
  rmSync(clientDir, { recursive: true, force: true });
  mkdirSync(clientDir, { recursive: true });
  const tag = pin.commit.slice(0, 12);
  // The content is in the names too: the deploy caches these files for a year.
  const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 8);
  const file = `engine-${tag}-${hash(engineFile)}.js`;
  const cards = `cards-${tag}-${hash(cardsFile)}.json`;
  cpSync(engineFile, join(clientDir, file));
  cpSync(cardsFile, join(clientDir, cards));
  writeFileSync(join(clientDir, "engine.json"), `${JSON.stringify({ file, cards, commit: pin.commit })}\n`);
  console.log(`[swu] copied to client/public/swu/${file} and ${cards}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // SWU_REUSE_UPSTREAM=1 keeps an existing .upstream build and its card data (no
  // network): for working on the overlay without re-downloading everything.
  if (process.env.SWU_REUSE_UPSTREAM === "1") {
    rmSync(join(upstream, "commandtable"), { recursive: true, force: true });
    cpSync(join(here, "overlay"), join(upstream, "commandtable"), { recursive: true });
  } else {
    fetchUpstream();
    build();
  }
  await bundle();
  packCards();
  if (process.argv.includes("--smoke")) await smoke();
  if (process.argv.includes("--client")) copyToClient();
}
