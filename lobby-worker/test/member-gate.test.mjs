import assert from "node:assert/strict";
import test from "node:test";

import { checkMember, memberRefusal, sessionToken } from "../src/member-gate.ts";

const env = { SUPABASE_URL: "https://ref.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" };

function answering(status, body) {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, fetcher };
}

test("reads the token from a Bearer header or the auth.* subprotocol", () => {
  const bearer = new Request("https://x/", { headers: { Authorization: "Bearer abc.def.ghi" } });
  assert.equal(sessionToken(bearer), "abc.def.ghi");
  const ws = new Request("https://x/", { headers: { "Sec-WebSocket-Protocol": "commandtable.v1, auth.abc.def.ghi" } });
  assert.equal(sessionToken(ws), "abc.def.ghi");
  assert.equal(sessionToken(new Request("https://x/")), null);
});

test("an active member passes; the caller's own token is what Supabase sees", async () => {
  const { calls, fetcher } = answering(200, true);
  assert.equal(await checkMember("tok", env, fetcher), "member");
  assert.equal(calls[0].url, "https://ref.supabase.co/rest/v1/rpc/is_active_member");
  assert.equal(calls[0].init.headers.Authorization, "Bearer tok");
  assert.equal(memberRefusal("member"), null);
});

test("disabled or non-members get 403, bad tokens 401, missing token 401", async () => {
  assert.equal(await checkMember("tok", env, answering(200, false).fetcher), "not_member");
  assert.equal(await checkMember("tok", env, answering(401, {}).fetcher), "unauthenticated");
  assert.equal(await checkMember(null, env, answering(200, true).fetcher), "unauthenticated");
  assert.equal(memberRefusal("not_member").status, 403);
  assert.equal(memberRefusal("unauthenticated").status, 401);
});

test("fails closed when Supabase is unreachable or unconfigured", async () => {
  const down = async () => { throw new Error("network"); };
  assert.equal(await checkMember("tok", env, down), "unavailable");
  assert.equal(await checkMember("tok", env, answering(500, {}).fetcher), "unavailable");
  assert.equal(await checkMember("tok", {}, answering(200, true).fetcher), "unavailable");
  assert.equal(memberRefusal("unavailable").status, 503);
});
