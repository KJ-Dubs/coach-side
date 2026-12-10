import { describe, expect, it, vi } from "vitest";
import { gameDetail, gameResults, playerStats, teamStats, type StatsBundle } from "./gamedayStats";
import { FULL_TRACKING, SCORE_ONLY_TRACKING } from "@/lib/gameConfig";
import { COMPLETE_MODULE_KEYS } from "@/lib/aiAccess";
import { fakeDb, uid, type FakeState } from "@/lib/coachside/fakeDb.test-helper";
import type { Game, GameEvent } from "@/lib/types";

vi.mock("@/lib/billing.server", () => ({ enforcementEnabled: async () => true }));

const game = (id: string, date: string, team: number, opp: number, patch: Partial<Game> = {}): Game => ({ id, team_id: "t", opponent: `Opp ${id}`, game_date: date, periods: 4, period_minutes: 8, status: "final", team_score: team, opp_score: opp, quarter: 4, clock_seconds: 0, starting_five: ["a", "b"], stat_tracking_config: FULL_TRACKING, ...patch });
let n = 0;
const ev = (game_id: string, patch: Partial<GameEvent>): GameEvent => ({ id: `e${n++}`, game_id, quarter: 1, clock_seconds: 300, player_id: "a", x: null, y: null, event_type: "MADE", result: "2PT", points: 2, zone: null, current_lineup: [], related_event_id: null, context: {}, created_at: "2026-12-01", ...patch });
const players = [{ id: "a", jersey: "1", name: "Avery" }, { id: "b", jersey: "3", name: "Blake" }, { id: "c", jersey: "24", name: "Casey" }];
const bundle = (games: Game[], events: GameEvent[] = []): StatsBundle => ({ games, events, subs: [], players });

describe("game results and margins", () => {
  it("computes W/L/T and average win/loss margins over every final game", () => {
    const b = bundle([game("1", "2026-11-01", 60, 30), game("2", "2026-11-02", 40, 50), game("3", "2026-11-03", 45, 45), game("4", "2026-11-04", 70, 50), game("x", "2026-11-05", 99, 0, { status: "live" })]);
    const r = gameResults(b);
    expect(r.final_games).toBe(4);
    expect(r.summary).toMatchObject({ wins: 2, losses: 1, ties: 1, avg_win_margin: 25, avg_loss_margin: 10, avg_margin: 10 });
  });
  it("keeps the summary over every game when rows are capped", () => {
    const games = Array.from({ length: 45 }, (_, i) => game(`g${i}`, `2026-10-${String((i % 28) + 1).padStart(2, "0")}`, 50, 40));
    const r = gameResults(bundle(games));
    expect(r.summary.wins).toBe(45);
    expect(r.games).toHaveLength(40);
    expect(r.rows_truncated).toBe(true);
  });
  it("returns no games honestly when none are final", () => {
    expect(gameResults(bundle([])).final_games).toBe(0);
  });
});

describe("player leaders and shooting", () => {
  const g1 = game("1", "2026-11-01", 0, 0), g2 = game("2", "2026-11-02", 0, 0);
  const three = (gid: string, pid: string, made: boolean) => ev(gid, { player_id: pid, event_type: made ? "MADE" : "MISS", result: "3PT", points: made ? 3 : 0 });
  const events = [
    three("1", "a", true), three("1", "a", false), three("2", "a", false), three("2", "a", false), three("2", "a", true), // 2/5 = 40%
    three("1", "b", true), three("1", "b", true), // 2/2 but below 5 attempts
    ev("1", { player_id: "a", event_type: "TURNOVER", points: 0 }), ev("1", { player_id: "b", event_type: "TURNOVER", points: 0 }), ev("2", { player_id: "b", event_type: "TURNOVER", points: 0 }),
    ev("1", { player_id: "a", event_type: "ASSIST", points: 0 }), ev("2", { player_id: "a", event_type: "ASSIST", points: 0 }),
  ];
  const b = bundle([g1, g2], events);
  it("weights 3PT% across games and applies the minimum attempts", () => {
    const r = playerStats(b, {}, { sort_by: "three_pct" }) as { leaderboard: { name: string; value: number; three: { made: number; att: number } }[]; players_not_ranked: number };
    expect(r.leaderboard[0]).toMatchObject({ name: "Avery", value: 40, three: { made: 2, att: 5 } });
    expect(r.leaderboard.some((x) => x.name === "Blake")).toBe(false);
    expect(r.players_not_ranked).toBe(1);
  });
  it("ranks turnover leaders with shared ranks on ties", () => {
    const r = playerStats(b, {}, { sort_by: "to" }) as { leaderboard: { name: string; rank: number; value: number }[] };
    expect(r.leaderboard[0]).toMatchObject({ name: "Blake", rank: 1, value: 2 });
    const tied = playerStats(b, { last_n: 1 }, { sort_by: "to" }) as { tied_at_top: boolean };
    expect(tied.tied_at_top).toBe(false);
    const both = playerStats(bundle([g1], events), {}, { sort_by: "to" }) as { tied_at_top: boolean };
    expect(both.tied_at_top).toBe(true);
  });
  it("finds one player by jersey and flags ambiguous names", () => {
    expect((playerStats(b, {}, { player: "#1" }) as { player: { name: string } }).player.name).toBe("Avery");
    expect((playerStats({ ...b, players: [...players, { id: "d", jersey: "5", name: "Avery Two" }] }, {}, { player: "Avery" }) as { ambiguous: boolean }).ambiguous).toBe(true);
  });
  it("computes team assist/turnover ratio deterministically", () => {
    const t = teamStats(b) as { team: { assist_turnover_ratio: number; shooting: { three: { made: number; att: number; pct: number } } } };
    expect(t.team.assist_turnover_ratio).toBe(0.67);
    expect(t.team.shooting.three).toEqual({ made: 4, att: 7, pct: 57.1 });
  });
});

describe("coverage, rebounds and comparisons", () => {
  it("reports untracked categories as null, not zero", () => {
    const t = teamStats(bundle([game("1", "2026-11-01", 40, 30, { stat_tracking_config: SCORE_ONLY_TRACKING })])) as { team: { counting: { turnovers: { per_game: number | null; fully_tracked_games: number } } } };
    expect(t.team.counting.turnovers).toMatchObject({ per_game: null, fully_tracked_games: 0 });
  });
  it("counts own unmarked rebounds as defensive and never invents opponent DREB", () => {
    const events = [ev("1", { event_type: "REBOUND", result: "OFF", points: 0 }), ev("1", { event_type: "REBOUND", result: null, points: 0 }), ev("1", { event_type: "OPP_REBOUND", result: "OFF", player_id: null, points: 0 })];
    const t = teamStats(bundle([game("1", "2026-11-01", 0, 0)], events)) as { team: { rebounds: unknown }; opponent: { offensive_rebounds: number; defensive_rebounds: number | null } };
    expect(t.team.rebounds).toEqual({ total: 2, offensive: 1, defensive: 1 });
    expect(t.opponent).toMatchObject({ offensive_rebounds: 1, defensive_rebounds: null });
  });
  it("compares the last N games against earlier games", () => {
    const games = [1, 2, 3, 4, 5, 6, 7].map((i) => game(`${i}`, `2026-11-0${i}`, i <= 2 ? 30 : 60, 40));
    const t = teamStats(bundle(games), {}, 5) as { comparison: { recent_games: { ppg: number; games: number }; earlier_games: { ppg: number } } };
    expect(t.comparison.recent_games).toMatchObject({ games: 5, ppg: 60 });
    expect(t.comparison.earlier_games.ppg).toBe(30);
  });
  it("returns one game's box score by opponent", () => {
    const d = gameDetail(bundle([game("1", "2026-11-01", 50, 40), game("2", "2026-11-02", 30, 40)]), { opponent: "Opp 2" }) as { game: { result: string; margin: number } };
    expect(d.game).toMatchObject({ result: "L", margin: -10 });
  });
});

describe("stats access", () => {
  const USER = uid(), MINE = uid(), OTHER = uid();
  const state = (): FakeState => ({
    rpcCalls: [],
    access: { user_id: USER, org_memberships: [], team_memberships: [], coach_team_ids: [MINE], player_team_ids: [] },
    entitlements: { [MINE]: { modules: [...COMPLETE_MODULE_KEYS] }, [OTHER]: { modules: [...COMPLETE_MODULE_KEYS] } },
    tables: {
      teams: [{ id: MINE, name: "East High", season: "2026-27" }, { id: OTHER, name: "Other", season: "2026-27" }],
      games: [game(uid(), "2026-11-01", 50, 40, { team_id: MINE }), game(uid(), "2026-11-01", 10, 90, { team_id: OTHER })] as never,
      game_events: [], substitutions: [], players: [],
    },
  });
  it("loads only the coach's own team", async () => {
    const { loadTeamStats } = await import("./gamedayStats.server");
    const { bundle: b } = await loadTeamStats(fakeDb(state()), MINE);
    expect(b.games).toHaveLength(1);
    expect(gameResults(b).summary.wins).toBe(1);
  });
  it("denies another team even when it has Complete", async () => {
    const { loadTeamStats } = await import("./gamedayStats.server");
    await expect(loadTeamStats(fakeDb(state()), OTHER)).rejects.toMatchObject({ code: "NO_ACCESS" });
  });
  it("denies a coached team without Complete", async () => {
    const { loadTeamStats } = await import("./gamedayStats.server");
    const s = state(); s.entitlements = {};
    await expect(loadTeamStats(fakeDb(s), MINE)).rejects.toMatchObject({ code: "NO_ACCESS" });
  });
});

describe("assistant instructions", () => {
  it("routes results questions to the stats tools, not the schedule", async () => {
    const { buildSystemPrompt } = await import("./prompt");
    const p = buildSystemPrompt({ now: new Date("2026-12-10T12:00:00Z"), timezone: "UTC", teams: [], currentTeamId: null });
    expect(p).toContain("get_game_results");
    expect(p).toMatch(/never list_schedule/);
  });
});
