import { describe, expect, it } from "vitest";
import { publicSeasonProjection, type SeasonSource } from "./publicStatSeason";
import { trendSummary } from "./statTrends";
import type { Game, GameEvent } from "./types";
const game = (id: string, team = "t"): Game => ({ id, team_id: team, opponent: "East High", game_date: "2026-12-01", status: "final", periods: 4, quarter: 4, period_minutes: 8, clock_seconds: 0, team_score: 0, opp_score: 0, starting_five: [] });
const shot = (id: string, game_id: string, made: boolean): GameEvent => ({ id, game_id, event_type: made ? "MADE" : "MISS", points: 3, result: "3PT", x: null, y: null, zone: null, player_id: "PRIVATE_PLAYER", context: { private: "PRIVATE_NOTE" }, quarter: 1, clock_seconds: 0, current_lineup: [], related_event_id: null, created_at: "2026-12-01" });
describe("share-safe season projection", () => {
  const source: SeasonSource = { selected: "b", team: "t", games: [game("a"), game("b"), game("unrelated", "other")],
    events: [shot("1", "a", true), ...Array.from({ length: 9 }, (_, i) => shot(`b${i}`, "b", i === 0)), shot("private", "unrelated", true)] };
  it("returns only same-team final per-game aggregates without private identifiers or events", () => {
    const output = publicSeasonProjection(source);
    expect(output).toHaveLength(2);
    expect(output[1]?.selected).toBe(true);
    for (const secret of ["PRIVATE_PLAYER", "PRIVATE_NOTE", "unrelated", "game_id", "team_id", "context", "events", "token"]) expect(JSON.stringify(output)).not.toContain(secret);
    expect(Object.keys(output[0] ?? {}).sort()).toEqual(["date", "opponent", "opponentStats", "selected", "team"]);
  });
  it("preserves weighted ratios and prior baseline input", () => {
    const out = publicSeasonProjection(source);
    expect(out[0]?.team["3PT"].split).toEqual({ made: 1, att: 1 });
    expect(out[1]?.team["3PT"].split).toEqual({ made: 1, att: 9 });
    expect(out[1]?.team["3PM"]).toMatchObject({ count: 1, value: 1, split: null });
    expect(out[1]?.team["3PA"]).toMatchObject({ count: 9, value: 9, split: null });
    const rows = out.map((r, i) => ({ game: game(String(i)), reading: r.team["3PT"], played: true, eligible: true }));
    expect(trendSummary(rows).average).toBe(20);
    expect(trendSummary(rows.filter((_, i) => !out[i]?.selected)).average).toBe(100);
  });
  it("keeps no-attempt percentage null and separates opponent points", () => {
    const output = publicSeasonProjection({ ...source, events: [shot("1", "a", true), { ...shot("opp", "a", true), event_type: "OPP_MADE" }] });
    expect(output[0]?.team.FT.value).toBeNull();
    expect(output[0]?.team.PTS.count).toBe(3);
    expect(output[0]?.opponentStats.PTS.count).toBe(3);
  });
  it("uses corrected shot values and preserves untracked coverage", () => {
    const g = { ...game("a"), tracking_coverage_override: { rebounds: { status: "none" } } };
    const output = publicSeasonProjection({ selected: "a", team: "t", games: [g], events: [{ ...shot("s", "a", true), zone: "corner3", context: { shot_value: 2 } }] });
    expect(output[0]?.team["3PT"].split?.att).toBe(0);
    expect(output[0]?.team["2PT"].split?.made).toBe(1);
    expect(output[0]?.team.REBOUND).toMatchObject({ status: "none", value: null });
  });
  it("public team history follows 18/14/4 rebound convention without exposing a fourth subtype", () => {
    const rebounds = Array.from({ length: 18 }, (_, i) => ({ ...shot(`r${i}`, "a", false), event_type: "REBOUND", result: i < 14 ? "OFF" : null }));
    const output = publicSeasonProjection({ selected: "a", team: "t", games: [game("a")], events: rebounds });
    expect(output[0]?.team.REBOUND).toMatchObject({ count: 18, status: "full" });
    expect(output[0]?.team.OREB).toMatchObject({ count: 14, status: "full" });
    expect(output[0]?.team.DREB).toMatchObject({ count: 4, status: "full" });
    expect(Object.keys(output[0]?.team ?? {})).not.toContain("UNKNOWN_REB");
  });
});