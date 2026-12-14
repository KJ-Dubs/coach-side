import type { Team } from "./types";

type TeamLike = Pick<Team, "id" | "name" | "season"> & { previous_season_team_id?: string | null };

/** Every authorized team, newest season first, with labels unique even for same name + season. */
export function teamSelectOptions<T extends TeamLike>(teams: readonly T[]): { id: string; label: string }[] {
  const counts = new Map<string, number>();
  for (const t of teams) counts.set(`${t.name}|${t.season}`, (counts.get(`${t.name}|${t.season}`) ?? 0) + 1);
  const seen = new Map<string, number>();
  return [...teams]
    .sort((a, b) => b.season.localeCompare(a.season) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .map((t) => {
      const key = `${t.name}|${t.season}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      return { id: t.id, label: `${t.name} · ${t.season}${(counts.get(key) ?? 0) > 1 ? ` (${n})` : ""}` };
    });
}

/** Resolve a team ID only when it is in the authorized list; never falls back to pooling. */
export function resolveTeamId<T extends TeamLike>(teams: readonly T[], requested: string | null | undefined): string | null {
  if (requested && teams.some((t) => t.id === requested)) return requested;
  return null;
}

/**
 * Season switch for the current team: follow explicit season lineage
 * (previous_season_team_id) in either direction; otherwise return the season's
 * teams as choices so nothing silently switches to an unrelated team.
 */
export function seasonSwitch<T extends TeamLike>(
  teams: readonly T[],
  current: T | null,
  season: string,
): { teamId: string } | { choices: T[] } {
  const inSeason = teams.filter((t) => t.season === season);
  if (current) {
    if (current.season === season) return { teamId: current.id };
    const byId = new Map(teams.map((t) => [t.id, t]));
    const related = new Set<string>([current.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const t of teams) {
        const prev = t.previous_season_team_id;
        if (prev && byId.has(prev) && related.has(prev) !== related.has(t.id)) { related.add(prev); related.add(t.id); changed = true; }
      }
    }
    const lineage = inSeason.filter((t) => related.has(t.id));
    if (lineage.length === 1) return { teamId: lineage[0]!.id };
  }
  return { choices: inSeason };
}
