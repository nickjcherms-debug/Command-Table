// Browser stand-ins for the Node built-ins the Aegis engine imports.
//
// The engine only needs real behaviour from a few of them:
// - crypto: SHA-256 and HMAC-SHA256 drive the seeded shuffles, so they must be
//   exact (and synchronous). @noble/hashes gives byte-identical digests.
// - async_hooks: AsyncLocalStorage scopes engine work. The browser has no async
//   context, so this keeps a synchronous stack; see README.md, "Known limits".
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
class SyncScopeStack {
  #stack = [];
  run(store, callback, ...args) {
    this.#stack.push(store);
    try {
      return callback(...args);
    } finally {
      this.#stack.pop();
    }
  }
  getStore() {
    return this.#stack[this.#stack.length - 1];
  }
  enterWith(store) {
    this.#stack.push(store);
  }
  disable() {
    this.#stack = [];
  }
}

// Under Node (tests of this bundle) use the real thing, so a run there can be
// compared with the browser's synchronous stack.
export const AsyncLocalStorage =
  globalThis.process?.getBuiltinModule?.("node:async_hooks")?.AsyncLocalStorage ?? SyncScopeStack;

export default {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
};
