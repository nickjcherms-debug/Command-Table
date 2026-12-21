import assert from "node:assert/strict";
import test from "node:test";

import { QUEUE_ID, QuickMatchQueue, roomCode } from "../src/quick-match.ts";

test("the first seeker waits and the second is paired with them", () => {
  const open = new Set(["a", "b", "c"]);
  const queue = new QuickMatchQueue((peer) => open.has(peer));
  assert.equal(queue.join("a"), null);
  assert.equal(queue.join("b"), "a");
  assert.equal(queue.join("c"), null, "a pair leaves the queue empty");
});

test("a seeker who left, or whose socket closed, is never paired", () => {
  const open = new Set(["a", "b", "c"]);
  const queue = new QuickMatchQueue((peer) => open.has(peer));
  queue.join("a");
  queue.leave("a");
  assert.equal(queue.join("b"), null);
  open.delete("b");
  assert.equal(queue.join("c"), null, "b closed without a leave event");
  assert.equal(queue.join("c"), null, "no one is paired with themselves");
});

test("room codes use the client's alphabet and length", () => {
  assert.match(roomCode(), /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
  assert.equal(roomCode(() => 0), "AAAAA");
});

test("queues are game table protocol ids", () => {
  for (const ok of ["swu-1", "lorcana-1", "fab-1", "gundam-1"]) assert.ok(QUEUE_ID.test(ok), ok);
  for (const bad of ["", "swu", "../x-1", "SWU-1", "a-1", "swu-1 ", "x".repeat(17) + "-1"]) assert.ok(!QUEUE_ID.test(bad), bad);
});
