import type { Game, GameEvent, Substitution } from "./types";
import { aggregatePlayers, aggregateTeam, eventPoints, groupByGame, isFieldGoal, isFreeThrow, isOppEvent, isThreeAttempt, pct, reboundCounts, shotValueOf, type Split } from "./stats";
import { computeCoverage, type CoverageStatus, type TrackingKey } from "./gameConfig";
import { isThree } from "./court";
import { isAnalyticsEligible, type GameEligibilityOptions } from "./gameLifecycle";
import { addShootingTotals, shootingMetrics, type ShootingTotals } from "./shootingMetrics";
import { shootingTotalsFromEvents } from "./shootingZones";

export const STAT_METRICS = {
  PTS: "Points", FG: "FG", "2PT": "2PT", "3PT": "Overall 3PT", FT: "FT", EFG: "eFG%", TS: "TS%", PPS: "PPS",
  "3PM": "3PT made", "3PA": "3PT attempted",
  MADE: "FG made", MISS: "FG missed", FT_MADE: "FT made", FT_MISS: "FT missed",
  REBOUND: "Rebounds", OREB: "OREB", DREB: "DREB",
  ASSIST: "Assists", STEAL: "Steals", TURNOVER: "Turnovers", BLOCK: "Blocks", FOUL: "Fouls", OUT_OF_BOUNDS: "Out of bounds",
} as const;
export type StatMetric = keyof typeof STAT_METRICS;
export type StatScope = { playerId?: string; quarter?: number; opponent?: boolean };
export type AdvancedShootingMetric = "EFG" | "TS" | "PPS";
export type StatReading = { count: number; split: Split | null; value: number | null; status: CoverageStatus; shooting?: ShootingTotals; advancedMetric?: AdvancedShootingMetric };
const category: Partial<Record<StatMetric, TrackingKey>> = {
  REBOUND: "rebounds", OREB: "rebounds", DREB: "rebounds",
  ASSIST: "assists", STEAL: "steals", TURNOVER: "turnovers", BLOCK: "blocks", FOUL: "fouls",
};
export function uniqueEvents(events: GameEvent[]) {
  return [...new Map(events.map(e => [e.id, e])).values()];
}
export function scopedEvents(events: GameEvent[], scope: StatScope = {}) {
  return uniqueEvents(events).filter(e => isOppEvent(e) === !!scope.opponent &&
    (!scope.playerId || e.player_id === scope.playerId) &&
    (scope.quarter === undefined || e.quarter === scope.quarter));
}
const ratioMetrics: StatMetric[] = ["FG", "2PT", "3PT", "FT"];
export function isRatioMetric(metric: StatMetric) { return ratioMetrics.includes(metric); }
export function isAdvancedShootingMetric(metric: StatMetric): metric is AdvancedShootingMetric {
  return metric === "EFG" || metric === "TS" || metric === "PPS";
}

/** Coverage is deliberately full-game conservative for quarter selections. */
export function statReading(game: Game, all: GameEvent[], metric: StatMetric, scope: StatScope = {}): StatReading {
  const ev = scopedEvents(all.filter(e => e.game_id === game.id), scope);
  const normalized = ev.map(e => scope.opponent ? { ...e, event_type: e.event_type.slice(4) } : e);
  const cov = computeCoverage(game, all.filter(e => e.game_id === game.id));
  let key: TrackingKey | undefined = category[metric];
  if (isRatioMetric(metric) || isAdvancedShootingMetric(metric) || ["3PM", "3PA", "MADE", "MISS", "FT_MADE", "FT_MISS"].includes(metric)) key = scope.opponent ? "opponent" : "players";
  if (scope.opponent) {
    if (["REBOUND", "OREB", "DREB"].includes(metric)) key = "oppRebounds";
    if (metric === "TURNOVER") key = "oppTurnovers";
    if (metric === "FOUL") key = "oppFouls";
  }
  let status: CoverageStatus = key ? cov[key].status : "full";
  if (scope.playerId && cov.players.status !== "full") status = cov.players.status === "none" ? "none" : status === "none" ? "none" : "partial";
  if (scope.opponent && ["ASSIST", "STEAL", "BLOCK", "OUT_OF_BOUNDS"].includes(metric)) status = "none";
  if (isAdvancedShootingMetric(metric)) {
    const shooting = shootingTotalsFromEvents(normalized);
    const advanced = shootingMetrics(shooting);
    const split = { made: advanced.fgMade, att: advanced.fgAttempts };
    const value = metric === "EFG" ? advanced.efgPct : metric === "TS" ? advanced.tsPct : advanced.pps;
    if (status === "none" && (advanced.fgAttempts || advanced.ftAttempts)) status = "partial";
    if (game.status !== "final" && status === "full") status = "partial";
    return { count: advanced.fgAttempts, split, value: status === "none" ? null : value, status, shooting, advancedMetric: metric };
  }
  const shots = normalized.filter(e => metric === "FT" ? isFreeThrow(e) : isFieldGoal(e) &&
    (metric === "3PT" ? isThreeAttempt(e) : metric === "2PT" ? shotValueOf(e) === 2 : true));
  const split = isRatioMetric(metric) ? { made: shots.filter(e => e.event_type === "MADE" || e.event_type === "FT_MADE").length, att: shots.length } : null;
  let count = 0;
  if (metric === "PTS") {
    // The existing aggregators retain event-derived point rules and legacy score fallback.
    count = scope.opponent ? ev.reduce((n, e) => n + eventPoints(e), 0) : scope.playerId
      ? aggregatePlayers([game], ev, []).get(scope.playerId)?.pts ?? 0
      : scope.quarter === undefined ? aggregateTeam([game], ev).pts : ev.reduce((n, e) => n + eventPoints(e), 0);
  } else if (split) count = split.made;
  else if (metric === "3PM" || metric === "3PA") count = normalized.filter(e => isFieldGoal(e) && isThreeAttempt(e) && (metric === "3PA" || e.event_type === "MADE")).length;
  else if (["REBOUND", "OREB", "DREB"].includes(metric)) {
    const rebounds = reboundCounts(ev, !!scope.opponent);
    count = metric === "REBOUND" ? rebounds.total : metric === "OREB" ? rebounds.offensive : rebounds.defensive;
  }
  else count = normalized.filter(e => e.event_type === metric).length;
  // Recorded evidence remains visible but cannot turn untracked time into full coverage.
  if (status === "none" && (count || split?.att)) status = "partial";
  if (scope.opponent && ["REBOUND", "OREB", "DREB"].includes(metric)) {
    const rebounds = reboundCounts(ev, true);
    // Offensive-only evidence cannot establish a defensive zero or a complete total.
    if (metric === "DREB" && rebounds.total > 0 && rebounds.defensive === 0) status = "none";
    else if ((rebounds.unclassified > 0 || (metric === "REBOUND" && rebounds.offensive > 0 && rebounds.defensive === 0)) && status === "full") status = "partial";
  }
  if (scope.opponent && normalized.some(e => e.event_type === "SCORE") && (split || ["3PM", "3PA", "MADE", "MISS", "FT_MADE", "FT_MISS"].includes(metric))) status = "partial";
  if (game.status !== "final" && status === "full") status = "partial";
  return { count, split, value: status === "none" ? null : split ? pct(split) : count, status };
}

/** Spatial zones remain distinct from explicit shot-value corrections. */
export function shotLocationNotes(events: GameEvent[], scope: StatScope = {}) {
  const shots = scopedEvents(events, scope).map(e => scope.opponent ? { ...e, event_type: e.event_type.slice(4) } : e).filter(isFieldGoal);
  const zones = new Set(["rim", "paint", "midrange", "corner3", "wing3", "top3", "deep3"]);
  return {
    unmapped: shots.filter(e => e.x == null || e.y == null || !zones.has(e.zone ?? "")).length,
    corrected: shots.filter(e => (e.context?.["shot_value"] === 2 || e.context?.["shot_value"] === 3) &&
      (e.x != null && e.y != null ? isThree(e.x, e.y) !== isThreeAttempt(e) : zones.has(e.zone ?? "") && (e.zone?.endsWith("3") === true) !== isThreeAttempt(e))).length,
  };
}

export type TrendRow = { game: Game; reading: StatReading; played: boolean; eligible: boolean };
export function buildStatTrend(games: Game[], events: GameEvent[], subs: Substitution[], teamId: string, metric: StatMetric, scope: StatScope = {}, eligibility: GameEligibilityOptions = {}): TrendRow[] {
  const byGame = groupByGame(uniqueEvents(events));
  const bySub = groupByGame(subs);
  return [...new Map(games.filter(g => g.team_id === teamId && isAnalyticsEligible(g, eligibility)).map(g => [g.id, g])).values()]
    .sort((a, b) => a.game_date.localeCompare(b.game_date) || a.id.localeCompare(b.id))
    .map(game => {
      const ev = byGame.get(game.id) ?? [];
      const played = !scope.playerId || (aggregatePlayers([game], ev, bySub.get(game.id) ?? []).get(scope.playerId)?.games ?? 0) > 0;
      const reading = statReading(game, ev, metric, scope);
      return { game, reading, played, eligible: played && reading.status === "full" };
    });
}
export function trendSummary(rows: TrendRow[], excludeGameId?: string) {
  const full = rows.filter(r => r.eligible && r.game.id !== excludeGameId);
  const split = full.some(r => r.reading.split) ? full.reduce((s, r) => ({ made: s.made + (r.reading.split?.made ?? 0), att: s.att + (r.reading.split?.att ?? 0) }), { made: 0, att: 0 }) : null;
  const total = full.reduce((n, r) => n + r.reading.count, 0);
  const advancedMetric = full.find(r => r.reading.advancedMetric)?.reading.advancedMetric;
  const advanced = advancedMetric ? shootingMetrics(addShootingTotals(...full.map(r => r.reading.shooting ?? { twoMade: 0, twoAttempts: 0, threeMade: 0, threeAttempts: 0, ftMade: 0, ftAttempts: 0 }))) : null;
  const advancedAverage = advancedMetric === "EFG" ? advanced?.efgPct : advancedMetric === "TS" ? advanced?.tsPct : advancedMetric === "PPS" ? advanced?.pps : undefined;
  return { total, split, average: advancedAverage !== undefined ? advancedAverage : split ? pct(split) : full.length ? total / full.length : null, games: full.length,
    excluded: rows.filter(r => r.game.id !== excludeGameId && !r.eligible).length };
}

export function priorTrendRows(rows: TrendRow[], selected: Game | undefined) {
  return selected ? rows.filter(r => r.game.id !== selected.id && r.game.game_date <= selected.game_date) : rows;
}