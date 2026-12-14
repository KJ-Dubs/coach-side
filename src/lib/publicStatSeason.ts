import { STAT_METRICS, buildStatTrend, type StatMetric, type StatReading } from "./statTrends";
import type { Game, GameEvent } from "./types";
import { isAnalyticsEligible, type GameEligibilityOptions } from "./gameLifecycle";

export type PublicSeasonGame = {
  date: string; opponent: string; selected: boolean;
  team: Record<StatMetric, StatReading>; opponentStats: Record<StatMetric, StatReading>;
};
export type SeasonSource = { selected: string; team: string; games: Game[]; events: GameEvent[] };
/** Only per-game aggregate values cross the public boundary. No identifiers or historical roster. */
export function publicSeasonProjection(source: SeasonSource, eligibility: GameEligibilityOptions = {}): PublicSeasonGame[] {
  const metrics = Object.keys(STAT_METRICS) as StatMetric[];
  const games = source.games.filter(g => g.team_id === source.team && isAnalyticsEligible(g, eligibility));
  const ids = new Set(games.map(g => g.id));
  const events = source.events.filter(e => ids.has(e.game_id));
  const team = metrics.map(metric => [metric, buildStatTrend(games, events, [], source.team, metric, {}, eligibility)] as const);
  const opp = metrics.map(metric => [metric, buildStatTrend(games, events, [], source.team, metric, { opponent: true }, eligibility)] as const);
  const ordered = team[0]?.[1] ?? [];
  return ordered.map((r, i) => ({ date: r.game.game_date, opponent: r.game.opponent, selected: r.game.id === source.selected,
    team: Object.fromEntries(team.map(([metric, rows]) => [metric, rows[i]?.reading])) as Record<StatMetric, StatReading>,
    opponentStats: Object.fromEntries(opp.map(([metric, rows]) => [metric, rows[i]?.reading])) as Record<StatMetric, StatReading>,
  }));
}