import type { QueueOp } from "./offline";
import type { GameEvent } from "./types";

/** Server baseline plus only this game's valid queued work and tombstones. */
export function reconcileGameEvents(
  server: GameEvent[],
  cached: GameEvent[],
  ops: QueueOp[],
  gameId: string,
  serverAuthoritative = true,
): GameEvent[] {
  const byId = new Map<string, GameEvent>();
  if (!serverAuthoritative) for (const event of cached) if (event.game_id === gameId) byId.set(event.id, event);
  for (const event of server) if (event.game_id === gameId) byId.set(event.id, event);

  const relevant = ops
    .filter((op) => op.kind !== "update_game" && op.payload.game_id === gameId)
    .sort((a, b) => a.id.localeCompare(b.id));
  const pendingIds = new Set(
    relevant.flatMap((op) => op.kind === "insert_event" || op.kind === "update_event" ? [op.payload.id] : []),
  );
  if (serverAuthoritative) {
    for (const event of cached) {
      if (event.game_id === gameId && (pendingIds.has(event.id) || !byId.has(event.id))) byId.set(event.id, event);
    }
  }
  for (const op of relevant) {
    if (op.kind === "insert_event") byId.set(op.payload.id, op.payload);
    else if (op.kind === "update_event") {
      const current = byId.get(op.payload.id);
      if (current) byId.set(current.id, { ...current, ...op.payload });
    } else if (op.kind === "delete_event") byId.delete(op.payload.id);
  }
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}
