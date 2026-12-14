// Browser stand-ins for the Node built-ins the Aegis engine imports.
//
// The engine only needs real behaviour from a few of them:
// - crypto: SHA-256 and HMAC-SHA256 drive the seeded shuffles, so they must be
//   exact (and synchronous). @noble/hashes gives byte-identical digests.
// - async_hooks: AsyncLocalStorage scopes engine work. The browser has no async
//   context, so AsyncLocalStorage below propagates its own; see README.md.
// Everything else (file logs, replay files, worker threads) is server plumbing
// the browser build never uses, so it becomes a no-op or a clear error.
import { hmac } from "@noble/hashes/hmac";
import { sha256 } from "@noble/hashes/sha256";

const encoder = new TextEncoder();
const toBytes = (value) => (typeof value === "string" ? encoder.encode(value) : value);
const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

// Node's digest() returns a Buffer; the engine reads it with readUInt32BE.
const asBuffer = (bytes) => (globalThis.Buffer ? globalThis.Buffer.from(bytes) : bytes);

function hasher(finish) {
  const parts = [];
  return {
    update(value) {
      parts.push(toBytes(value));
      return this;
    },
    digest(encoding) {
      const length = parts.reduce((sum, part) => sum + part.length, 0);
      const all = new Uint8Array(length);
      let offset = 0;
      for (const part of parts) {
        all.set(part, offset);
        offset += part.length;
      }
      const out = finish(all);
      return encoding === "hex" ? toHex(out) : asBuffer(out);
    },
  };
}

export const createHash = () => hasher((data) => sha256(data));
export const createHmac = (_algorithm, key) => hasher((data) => hmac(sha256, toBytes(key), data));
export const randomBytes = (size) => asBuffer(globalThis.crypto.getRandomValues(new Uint8Array(size)));
export const randomUUID = () => globalThis.crypto.randomUUID();

const reported = new Set();
const unavailable = (what) => (...args) => {
  const detail = `${what}(${String(args[0] ?? "")})`;
  if (!reported.has(detail)) {
    reported.add(detail);
    console.warn(`[digimon] ${detail} is not available in the browser build`);
  }
  throw new Error(`${detail} is not available in the browser build of the Digimon engine`);
};

// fs / fs/promises: server-side logs and replay files only.
export const readFileSync = unavailable("fs.readFileSync");
export const statSync = unavailable("fs.statSync");
export const existsSync = () => false;
export const writeFileSync = () => {};
export const mkdirSync = () => {};
export const readdirSync = () => [];
export const rmSync = () => {};
export const createWriteStream = () => ({
  write: () => true,
  end() {},
  destroy() {},
  on() {
    return this;
  },
  once() {
    return this;
  },
  off() {
    return this;
  },
});
export const readFile = async () => unavailable("fs.readFile")();
export const stat = async () => unavailable("fs.stat")();
export const appendFile = async () => {};
export const mkdir = async () => {};
export const readdir = async () => [];
export const rm = async () => {};

// path / url / os / util
export const sep = "/";
export const join = (...parts) => parts.join("/");
export const resolve = (...parts) => parts.join("/");
export const relative = (_from, to) => to;
export const dirname = (path) => path;
export const fileURLToPath = (url) => String(url);
export const tmpdir = () => "/tmp";
export const cpus = () => [];
export const availableParallelism = () => 1;
export const setPriority = () => {};
export const promisify = (fn) => fn;
export const inspect = (value) => String(value);
export const isDeepStrictEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// assert/strict (imported by a few dev-only paths)
export const ok = () => {};
export const equal = () => {};
export const deepEqual = () => {};
export const strict = { ok, equal, deepEqual };

// perf_hooks
export const performance = globalThis.performance;

// worker_threads: the bot's search runs on the calling thread instead
// (overlay/runLiveSearchInThread.ts), and the whole engine already runs in a
// Web Worker in the client.
export const isMainThread = true;
export const parentPort = null;
export const workerData = null;
export class Worker {
  constructor() {
    throw new Error("worker_threads is not available in the browser build of the Digimon engine");
  }
}

// async_hooks
//
// AsyncLocalStorage for the browser. Aegis tags work with scopes that span
// awaits (recomputeScope / ContinuousEffectScope.run(tier, async body)), so a
// scope has to follow the continuation, as Node's does. The bundle is built with
// async/await lowered to promise chains (build.mjs), so every await goes through
// Promise.prototype.then: each reaction runs in the context that was current when
// it was registered. setTimeout and queueMicrotask callbacks do the same.
let current; // Map<BrowserAsyncLocalStorage, store> | undefined

function bound(fn, context) {
  if (typeof fn !== "function") return fn;
  return function (...args) {
    const previous = current;
    current = context;
    try {
      return fn.apply(this, args);
    } finally {
      current = previous;
    }
  };
}

export class BrowserAsyncLocalStorage {
  run(store, callback, ...args) {
    const previous = current;
    current = new Map(previous);
    current.set(this, store);
    try {
      return callback(...args);
    } finally {
      current = previous;
    }
  }
  exit(callback, ...args) {
    const previous = current;
    current = new Map(previous);
    current.delete(this);
    try {
      return callback(...args);
    } finally {
      current = previous;
    }
  }
  getStore() {
    return current?.get(this);
  }
  enterWith(store) {
    current = new Map(current);
    current.set(this, store);
  }
  disable() {
    if (!current?.has(this)) return;
    current = new Map(current);
    current.delete(this);
  }
}

let propagating = false;
/** Make promise reactions and timers carry the current context. Idempotent. */
export function installContextPropagation(target = globalThis) {
  if (propagating) return;
  propagating = true;
  const then = target.Promise.prototype.then;
  target.Promise.prototype.then = function (onFulfilled, onRejected) {
    return then.call(this, bound(onFulfilled, current), bound(onRejected, current));
  };
  const setTimeoutFn = target.setTimeout;
  target.setTimeout = (callback, ...rest) => setTimeoutFn(bound(callback, current), ...rest);
  const queueMicrotaskFn = target.queueMicrotask;
  if (queueMicrotaskFn) target.queueMicrotask = (callback) => queueMicrotaskFn(bound(callback, current));
}

const nodeAsyncHooks = globalThis.process?.getBuiltinModule?.("node:async_hooks");
// Under Node (tests of this bundle) use the real thing, so a run there can be
// compared with the browser's.
if (!nodeAsyncHooks) installContextPropagation();
export const AsyncLocalStorage = nodeAsyncHooks?.AsyncLocalStorage ?? BrowserAsyncLocalStorage;

export default {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
};
