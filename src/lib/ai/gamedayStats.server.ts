/**
 * Loads one team's final games, events, substitutions and roster names through
 * the signed-in coach's own database session (row security applies). Every
 * call re-checks coach membership and the target team's Complete entitlement,
 * so a coach can never read another team's stats through the assistant.
 */
import { CoachSideError, requireCoachTeam, type Db } from "@/lib/coachside/service";
import type { Game, GameEvent, Substitution } from "@/lib/types";
import { billingEnforced, teamHasAiAccess } from "./access.server";
import type { StatsBundle } from "./gamedayStats";
import { eligibleGames } from "@/lib/gameLifecycle";

const PAGE = 1000;
async function pages<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new CoachSideError("SERVER_ERROR", "Could not load GameDay stats.");
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}
const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export async function loadTeamStats(db: Db, teamId: string) {
  const { team } = await requireCoachTeam(db, teamId);
  if (!(await teamHasAiAccess(db, team.id, await billingEnforced())))
    throw new CoachSideError("NO_ACCESS", "GameDay stats in the assistant need CoachSide Complete on that team.");
  const games = eligibleGames(await pages<Game>((f, t) => db.from("games").select("*").eq("team_id", team.id).eq("status", "final").order("game_date").order("id").range(f, t)), { includeScrimmages: true });
  const ids = games.map((g) => g.id);
  const events: GameEvent[] = [];
  const subs: Substitution[] = [];
  for (const part of chunk(ids, 60)) {
    events.push(...(await pages<GameEvent>((f, t) => db.from("game_events").select("*").in("game_id", part).order("created_at").order("id").range(f, t))));
    subs.push(...(await pages<Substitution>((f, t) => db.from("substitutions").select("*").in("game_id", part).order("created_at").order("id").range(f, t))));
  }
  const players = await pages<StatsBundle["players"][number]>((f, t) => db.from("players").select("id,jersey,name").eq("team_id", team.id).order("id").range(f, t));
  const bundle: StatsBundle = { games: games.filter((g) => g.team_id === team.id), events, subs, players };
  return { team: { name: team.name, season: (team as { season?: string }).season ?? null }, bundle };
}
