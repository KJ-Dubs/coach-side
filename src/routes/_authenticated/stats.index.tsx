import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { BubbleButton, EmptyState, Label, Note, Panel, Pill, StatTile } from "@/components/Bubbles";
import { ShootingHeatmap } from "@/components/game/ShootingHeatmap";
import { StatsTabs } from "@/components/StatsTabs";
import { fetchPlayers, fetchSeasonBundle } from "@/lib/data";
import { eligibleGames } from "@/lib/gameLifecycle";
import { aggregateTeam, fmtPct, fmtPer, fmtSplit, gameResult, gameScore, groupByGame, seasonsOf } from "@/lib/stats";
import { useCurrentTeam } from "@/lib/teamContext";
import { seasonSwitch } from "@/lib/statsTeamSelect";
import { TeamSelect } from "@/components/stats/TeamSelect";
import { useAiPageContext } from "@/lib/aiPageContext";

export const Route = createFileRoute("/_authenticated/stats/")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Stats Overview — CoachSide" },
      {
        name: "description",
        content:
          "Season record, scoring and shooting at a glance, with game history, player stats, team stats and shot charts in one place.",
      },
      { property: "og:title", content: "Stats Overview — CoachSide" },
      { property: "og:description", content: "Your season in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: StatsOverview,
});

function StatsOverview() {
  const { team, teams, teamId, setTeam, loading: teamsLoading } = useCurrentTeam();
  const [scope, setScope] = useState<"team" | "player">("team");
  const [playerId, setPlayerId] = useState("");
  const season = team?.season ?? "";
  const [seasonChoice, setSeasonChoice] = useState<{ season: string; teams: typeof teams } | null>(null);

  const bundle = useQuery({
    queryKey: ["season-bundle", "shooting-overview", teamId],
    queryFn: () => fetchSeasonBundle({ teamId: teamId!, includeScrimmages: true }),
    enabled: !!teamId,
  });
  const roster = useQuery({
    queryKey: ["players", teamId],
    queryFn: () => fetchPlayers(teamId!),
    enabled: !!teamId,
  });

  useEffect(() => { setPlayerId(""); setSeasonChoice(null); }, [teamId]);

  const officialGames = useMemo(
    () => eligibleGames(bundle.data?.games ?? []).filter((game) => game.team_id === teamId),
    [bundle.data, teamId],
  );
  const shootingGames = useMemo(
    () => eligibleGames(bundle.data?.games ?? [], { includeScrimmages: true }).filter((game) => game.team_id === teamId),
    [bundle.data, teamId],
  );
  const officialIds = useMemo(() => new Set(officialGames.map((game) => game.id)), [officialGames]);
  const shootingIds = useMemo(() => new Set(shootingGames.map((game) => game.id)), [shootingGames]);
  const events = useMemo(
    () => (bundle.data?.events ?? []).filter((event) => officialIds.has(event.game_id)),
    [bundle.data, officialIds],
  );
  const shootingEvents = useMemo(
    () => (bundle.data?.events ?? []).filter((event) => shootingIds.has(event.game_id)),
    [bundle.data, shootingIds],
  );

  const line = aggregateTeam(officialGames, events);
  const byGame = groupByGame(events);
  const record = officialGames.reduce(
    (acc, game) => {
      const result = gameResult(game, byGame.get(game.id) ?? []);
      if (result === "W") acc.w += 1;
      else if (result === "L") acc.l += 1;
      return acc;
    },
    { w: 0, l: 0 },
  );
  const recent = [...officialGames].sort((a, b) => b.game_date.localeCompare(a.game_date)).slice(0, 5);
  const selectedPlayer = roster.data?.find((player) => player.id === playerId) ?? null;
  useAiPageContext(
    { page: "stats_overview", teamId, scope, ...(scope === "player" && playerId ? { playerIds: [playerId] } : {}) },
    { team: team?.name ?? null, players: scope === "player" && selectedPlayer ? `#${selectedPlayer.jersey} ${selectedPlayer.name}` : null },
  );
  const selectedPlayerIds = useMemo(() => scope === "team" ? null : playerId ? [playerId] : [], [scope, playerId]);
  const shootingTitle = scope === "team"
    ? `Shooting Efficiency · ${team?.name ?? "Team"}`
    : `Shooting Efficiency · ${selectedPlayer ? `#${selectedPlayer.jersey} ${selectedPlayer.name}` : "Choose a player"}`;

  const chooseSeason = (nextSeason: string) => {
    const result = seasonSwitch(teams, team, nextSeason);
    if ("teamId" in result) { setSeasonChoice(null); setTeam(result.teamId); }
    else if (result.choices.length === 1 && !team) setTeam(result.choices[0]!.id);
    else setSeasonChoice({ season: nextSeason, teams: result.choices });
  };

  return (
    <AppShell title="Team Stats" subtitle={team ? `${team.name} · ${team.season}` : "Season reporting"}>
      <StatsTabs />

      <Panel className="mb-3 flex flex-wrap items-center gap-2">
        <TeamSelect teams={teams} value={teamId} onChange={setTeam} loading={teamsLoading} />
        {seasonsOf(teams).length > 1 ? <Label className="sm:ml-2">Season</Label> : null}
        {seasonsOf(teams).map((seasonLabel) => (
          <BubbleButton
            key={seasonLabel}
            size="sm"
            tone={seasonLabel === season ? "flame" : "neutral"}
            onClick={() => chooseSeason(seasonLabel)}
          >
            {seasonLabel}
          </BubbleButton>
        ))}
        {teamsLoading ? <Pill tone="muted">Loading teams…</Pill> : null}
        {seasonChoice ? (
          <div className="flex w-full flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface-2/60 p-2" data-testid="season-team-choices">
            <Pill tone="muted">{seasonChoice.teams.length ? `Choose a ${seasonChoice.season} team` : `No teams in ${seasonChoice.season}`}</Pill>
            {seasonChoice.teams.map((candidate) => (
              <BubbleButton key={candidate.id} size="sm" tone="neutral" onClick={() => setTeam(candidate.id)}>{candidate.name} · {candidate.season}</BubbleButton>
            ))}
            <BubbleButton size="sm" tone="neutral" onClick={() => setSeasonChoice(null)}>Cancel</BubbleButton>
          </div>
        ) : null}
      </Panel>

      {!team && !teamsLoading ? (
        <Panel><EmptyState>No team selected — choose an authorized team to see stats</EmptyState></Panel>
      ) : (
        <>
          <Panel className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatTile label="Record" value={`${record.w}-${record.l}`} tone="grape" />
            <StatTile label="Games" value={officialGames.length} />
            <StatTile label="Points / game" value={fmtPer(line.pts, officialGames.length)} tone="flame" />
            <StatTile label="FG" value={fmtSplit(line.fg)} hint={fmtPct(line.fg)} />
          </Panel>

          {bundle.isLoading ? (
            <Panel className="mb-3"><EmptyState>Loading Shooting Efficiency…</EmptyState></Panel>
          ) : bundle.isError ? (
            <Panel className="mb-3"><EmptyState>Shooting stats could not be loaded. Try again.</EmptyState></Panel>
          ) : teamId ? (
            <ShootingHeatmap
              key={teamId}
              games={shootingGames}
              events={shootingEvents}
              selectedPlayerIds={selectedPlayerIds}
              title={shootingTitle}
              scopeControls={
                <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface-2/60 p-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Label>Scope</Label>
                    <BubbleButton size="sm" tone={scope === "team" ? "grape" : "neutral"} onClick={() => setScope("team")}>Whole team</BubbleButton>
                    <BubbleButton size="sm" tone={scope === "player" ? "flame" : "neutral"} onClick={() => setScope("player")}>Player</BubbleButton>
                    {scope === "player" ? (
                      <select
                        aria-label="Shooting player"
                        className="min-h-11 max-w-full rounded-full border border-input bg-surface-2 px-3 text-sm font-bold"
                        value={playerId}
                        onChange={(event) => setPlayerId(event.target.value)}
                      >
                        <option value="">Choose a player</option>
                        {(roster.data ?? []).map((player) => <option key={player.id} value={player.id}>#{player.jersey} · {player.name}</option>)}
                      </select>
                    ) : null}
                    {roster.isLoading ? <Pill tone="muted">Loading roster…</Pill> : null}
                    {roster.isError ? <Pill tone="danger">Roster unavailable</Pill> : null}
                  </div>
                  <Note>Full selected season by default. Record and recent games always use official games; the scrimmage toggle affects shooting analytics only.</Note>
                  {scope === "player" && !playerId && !roster.isLoading ? <Pill tone="muted">Choose a player to see individual shooting</Pill> : null}
                </div>
              }
            />
          ) : null}

          <Panel className="my-3 flex flex-col gap-2">
            <Label>Recent games</Label>
            {bundle.isLoading ? (
              <EmptyState>Loading games…</EmptyState>
            ) : !recent.length ? (
              <EmptyState>Finish an official game to start building season reports</EmptyState>
            ) : (
              recent.map((game) => {
                const gameEvents = byGame.get(game.id) ?? [];
                const score = gameScore(game, gameEvents);
                return (
                  <div
                    key={game.id}
                    className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-surface-2/70 p-2"
                  >
                    <Pill tone={gameResult(game, gameEvents) === "W" ? "success" : "muted"}>
                      {gameResult(game, gameEvents) ?? "—"}
                    </Pill>
                    <span className="text-base font-black text-foreground">
                      {game.home_away === "away" ? "@" : "vs"} {game.opponent}
                    </span>
                    <Pill tone="muted">{score.team}-{score.opp}</Pill>
                    <Pill tone="muted">{new Date(game.game_date).toLocaleDateString()}</Pill>
                    <Link to="/review/$gameId" params={{ gameId: game.id }} className="ml-auto">
                      <BubbleButton size="sm" tone="grape">Review</BubbleButton>
                    </Link>
                  </div>
                );
              })
            )}
          </Panel>
        </>
      )}

      <Panel className="flex flex-col items-center gap-3">
        <Note className="w-full text-left">Game history, player reporting and shot charts all live in these tabs.</Note>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/games"><BubbleButton size="sm" tone="neutral">All games</BubbleButton></Link>
          <Link to="/stats/players" search={{ team: teamId ?? undefined }}><BubbleButton size="sm" tone="neutral">Player stats</BubbleButton></Link>
          <Link to="/stats/team" search={{ team: teamId ?? undefined }}><BubbleButton size="sm" tone="neutral">Team stats</BubbleButton></Link>
        </div>
      </Panel>
    </AppShell>
  );
}
