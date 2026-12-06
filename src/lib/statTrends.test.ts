import { describe, expect, it } from "vitest";
import { buildStatTrend, priorTrendRows, scopedEvents, shotLocationNotes, statReading, trendSummary } from "./statTrends";
import { FULL_TRACKING, SCORE_ONLY_TRACKING } from "./gameConfig";
import type { Game, GameEvent } from "./types";

const game = (id = "g", patch: Partial<Game> = {}): Game => ({ id, team_id: "t", opponent: "East High", game_date: "2026-12-01", periods: 4, period_minutes: 8, status: "final", team_score: 0, opp_score: 0, quarter: 4, clock_seconds: 0, starting_five: ["p"], ...patch });
let nextId = 0;
const event = (patch: Partial<GameEvent> = {}): GameEvent => ({ id: `e${nextId++}`, game_id: "g", quarter: 1, clock_seconds: 400, player_id: "p", x: null, y: null, event_type: "MADE", result: "3PT", points: 3, zone: null, current_lineup: ["p"], related_event_id: null, context: {}, created_at: "2026-12-01", ...patch });
const shots = (made: number, att: number, gameId = "g") => Array.from({ length: att }, (_, i) => event({ game_id: gameId, event_type: i < made ? "MADE" : "MISS" }));

describe("report scope and shooting", () => {
  it("sums the requested 2/8 + 4/13 + 1/1 + 0/0 into 7/22, not averaged percentages", () => {
    const r = statReading(game(), [...shots(2, 8), ...shots(4, 13), ...shots(1, 1)], "3PT");
    expect(r.split).toEqual({ made: 7, att: 22 });
    expect(r.value?.toFixed(1)).toBe("31.8");
  });
  it("weights season and recent percentages by attempts", () => {
    const rows = buildStatTrend([game(), game("b")], [...shots(1, 1), ...shots(1, 9, "b")], [], "t", "3PT");
    expect(trendSummary(rows).average).toBe(20);
    expect(trendSummary(rows.slice(-5)).split).toEqual({ made: 2, att: 10 });
  });
  it("filters player, quarter and team without counting opponent events", () => {
    const ev = [event(), event({ player_id: "q" }), event({ quarter: 2 }), event({ event_type: "OPP_MADE" }), event({ game_id: "other" })];
    expect(statReading(game(), ev, "MADE", { playerId: "p", quarter: 1 }).count).toBe(1);
    expect(statReading(game(), ev, "MADE", { opponent: true }).count).toBe(1);
    expect(buildStatTrend([game(), game("other", { team_id: "other-team" })], ev, [], "t", "MADE")).toHaveLength(1);
  });
  it("counts events with no coordinates and deduplicates cache/pending IDs", () => {
    const e = event();
    expect(statReading(game(), [e, e], "MADE").count).toBe(1);
    expect(scopedEvents([e, e])).toHaveLength(1);
    expect(shotLocationNotes([e]).unmapped).toBe(1);
  });
  it("honors corrected shot values instead of spatial 3-point labels", () => {
    const e = event({ zone: "corner3", context: { shot_value: 2 } });
    expect(statReading(game(), [e], "3PT").split?.att).toBe(0);
    expect(statReading(game(), [e], "2PT").split?.made).toBe(1);
    expect(statReading(game(), [e], "PTS").count).toBe(2);
    expect(shotLocationNotes([e]).corrected).toBe(1);
  });
  it("reports no attempts as a gap, not 0%", () => {
    expect(statReading(game(), [], "FT").value).toBeNull();
    expect(statReading(game(), [event({ event_type: "FT_MISS" })], "FT").value).toBe(0);
  });
  it("distinguishes tracked zero from not tracked", () => {
    expect(statReading(game(), [], "REBOUND")).toMatchObject({ count: 0, value: 0, status: "full" });
    expect(statReading(game("g", { stat_tracking_config: SCORE_ONLY_TRACKING }), [], "REBOUND")).toMatchObject({ value: null, status: "none" });
  });
  it("keeps partial records visible but excludes them from rates", () => {
    const g = game("g", { stat_tracking_config: FULL_TRACKING, tracking_coverage_override: { rebounds: { status: "partial" } } });
    const ev = [event({ event_type: "REBOUND" })];
    expect(statReading(g, ev, "REBOUND")).toMatchObject({ count: 1, status: "partial" });
    expect(trendSummary(buildStatTrend([g], ev, [], "t", "REBOUND"))).toMatchObject({ games: 0, average: null, excluded: 1 });
  });
  it("excludes selected game from the prior weighted baseline", () => {
    const rows = buildStatTrend([game(), game("b")], [...shots(1, 1), ...shots(1, 9, "b")], [], "t", "3PT");
    expect(trendSummary(rows, "b")).toMatchObject({ average: 100, games: 1, split: { made: 1, att: 1 } });
  });
  it("excludes DNP and player-untracked games from averages", () => {
    const rows = buildStatTrend([game(), game("b", { starting_five: [] }), game("c", { stat_tracking_config: SCORE_ONLY_TRACKING })], [], [], "t", "REBOUND", { playerId: "p" });
    expect(trendSummary(rows)).toMatchObject({ total: 0, average: 0, games: 1, excluded: 2 });
  });
  it("keeps unknown rebounds out of OREB/DREB", () => {
    const ev = [event({ event_type: "REBOUND", result: "OFF" }), event({ event_type: "REBOUND", result: "DEF" }), event({ event_type: "REBOUND", result: null })];
    expect(statReading(game(), ev, "REBOUND").count).toBe(3);
    expect(statReading(game(), ev, "OREB").count).toBe(1);
    expect(statReading(game(), ev, "DREB").count).toBe(1);
    expect(statReading(game(), ev, "UNKNOWN_REB").count).toBe(1);
    expect(statReading(game(), ev, "OREB").status).toBe("partial");
    expect(statReading(game(), ev, "DREB").status).toBe("partial");
  });
  it("never turns legacy opponent score-only buttons into complete attempt data", () => {
    const ev = [event({ event_type: "OPP_SCORE" })];
    expect(statReading(game(), ev, "PTS", { opponent: true }).count).toBe(3);
    expect(statReading(game(), ev, "FG", { opponent: true })).toMatchObject({ split: { made: 0, att: 0 }, value: null, status: "partial" });
  });
  it("excludes live/incomplete games from season comparisons", () => {
    expect(buildStatTrend([game("g", { status: "live" })], [event()], [], "t", "PTS")).toHaveLength(0);
    expect(statReading(game("g", { status: "live" }), [event()], "PTS").status).toBe("partial");
  });
  it("prior baseline excludes later games and the selected game", () => {
    const selected = game("b", { game_date: "2026-12-02" });
    const rows = buildStatTrend([game(), selected, game("c", { game_date: "2026-12-03" })], [...shots(1, 1), ...shots(1, 9, "b"), ...shots(0, 20, "c")], [], "t", "3PT");
    expect(trendSummary(priorTrendRows(rows, selected))).toMatchObject({ average: 100, games: 1 });
  });
  it("opponent unmapped attempts stay in the separate scope", () => {
    expect(shotLocationNotes([event(), event({ event_type: "OPP_MADE" })], { opponent: true }).unmapped).toBe(1);
  });
  it("FT points and splits do not double-count field goals", () => {
    const ev = [event({ event_type: "FT_MADE" }), event({ event_type: "FT_MISS" }), event({ context: { shot_value: 2 } })];
    expect(statReading(game(), ev, "FT").split).toEqual({ made: 1, att: 2 });
    expect(statReading(game(), ev, "FG").split).toEqual({ made: 1, att: 1 });
    expect(statReading(game(), ev, "PTS").count).toBe(3);
  });
  it("tracked player participation via substitutions counts a true zero", () => {
    const g = game("g", { starting_five: [] });
    const subs = [{ id: "s", game_id: "g", quarter: 1, clock_seconds: 100, player_in: "p", player_out: "q", lineup_after: ["p"], created_at: "2026-12-01" }];
    expect(trendSummary(buildStatTrend([g], [], subs, "t", "ASSIST", { playerId: "p" }))).toMatchObject({ average: 0, games: 1 });
  });
  it("conservatively marks quarter data partial after a midgame toggle", () => {
    const g = game("g", { tracking_history: [{ category: "rebounds", enabled: true, period: 2, event_count: 5 }] });
    expect(statReading(g, [event({ event_type: "REBOUND", quarter: 2 })], "REBOUND", { quarter: 2 })).toMatchObject({ count: 1, status: "partial" });
  });
});