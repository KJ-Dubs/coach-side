import { describe, expect, it } from "vitest";
import { buildShootingAnalytics } from "./shootingZones";
import { buildStatTrend, statReading, trendSummary } from "./statTrends";
import { teamStats, type StatsBundle } from "./ai/gamedayStats";
import type { Game, GameEvent } from "./types";

const game: Game = { id: "official", team_id: "team", opponent: "Opponent", game_date: "2026-12-01", periods: 4, period_minutes: 8, status: "final", team_score: 5, opp_score: 0, quarter: 4, clock_seconds: 0, starting_five: [], game_type: "official", trashed_at: null };
const events: GameEvent[] = [
  { id: "two", game_id: game.id, quarter: 1, clock_seconds: 400, player_id: "p", x: 0.1, y: 0.5, event_type: "MADE", result: "2PT", points: 2, zone: "rim", current_lineup: [], related_event_id: null, context: {}, created_at: "2026-12-01T01:00:00Z" },
  { id: "three", game_id: game.id, quarter: 1, clock_seconds: 390, player_id: "p", x: 26/47, y: 0.5, event_type: "MADE", result: "3PT", points: 3, zone: "top3", current_lineup: [], related_event_id: null, context: {}, created_at: "2026-12-01T01:01:00Z" },
  { id: "ft", game_id: game.id, quarter: 1, clock_seconds: 380, player_id: "p", x: null, y: null, event_type: "FT_MADE", result: "FT", points: 1, zone: null, current_lineup: [], related_event_id: null, context: {}, created_at: "2026-12-01T01:02:00Z" },
];
const bundle: StatsBundle = { games: [game], events, subs: [], players: [{ id: "p", jersey: "1", name: "Player 1" }] };

describe("report, trend and AI shooting agreement", () => {
  it.each(["EFG","TS","PPS"] as const)("matches deterministic report and AI %s", (metric) => {
    const reading = statReading(game, events, metric);
    const analytics = buildShootingAnalytics(events);
    const expected = metric === "EFG" ? analytics.metrics.efgPct : metric === "TS" ? analytics.metrics.tsPct : analytics.metrics.pps;
    expect(reading.value).toBeCloseTo(expected!);
    const ai = teamStats(bundle)["team"] as { shooting: Record<string, number | null> };
    const key = metric === "EFG" ? "efg_pct" : metric === "TS" ? "ts_pct" : "pps";
    expect(ai.shooting[key]).toBeCloseTo(expected!, 0);
  });

  it("pools components across trend rows", () => {
    const rows = buildStatTrend([game], events, [], game.team_id, "EFG");
    expect(trendSummary(rows).average).toBeCloseTo(buildShootingAnalytics(events).metrics.efgPct!);
  });

  it("keeps scrimmages optional and test/trashed games out of AI", () => {
    const scrimmage = { ...game, id: "scrimmage", game_type: "scrimmage" };
    const test = { ...game, id: "test", game_type: "test" };
    const trashed = { ...game, id: "trashed", trashed_at: "2026-12-14" };
    const mixed = { ...bundle, games: [game, scrimmage, test, trashed] };
    expect(teamStats(mixed)["final_games"]).toBe(1);
    expect(teamStats(mixed, { include_scrimmages: true })["final_games"]).toBe(2);
  });
});
