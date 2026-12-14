import { describe, expect, it } from "vitest";
import { reconcileGameEvents } from "./eventReconciliation";
import type { QueueOp } from "./offline";
import type { GameEvent } from "./types";

const event = (id: string, overrides: Partial<GameEvent> = {}): GameEvent => ({
  id,
  game_id: "game-a",
  quarter: 1,
  clock_seconds: 100,
  player_id: null,
  x: null,
  y: null,
  event_type: "MISS",
  result: "2PT",
  points: 0,
  zone: null,
  current_lineup: [],
  related_event_id: null,
  context: {},
  created_at: `2026-12-14T00:00:${id === "a" ? "01" : "02"}Z`,
  ...overrides,
});

describe("reconcileGameEvents", () => {
  it("does not let a stale cached row overwrite a server correction", () => {
    const rows = reconcileGameEvents([event("a", { result: "3PT" })], [event("a", { result: "2PT" })], [], "game-a");
    expect(rows[0]?.result).toBe("3PT");
  });

  it("replays queued inserts, updates and tombstones", () => {
    const ops: QueueOp[] = [
      { id: "01", kind: "update_event", payload: { id: "a", game_id: "game-a", result: "3PT" } },
      { id: "02", kind: "insert_event", payload: event("b") },
      { id: "03", kind: "delete_event", payload: { id: "b", game_id: "game-a" } },
    ];
    const rows = reconcileGameEvents([event("a")], [], ops, "game-a");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.result).toBe("3PT");
  });

  it("never applies another game's queued event", () => {
    const ops: QueueOp[] = [{ id: "01", kind: "insert_event", payload: event("b", { game_id: "game-b" }) }];
    expect(reconcileGameEvents([event("a")], [], ops, "game-a")).toHaveLength(1);
  });

  it("retains cached work as an offline fallback", () => {
    const rows = reconcileGameEvents([], [event("a")], [], "game-a", false);
    expect(rows).toHaveLength(1);
  });
});
