// Local-first queue for live game entry.
// Events are written to IndexedDB immediately and flushed to the backend
// whenever connectivity allows. Nothing entered is lost on reload or dropout.
import { supabase } from "@/integrations/supabase/client";
import type { GameEvent, Substitution } from "./types";

const DB_NAME = "courtflow";
const DB_VERSION = 2;
const OPS = "ops";
const CACHE = "cache";
const CONFLICTS = "conflicts";

type QueueOpBase = { id: string; revision?: number };
export type QueueOp = QueueOpBase & (
  | { kind: "insert_event"; payload: GameEvent }
  | { kind: "delete_event"; payload: { id: string; game_id: string } }
  | { kind: "update_event"; payload: Partial<GameEvent> & { id: string; game_id: string } }
  | { kind: "insert_sub"; payload: Substitution }
  | { kind: "update_game"; payload: { id: string } & Record<string, unknown> }
);

export type QueueConflict = { id: string; op: QueueOp; reason: string; at: string };
export type QueueSyncResult = { status?: string; revision?: number } | null;

/** Terminal lifecycle conflicts are quarantined instead of blocking unrelated games forever. */
export function queueResultAction(result: QueueSyncResult): "applied" | "quarantine" | "retry" {
  if (result?.status === "applied") return "applied";
  if (result?.status === "conflict" || result?.status === "rejected") return "quarantine";
  return "retry";
}

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OPS)) db.createObjectStore(OPS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(CACHE)) db.createObjectStore(CACHE);
      if (!db.objectStoreNames.contains(CONFLICTS)) db.createObjectStore(CONFLICTS, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await idb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

const inflight = new Set<Promise<unknown>>();

export async function enqueue(op: QueueOp) {
  const p = tx(OPS, "readwrite", (s) => s.put(op));
  inflight.add(p);
  try {
    await p;
  } finally {
    inflight.delete(p);
  }
}

/** Wait until every enqueue started so far has landed in IndexedDB. */
export async function settleEnqueues() {
  await Promise.allSettled([...inflight]);
}

let flushing: Promise<number> | null = null;

export async function pendingOps(): Promise<QueueOp[]> {
  const all = await tx<QueueOp[]>(OPS, "readonly", (s) => s.getAll());
  return all.sort((a, b) => a.id.localeCompare(b.id));
}

async function removeOp(id: string) {
  await tx(OPS, "readwrite", (s) => s.delete(id));
}

export async function quarantinedOps(): Promise<QueueConflict[]> {
  return tx<QueueConflict[]>(CONFLICTS, "readonly", (s) => s.getAll());
}

async function quarantine(op: QueueOp, reason: string) {
  const conflict: QueueConflict = { id: op.id, op, reason, at: new Date().toISOString() };
  await tx(CONFLICTS, "readwrite", (s) => s.put(conflict));
  await removeOp(op.id);
}

export async function cacheSet(key: string, value: unknown) {
  const db = await idb();
  await new Promise((resolve, reject) => {
    const t = db.transaction(CACHE, "readwrite");
    const req = t.objectStore(CACHE).put(value, key);
    req.onsuccess = () => resolve(null);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const db = await idb();
  return new Promise<T | null>((resolve) => {
    const t = db.transaction(CACHE, "readonly");
    const req = t.objectStore(CACHE).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => resolve(null);
  });
}

/** Flush every queued op. Returns the number still pending afterwards. */
export function flushQueue(): Promise<number> {
  // Serialize: overlapping flushes (interval + End Game) could race and skip ops.
  const run = (flushing ?? Promise.resolve(0)).catch(() => 0).then(() => flushOnce());
  flushing = run;
  void run.finally(() => {
    if (flushing === run) flushing = null;
  });
  return run;
}

/**
 * Drain the queue before finalizing: waits for pending local writes, then
 * flushes until empty, offline, or no progress is made.
 */
export async function drainQueue(maxRounds = 4): Promise<number> {
  await settleEnqueues();
  let left = await flushQueue();
  for (let i = 1; i < maxRounds && left > 0; i++) {
    if (typeof navigator !== "undefined" && !navigator.onLine) break;
    const before = left;
    await new Promise((r) => setTimeout(r, 400));
    left = await flushQueue();
    if (left >= before) break;
  }
  return left;
}

async function flushOnce(): Promise<number> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return (await pendingOps()).length;
  }
  const ops = await pendingOps();
  for (const op of ops) {
    try {
      const { data, error } = await supabase.rpc("apply_game_queue_op", {
        _kind: op.kind,
        _payload: op.payload as never,
        _expected_revision: op.revision ?? 0,
      });
      if (error) throw error;
      const action = queueResultAction(data as QueueSyncResult);
      if (action === "applied") {
        await removeOp(op.id);
      } else if (action === "quarantine") {
        await quarantine(op, (data as QueueSyncResult)?.status ?? "rejected");
      } else {
        break;
      }
    } catch {
      break; // transport/permission retry: keep order and preserve local work
    }
  }
  return (await pendingOps()).length;
}

export function opId() {
  return `${Date.now().toString().padStart(14, "0")}-${Math.random().toString(36).slice(2, 8)}`;
}

export function uuid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
