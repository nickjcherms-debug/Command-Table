// node --test reports-worker/
import assert from "node:assert/strict";
import { test } from "node:test";

import worker, { groupByCard } from "./index.js";

const post = (body, key = "k") =>
  new Request("https://x/triage", { method: "POST", headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body) });

globalThis.fetch = async () => new Response(JSON.stringify({ name: "Mana Drain", mana_cost: "{U}{U}", type_line: "Instant", oracle_text: "Counter target spell." }));

test("groups reports by card", () => {
  const groups = groupByCard([
    { id: 1, game: "mtg", card_name: "Mana Drain", oracle_id: "o1" },
    { id: 2, game: "mtg", card_name: "Mana Drain", oracle_id: "o1" },
    { id: 3, game: "mtg", card_name: "Windfall", oracle_id: "" },
  ]);
  assert.deepEqual(groups.map((g) => g.reports.map((r) => r.id)), [[1, 2], [3]]);
});

test("refuses a wrong key", async () => {
  const res = await worker.fetch(post({ reports: [] }, "nope"), { REPORT_WORKER_KEY: "k" });
  assert.equal(res.status, 403);
});

test("an unsupported ability is confirmed without asking the model", async () => {
  let asked = false;
  const env = { REPORT_WORKER_KEY: "k", AI: { run: async () => ((asked = true), { response: '{"verdict":"not_a_bug"}' }) } };
  const res = await worker.fetch(post({ reports: [{ id: 7, game: "mtg", card_name: "Mana Drain", oracle_id: "", supported: 1, total: 2 }] }), env);
  const { results } = await res.json();
  assert.equal(asked, false);
  assert.equal(results[0].verdict, "confirmed");
  assert.match(results[0].oracle_text, /Counter target spell/);
});

test("follows the model, and confirms when the model fails", async () => {
  const report = { id: 8, game: "mtg", card_name: "Mana Drain", oracle_id: "", supported: 2, total: 2, note: "lol" };
  let env = { REPORT_WORKER_KEY: "k", AI: { run: async () => ({ response: 'Sure: {"verdict":"not_a_bug","reason":"spam"}' }) } };
  let { results } = await (await worker.fetch(post({ reports: [report] }), env)).json();
  assert.deepEqual([results[0].verdict, results[0].reason], ["not_a_bug", "spam"]);

  env = { REPORT_WORKER_KEY: "k", AI: { run: async () => { throw new Error("quota"); } } };
  ({ results } = await (await worker.fetch(post({ reports: [report] }), env)).json());
  assert.equal(results[0].verdict, "confirmed");
});

test("other games are checked against the card text sent with the report, not Scryfall", async () => {
  let prompt = "";
  let scryfall = false;
  const saved = globalThis.fetch;
  globalThis.fetch = async () => ((scryfall = true), new Response("{}"));
  const env = {
    REPORT_WORKER_KEY: "k",
    AI: { run: async (_model, { messages }) => ((prompt = messages[1].content), { response: '{"verdict":"confirmed","reason":"check the Shift cost"}' }) },
  };
  const report = { id: 9, game: "lorcana", card_name: "Elsa - Spirit of Winter", oracle_id: "ELS-1", card_text: "Shift 6\nDEEP FREEZE When you play this character, exert up to 2 chosen characters.", note: "shift costs 7" };
  const { results } = await (await worker.fetch(post({ reports: [report] }), env)).json();
  globalThis.fetch = saved;
  assert.equal(scryfall, false);
  assert.match(prompt, /DEEP FREEZE/);
  assert.match(results[0].oracle_text, /Shift 6/);
});
