/**
 * Read-only GameDay stats for the CoachSide AI Assistant. Pure: every number is
 * computed here from saved games/events/substitutions with the canonical
 * helpers in stats.ts / statTrends.ts / gameConfig.ts, so the model never does
 * arithmetic and the assistant matches the Stats pages and game reports.
 */
import type { Game, GameEvent, Player, Substitution } from "@/lib/types";
import {
  aggregatePlayers, aggregateTeam, gameResult, gameScore, groupByGame, isFieldGoal, isOppEvent,
  isThreeAttempt, opponentLine, pct, reboundCounts, type RateKey, type Split,
} from "@/lib/stats";
import { shotLocationNotes, uniqueEvents } from "@/lib/statTrends";
import { computeCoverage, type TrackingKey } from "@/lib/gameConfig";
import { eligibleGames } from "@/lib/gameLifecycle";
import { shootingMetrics } from "@/lib/shootingMetrics";
import { buildShootingAnalytics, rankShootingZones } from "@/lib/shootingZones";

export type StatsBundle = {
  games: Game[];
  events: GameEvent[];
  subs: Substitution[];
  players: Pick<Player, "id" | "jersey" | "name">[];
};
export type GameRange = { start_date?: string | null | undefined; end_date?: string | null | undefined; last_n?: number | null | undefined; opponent?: string | null | undefined; include_scrimmages?: boolean | null | undefined };

export const MAX_GAME_ROWS = 40;
const r1 = (n: number | null) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10) / 10);
const r2 = (n: number | null) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
const split = (s: Split) => ({ made: s.made, att: s.att, pct: r1(pct(s)) });
const RATE_KEYS: RateKey[] = ["reb", "ast", "stl", "blk", "to", "pf"];
const RATE_LABEL: Record<RateKey, string> = { reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", to: "turnovers", pf: "fouls" };
const COVERAGE_KEYS: TrackingKey[] = ["players", "shotLocations", "rebounds", "assists", "steals", "turnovers", "blocks", "fouls", "opponent", "oppRebounds", "oppTurnovers", "oppFouls"];
const ZONES = ["rim", "paint", "midrange", "corner3", "wing3", "top3", "deep3"] as const;

/** Final games only, de-duplicated, oldest → newest, then date/opponent/last-N filters. */
export function selectGames(bundle: StatsBundle, range: GameRange = {}): Game[] {
  let games = [...new Map(eligibleGames(bundle.games, { includeScrimmages: range.include_scrimmages === true }).map((g) => [g.id, g])).values()]
    .sort((a, b) => a.game_date.localeCompare(b.game_date) || (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id));
  if (range.start_date) games = games.filter((g) => g.game_date.slice(0, 10) >= range.start_date!);
  if (range.end_date) games = games.filter((g) => g.game_date.slice(0, 10) <= range.end_date!);
  if (range.opponent) {
    const q = range.opponent.trim().toLowerCase();
    games = games.filter((g) => g.opponent.toLowerCase().includes(q));
  }
  if (range.last_n && range.last_n > 0) games = games.slice(-range.last_n);
  return games;
}

function eventsFor(bundle: StatsBundle) {
  return groupByGame(uniqueEvents(bundle.events));
}

function gameRow(g: Game, ev: GameEvent[]) {
  const s = gameScore(g, ev);
  return { date: g.game_date.slice(0, 10), opponent: g.opponent, home_away: g.home_away ?? null, result: gameResult(g, ev), team_score: s.team, opp_score: s.opp, margin: s.team - s.opp };
}

function coverageCounts(games: Game[], byGame: Map<string, GameEvent[]>) {
  const out: Record<string, { full: number; partial: number; none: number }> = {};
  for (const k of COVERAGE_KEYS) out[k] = { full: 0, partial: 0, none: 0 };
  for (const g of games) {
    const cov = computeCoverage(g, byGame.get(g.id) ?? []);
    for (const k of COVERAGE_KEYS) out[k]![cov[k].status]++;
  }
  return out;
}

/** Game list + W/L/T and margins. Rows are capped; the summary always covers every selected game. */
export function gameResults(bundle: StatsBundle, range: GameRange = {}) {
  const games = selectGames(bundle, range);
  const byGame = eventsFor(bundle);
  const rows = games.map((g) => gameRow(g, byGame.get(g.id) ?? []));
  const wins = rows.filter((r) => r.result === "W");
  const losses = rows.filter((r) => r.result === "L");
  const avg = (xs: number[]) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  return {
    final_games: rows.length,
    summary: {
      wins: wins.length, losses: losses.length, ties: rows.filter((r) => r.result === "T").length,
      points_for: rows.reduce((n, r) => n + r.team_score, 0), points_against: rows.reduce((n, r) => n + r.opp_score, 0),
      ppg: avg(rows.map((r) => r.team_score)), opp_ppg: avg(rows.map((r) => r.opp_score)),
      avg_margin: avg(rows.map((r) => r.margin)),
      avg_win_margin: avg(wins.map((r) => r.margin)),
      avg_loss_margin: avg(losses.map((r) => -r.margin)),
      biggest_win: wins.length ? wins.reduce((a, b) => (b.margin > a.margin ? b : a)) : null,
      worst_loss: losses.length ? losses.reduce((a, b) => (b.margin < a.margin ? b : a)) : null,
    },
    games: rows.slice(-MAX_GAME_ROWS).reverse(),
    games_shown: Math.min(rows.length, MAX_GAME_ROWS),
    rows_truncated: rows.length > MAX_GAME_ROWS,
    note: rows.length ? "Scores come from recorded game events (stored final score only when a game has no scoring events). avg_loss_margin is a positive number of points." : "No final games match this team and range.",
  };
}

/** Team line for a set of games with weighted shooting, per-game rates and coverage. */
function teamSummary(games: Game[], byGame: Map<string, GameEvent[]>) {
  const ev = games.flatMap((g) => byGame.get(g.id) ?? []);
  const line = aggregateTeam(games, ev);
  const own = ev.filter((e) => !isOppEvent(e));
  const reb = reboundCounts(own);
  // Assist/turnover ratio only over games where both were fully tracked.
  let ast = 0, to = 0, both = 0;
  for (const g of games) {
    const gev = byGame.get(g.id) ?? [];
    const cov = computeCoverage(g, gev);
    if (cov.assists.status !== "full" || cov.turnovers.status !== "full") continue;
    both++;
    ast += gev.filter((e) => e.event_type === "ASSIST").length;
    to += gev.filter((e) => e.event_type === "TURNOVER").length;
  }
  const counting: Record<string, unknown> = {};
  for (const k of RATE_KEYS) {
    counting[RATE_LABEL[k]] = {
      total_recorded: line[k],
      per_game: line.rates[k].games ? r1(line.rates[k].total / line.rates[k].games) : null,
      fully_tracked_games: line.rates[k].games,
      not_fully_tracked_games: line.rates[k].incomplete,
    };
  }
  const zones: Record<string, unknown> = {};
  for (const z of ZONES) {
    const s = own.filter((e) => isFieldGoal(e) && e.zone === z);
    zones[z] = split({ made: s.filter((e) => e.event_type === "MADE").length, att: s.length });
  }
  const notes = shotLocationNotes(own);
  const spatial = buildShootingAnalytics(own);
  const n = games.length;
  return {
    games: n,
    record: { wins: line.wins, losses: line.losses, ties: line.ties },
    ppg: n ? r1(line.pts / n) : null, opp_ppg: n ? r1(line.oppPts / n) : null,
    avg_margin: n ? r1((line.pts - line.oppPts) / n) : null,
    shooting: { fg: split(line.fg), two: split(line.two), three: split(line.three), ft: split(line.ft), rim: split(line.rim), three_made: line.three.made, three_attempted: line.three.att,
      efg_pct: r1(spatial.metrics.efgPct), ts_pct: r1(spatial.metrics.tsPct), pps: r2(spatial.metrics.pps), ts_coefficient: 0.475, ts_convention: "High-school approximation" },
    zone_efficiency: rankShootingZones(spatial).slice(0, 17).map((zone) => ({ zone: zone.zone, label: zone.label, pps: r2(zone.metrics.pps), efg_pct: r1(zone.metrics.efgPct), fg_pct: r1(zone.metrics.fgPct), made: zone.metrics.fgMade, attempts: zone.metrics.fgAttempts, attempt_share_pct: r1(zone.attemptShare), low_sample: zone.lowSample })),
    located_shot_attempts: spatial.locatedAttempts, invalid_shot_locations: spatial.invalidAttempts, location_coverage_pct: r1(spatial.locationCoverage),
    location_value_discrepancies: spatial.locationValueDiscrepancies,
    counting,
    rebounds: { total: reb.total, offensive: reb.offensive, defensive: reb.defensive },
    assist_turnover_ratio: both && to ? r2(ast / to) : null,
    assist_turnover_games: both,
    shot_zones: zones,
    shots_without_zone: notes.unmapped,
    shot_value_corrections: notes.corrected,
    coverage_by_category: coverageCounts(games, byGame),
  };
}

function opponentSummary(games: Game[], byGame: Map<string, GameEvent[]>) {
  const ev = games.flatMap((g) => byGame.get(g.id) ?? []);
  const o = opponentLine(ev);
  const cov = coverageCounts(games, byGame);
  const oppRebEvidence = reboundCounts(ev, true);
  return {
    points: o.pts,
    shooting: { fg: split(o.fg), two: split(o.two), three: split(o.three), ft: split(o.ft) },
    offensive_rebounds: o.oreb,
    defensive_rebounds: oppRebEvidence.defensive > 0 ? o.dreb : null,
    turnovers_forced: o.to,
    fouls: o.pf,
    coverage: { opponent_shots: cov["opponent"], opponent_rebounds: cov["oppRebounds"], opponent_turnovers: cov["oppTurnovers"], opponent_fouls: cov["oppFouls"] },
    notes: "Opponent stats are team-level and only as complete as their coverage. Opponent defensive rebounds are null unless explicitly recorded. Turnovers forced include our recorded steals.",
  };
}

export const CONVENTIONS =
  "Only finalized, non-trashed Official games count by default; finalized Scrimmages are included only when explicitly requested, and Test games never count. Percentages are weighted (total makes / total attempts), never averaged. eFG=(FGM+0.5*3PM)/FGA; TS uses the labeled 0.475 high-school approximation; PPS is field-goal points/FGA. Zone rankings require 10 attempts by default. per_game uses only fully tracked games; null means not tracked (not zero). Own-team rebounds not marked offensive count as defensive. Shot zones come only from the canonical physical court mesh; recorded/corrected 2PT/3PT values always control scoring and zone PPS/eFG, with location/value mismatches reported separately. Unlocated shots remain in global shooting but not spatial denominators.";

/** Team + opponent stats, optional last-N vs earlier comparison and per-game trend rows. */
export function teamStats(bundle: StatsBundle, range: GameRange = {}, compareLastN?: number | null) {
  const games = selectGames(bundle, range);
  const byGame = eventsFor(bundle);
  const out: Record<string, unknown> = {
    final_games: games.length,
    first_game: games[0]?.game_date.slice(0, 10) ?? null,
    last_game: games.at(-1)?.game_date.slice(0, 10) ?? null,
    team: teamSummary(games, byGame),
    opponent: opponentSummary(games, byGame),
    conventions: CONVENTIONS,
  };
  if (compareLastN && compareLastN > 0) {
    const recent = games.slice(-compareLastN);
    const earlier = games.slice(0, Math.max(0, games.length - compareLastN));
    const brief = (gs: Game[]) => {
      const t = teamSummary(gs, byGame);
      return { games: t.games, record: t.record, ppg: t.ppg, opp_ppg: t.opp_ppg, avg_margin: t.avg_margin, shooting: t.shooting, counting: t.counting, rebounds: t.rebounds, assist_turnover_ratio: t.assist_turnover_ratio };
    };
    out["comparison"] = { recent_games: brief(recent), earlier_games: earlier.length ? brief(earlier) : null };
  }
  out["game_by_game"] = games.slice(-MAX_GAME_ROWS).map((g) => {
    const ev = byGame.get(g.id) ?? [];
    const t = aggregateTeam([g], ev);
    const cov = computeCoverage(g, ev);
    const val = (k: RateKey) => (cov[RATE_KEYS_COV[k]].status === "full" ? t[k] : cov[RATE_KEYS_COV[k]].status === "partial" ? `${t[k]} (partial)` : null);
    return { ...gameRow(g, ev), fg: split(t.fg), three: split(t.three), ft: split(t.ft), reb: val("reb"), ast: val("ast"), to: val("to"), stl: val("stl") };
  });
  out["game_rows_truncated"] = games.length > MAX_GAME_ROWS;
  return out;
}
const RATE_KEYS_COV: Record<RateKey, TrackingKey> = { reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", to: "turnovers", pf: "fouls" };

export const PLAYER_SORTS = ["pts", "ppg", "reb", "rpg", "ast", "apg", "stl", "blk", "to", "tpg", "pf", "fg_pct", "two_pct", "three_pct", "ft_pct", "efg_pct", "ts_pct", "pps", "three_made", "three_att", "ast_to"] as const;
export type PlayerSort = (typeof PLAYER_SORTS)[number];
const DEFAULT_MIN_ATT: Partial<Record<PlayerSort, number>> = { fg_pct: 10, two_pct: 8, three_pct: 5, ft_pct: 5, efg_pct: 10, ts_pct: 10, pps: 10 };

function matchPlayers(players: StatsBundle["players"], query: string) {
  const q = query.trim().toLowerCase().replace(/^#/, "");
  const byJersey = players.filter((p) => p.jersey.toLowerCase() === q);
  if (byJersey.length) return byJersey;
  return players.filter((p) => p.name.toLowerCase().includes(q));
}

/** Player lines, optional leaderboard ranking (shared ranks on ties) and single-player game log. */
export function playerStats(bundle: StatsBundle, range: GameRange = {}, opts: { sort_by?: PlayerSort | null | undefined; min_attempts?: number | null | undefined; player?: string | null | undefined; limit?: number | null | undefined } = {}) {
  const games = selectGames(bundle, range);
  const byGame = eventsFor(bundle);
  const ev = games.flatMap((g) => byGame.get(g.id) ?? []);
  const subByGame = groupByGame(bundle.subs);
  const subs = games.flatMap((g) => subByGame.get(g.id) ?? []);
  const lines = aggregatePlayers(games, ev, subs);
  const roster = new Map(bundle.players.map((p) => [p.id, p]));
  const playerGamesFull = games.filter((g) => computeCoverage(g, byGame.get(g.id) ?? []).players.status === "full").length;
  const rate = (l: ReturnType<typeof lines.get> & object, k: RateKey) => (l.rates[k].games ? r1(l.rates[k].total / l.rates[k].games) : null);
  const row = (id: string) => {
    const l = lines.get(id)!;
    const p = roster.get(id);
    const efficiency = shootingMetrics({ twoMade: l.two.made, twoAttempts: l.two.att, threeMade: l.three.made, threeAttempts: l.three.att, ftMade: l.ft.made, ftAttempts: l.ft.att });
    return {
      jersey: p?.jersey ?? null, name: p?.name ?? "Unknown player", games: l.games, starts: l.starts,
      minutes: l.seconds ? r1(l.seconds / 60) : null,
      pts: l.pts, ppg: l.games ? r1(l.pts / l.games) : null,
      reb: l.reb, rpg: rate(l, "reb"), ast: l.ast, apg: rate(l, "ast"), stl: l.stl, blk: l.blk, to: l.to, tpg: rate(l, "to"), pf: l.pf,
      fg: split(l.fg), two: split(l.two), three: split(l.three), ft: split(l.ft),
      efg_pct: r1(efficiency.efgPct), ts_pct: r1(efficiency.tsPct), pps: r2(efficiency.pps),
      ast_to: l.rates.ast.games && l.rates.to.total ? r2(l.rates.ast.total / l.rates.to.total) : null,
      fully_tracked_games: Object.fromEntries(RATE_KEYS.map((k) => [RATE_LABEL[k], l.rates[k].games])),
    };
  };
  const ids = [...lines.keys()].filter((id) => roster.has(id));
  const base = { final_games: games.length, games_with_full_player_tracking: playerGamesFull, conventions: CONVENTIONS };
  if (opts.player) {
    const matches = matchPlayers(bundle.players, opts.player);
    if (matches.length === 0) return { ...base, error: "No player on this roster matches that name or number." };
    if (matches.length > 1) return { ...base, ambiguous: true, candidates: matches.map((p) => ({ jersey: p.jersey, name: p.name })) };
    const p = matches[0]!;
    if (!lines.has(p.id)) return { ...base, player: { jersey: p.jersey, name: p.name }, note: "This player has no recorded appearances or stats in these final games." };
    const log = games.filter((g) => (aggregatePlayers([g], byGame.get(g.id) ?? [], subByGame.get(g.id) ?? []).get(p.id)?.games ?? 0) > 0).slice(-MAX_GAME_ROWS).map((g) => {
      const gl = aggregatePlayers([g], byGame.get(g.id) ?? [], subByGame.get(g.id) ?? []).get(p.id)!;
      const full = computeCoverage(g, byGame.get(g.id) ?? []).players.status === "full";
      return { ...gameRow(g, byGame.get(g.id) ?? []), player_stats_tracking: full ? "full" : "partial_or_none", pts: gl.pts, reb: gl.reb, ast: gl.ast, stl: gl.stl, to: gl.to, fg: split(gl.fg), three: split(gl.three), ft: split(gl.ft) };
    });
    return { ...base, player: row(p.id), game_log: log };
  }
  const sort = opts.sort_by ?? "pts";
  const minAtt = opts.min_attempts ?? DEFAULT_MIN_ATT[sort] ?? 0;
  const valueOf = (r: ReturnType<typeof row>): number | null => {
    switch (sort) {
      case "fg_pct": return r.fg.att >= minAtt ? r.fg.pct : null;
      case "two_pct": return r.two.att >= minAtt ? r.two.pct : null;
      case "three_pct": return r.three.att >= minAtt ? r.three.pct : null;
      case "ft_pct": return r.ft.att >= minAtt ? r.ft.pct : null;
      case "efg_pct": return r.fg.att >= minAtt ? r.efg_pct : null;
      case "ts_pct": return r.fg.att >= minAtt ? r.ts_pct : null;
      case "pps": return r.fg.att >= minAtt ? r.pps : null;
      case "three_made": return r.three.made;
      case "three_att": return r.three.att;
      default: return (r[sort] as number | null) ?? null;
    }
  };
  const rows = ids.map(row);
  const ranked = rows.map((r) => ({ r, v: valueOf(r) })).filter((x) => x.v != null) as { r: ReturnType<typeof row>; v: number }[];
  // Turnovers / fouls: "leads" means most, which is also descending.
  ranked.sort((a, b) => b.v - a.v || (a.r.jersey ?? "").localeCompare(b.r.jersey ?? "", undefined, { numeric: true }));
  let rank = 0, prev: number | null = null;
  const limit = Math.min(Math.max(opts.limit ?? 15, 1), 25);
  const leaderboard = ranked.map((x, i) => { if (x.v !== prev) { rank = i + 1; prev = x.v; } return { rank, value: x.v, ...x.r }; });
  return {
    ...base,
    sorted_by: sort,
    min_attempts: minAtt || null,
    players_ranked: leaderboard.length,
    players_not_ranked: rows.length - leaderboard.length,
    not_ranked_reason: rows.length - leaderboard.length ? (DEFAULT_MIN_ATT[sort] !== undefined || opts.min_attempts ? `Below ${minAtt} attempts` : "Category not tracked for them") : null,
    tied_at_top: leaderboard.filter((x) => x.rank === 1).length > 1,
    leaderboard: leaderboard.slice(0, limit),
    truncated: leaderboard.length > limit,
  };
}

/** One game's box: score, team/opponent lines and every player who appeared. */
export function gameDetail(bundle: StatsBundle, ref: { date?: string | null | undefined; opponent?: string | null | undefined }) {
  let games = selectGames(bundle, { start_date: ref.date, end_date: ref.date, opponent: ref.opponent });
  if (!ref.date && !ref.opponent) games = games.slice(-1);
  if (games.length === 0) return { error: "No final game matches that date/opponent." };
  if (games.length > 1) return { ambiguous: true, candidates: games.map((g) => ({ date: g.game_date.slice(0, 10), opponent: g.opponent })) };
  const g = games[0]!;
  const single: StatsBundle = { ...bundle, games: [g] };
  const byGame = eventsFor(bundle);
  const ev = byGame.get(g.id) ?? [];
  const players = playerStats(single, {}, { sort_by: "pts", limit: 25 }) as { leaderboard?: unknown[] };
  const own = ev.filter((e) => !isOppEvent(e) && isFieldGoal(e));
  return {
    game: gameRow(g, ev),
    team: teamSummary([g], byGame),
    opponent: opponentSummary([g], byGame),
    players: players.leaderboard ?? [],
    three_point_attempts: own.filter(isThreeAttempt).length,
    conventions: CONVENTIONS,
  };
}
