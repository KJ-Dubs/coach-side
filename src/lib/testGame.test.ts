import { describe, expect, it } from "vitest";
import { createTestGameSession, parseTestGameSession, TEST_GAME_ID, TEST_PLAYERS, TEST_TEAM_ID } from "./testGame";

describe("isolated local Test Mode", () => {
  it("uses generic jersey numbers 1–10 and a local starting five", () => {
    const session = createTestGameSession(new Date("2026-12-14T00:00:00Z"));
    expect(TEST_PLAYERS.map((player) => player.jersey)).toEqual(["1","2","3","4","5","6","7","8","9","10"]);
    expect(session.lineup).toHaveLength(5);
    expect(session.game.id).toBe(TEST_GAME_ID);
    expect(session.game.team_id).toBe(TEST_TEAM_ID);
    expect(session.game.game_type).toBe("test");
    expect(session.events).toEqual([]);
  });

  it("round-trips only a valid isolated session", () => {
    const session = createTestGameSession();
    expect(parseTestGameSession(JSON.stringify(session))?.game.id).toBe(TEST_GAME_ID);
  });

  it("rejects real-team IDs or cross-game events from local storage", () => {
    const session = createTestGameSession();
    expect(parseTestGameSession(JSON.stringify({ ...session, game: { ...session.game, team_id: "real-team" } }))).toBeNull();
    session.events.push({ id: "event", game_id: "real-game", quarter: 1, clock_seconds: 0, player_id: null, x: null, y: null, event_type: "MADE", result: "2PT", points: 2, zone: null, current_lineup: [], related_event_id: null, context: {}, created_at: "2026-12-14" });
    expect(parseTestGameSession(JSON.stringify(session))).toBeNull();
  });
});
