import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { BubbleButton, Label, Panel, Pill, StatTile } from "@/components/Bubbles";
import { trackActivity, trackActivityOnce, notifyProgressChanged } from "@/lib/activity";
import { Court, toLocal, type CourtZoom } from "@/components/court/Court";
import { foldToNearBasket } from "@/lib/shootingZones";
import { useAiPageContext } from "@/lib/aiPageContext";
import { fetchEvents, fetchGame, fetchPlayers, fetchSubs } from "@/lib/data";
import { cacheGet, cacheSet, pendingOps } from "@/lib/offline";
import { fmtSplit, gameResult, opponentLine, scoreFromEvents } from "@/lib/stats";
import { reconcileGameEvents } from "@/lib/eventReconciliation";
import { formatClock, ZONE_LABEL, type Zone } from "@/lib/court";
import { statColor } from "@/lib/statColors";
import { buildGamePdf, boxRow } from "@/lib/pdf";
import { supabase } from "@/integrations/supabase/client";
import type { GameEvent } from "@/lib/types";
import { PostGameEditor } from "@/components/game/PostGameEditor";
import { TrackingCoverageCard } from "@/components/game/TrackingCoverage";
import { COVERAGE_LABEL, STAT_CATEGORY_FOR, TRACKING_LABELS, computeCoverage } from "@/lib/gameConfig";
import { ShareGameButton } from "@/components/game/ShareGameButton";
import { GameLifecycleControls, GameTypeBadge } from "@/components/game/GameLifecycleControls";
import { isAnalyticsEligible, isPublicGameShareable } from "@/lib/gameLifecycle";
import { StatTrendSheet, formatStatReading } from "@/components/game/StatTrendSheet";
import { ShootingHeatmap } from "@/components/game/ShootingHeatmap";
import { STAT_METRICS, scopedEvents, shotLocationNotes, statReading, uniqueEvents, type StatMetric, type StatScope } from "@/lib/statTrends";
import { ChartNoAxesCombined } from "lucide-react";

export const Route = createFileRoute("/_authenticated/review/$gameId")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Game Report — CoachSide" },
      {
        name: "description",
        content:
          "Box score, colour-coded shot and rebound maps by team or player, plus a shareable PDF game report.",
      },
      { property: "og:title", content: "Game Report — CoachSide" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        property: "og:description",
        content: "Colour-coded location maps, box score and shareable PDF reports.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { edit?: boolean } =>
    s["edit"] === true || s["edit"] === "1" || s["edit"] === 1 ? { edit: true } : {},
  component: ReviewPage,
});

const MAP_TYPES = [
  "ALL",
  "MADE",
  "MISS",
  "REBOUND",
  "ASSIST",
  "STEAL",
  "TURNOVER",
  "BLOCK",
  "FOUL",
] as const;

function ReviewPage() {
  const { gameId } = Route.useParams();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const game = useQuery({ queryKey: ["game", gameId], queryFn: () => fetchGame(gameId) });
  const players = useQuery({
    queryKey: ["players", game.data?.team_id],
    queryFn: () => fetchPlayers(game.data!.team_id),
    enabled: !!game.data,
  });
  // Server first; if the gym wifi is down, fall back to the locally cached events
  // so the coach can still review right after End Game.
  const eventsQ = useQuery({
    queryKey: ["events", gameId],
    queryFn: async () => {
      const ops = await pendingOps();
      const cached = (await cacheGet<GameEvent[]>(`game-events-${gameId}`)) ?? [];
      try {
        const server = await fetchEvents(gameId);
        const merged = reconcileGameEvents(server, cached, ops, gameId);
        void cacheSet(`game-events-${gameId}`, merged).catch(() => undefined);
        return merged;
      } catch (err) {
        const merged = reconcileGameEvents([], cached, ops, gameId, false);
        if (merged.length) return merged;
        throw err;
      }
    },
  });
  const subsQ = useQuery({ queryKey: ["subs", gameId], queryFn: () => fetchSubs(gameId) });

  const [playerFilter, setPlayerFilter] = useState<string | "ALL">("ALL");
  const [quarterFilter, setQuarterFilter] = useState<number | "ALL">("ALL");
  const [mapType, setMapType] = useState<(typeof MAP_TYPES)[number]>("ALL");
  const [mapZoom, setMapZoom] = useState<CourtZoom>("left");
  const [trendMetric, setTrendMetric] = useState<StatMetric | null>(null);
  const [opponentScope, setOpponentScope] = useState(false);

  const events = eventsQ.data ?? [];
  const roster = players.data ?? [];
  const byId = useMemo(() => new Map(roster.map((p) => [p.id, p])), [roster]);
  const jersey = (id: string | null) => (id ? `#${byId.get(id)?.jersey ?? "?"}` : "OPP");

  const periods = game.data?.periods ?? 4;
  const maxPeriod = events.reduce((m, e) => Math.max(m, e.quarter), periods);
  const periodList = Array.from({ length: maxPeriod }, (_, i) => i + 1);

  const statScope: StatScope = {
    ...(playerFilter !== "ALL" && !opponentScope ? { playerId: playerFilter } : {}),
    ...(quarterFilter !== "ALL" ? { quarter: quarterFilter } : {}),
    opponent: opponentScope,
  };
  const filtered = scopedEvents(events, statScope);
  const locationNotes = shotLocationNotes(events, statScope);

  const mapEvents = filtered.filter((e) => {
    if (e.x == null || e.y == null) return false;
    const type = opponentScope ? String(e.event_type).replace(/^OPP_/, "") : e.event_type;
    if (mapType === "ALL")
      return ["MADE", "MISS", "FT_MADE", "FT_MISS", "REBOUND", "ASSIST", "STEAL", "TURNOVER", "BLOCK", "FOUL"].includes(
        String(type),
      );
    if (mapType === "MADE") return type === "MADE" || type === "FT_MADE";
    if (mapType === "MISS") return type === "MISS" || type === "FT_MISS";
    return type === mapType;
  });

  // Stored x is in half-court units (1 = half line, up to 2 in the backcourt);
  // project into the visible slice so Full Court shows everything and Half
  // Court shows just the attacking end.
  const plotted = useMemo(
    () =>
      mapEvents.map((e) => ({
        e,
        // Half Court folds far-basket field goals onto the near basket (both baskets combined).
        p: (() => { const t = String(e.event_type).replace(/^OPP_/, ""); const pt = mapZoom === "left" && (t === "MADE" || t === "MISS") ? foldToNearBasket(e.x as number, e.y as number) : { x: e.x as number, y: e.y as number }; return toLocal(mapZoom, { x: pt.x / 2, y: pt.y }); })(),
      })).filter((m) => m.p.x >= 0 && m.p.x <= 1 && m.p.y >= 0 && m.p.y <= 1),
    [mapEvents, mapZoom],
  );

  const box = roster.map((p) => ({ p, ...boxRow(p, events) }));

  const zones: Zone[] = ["rim", "paint", "midrange", "corner3", "wing3", "top3", "deep3"];
  const zoneRows = zones.map((z) => {
    const shots = filtered.filter(
      (e) => e.zone === z && e.x != null && e.y != null && ["MADE", "MISS", "OPP_MADE", "OPP_MISS"].includes(e.event_type),
    );
    const made = shots.filter((e) => e.event_type === "MADE" || e.event_type === "OPP_MADE").length;
    return { z, made, att: shots.length };
  });

  const { team: teamScore, opp: oppScore } = scoreFromEvents(events);
  const opp = opponentLine(events);
  const oppFouls = events.filter((e) => e.event_type === "OPP_FOUL").length;
  const isFinal = game.data?.status === "final";
  useAiPageContext(
    game.data ? { page: "game_review", gameId, teamId: game.data.team_id } : null,
    { game: game.data ? `vs ${game.data.opponent}` : null },
  );
  const result = game.data ? gameResult(game.data, eventsQ.data ?? []) : null;

  const coverage = useMemo(() => computeCoverage(game.data ?? {}, events), [game.data, events]);
  // Player-level columns need both the category and individual tracking.
  const colStatus = (h: string) => {
    const k = STAT_CATEGORY_FOR[h];
    if (!k) return "full" as const;
    const a = coverage[k].status;
    const p = coverage.players.status;
    if (a === "none" || p === "none") return "none" as const;
    return a === "full" && p === "full" ? ("full" as const) : ("partial" as const);
  };
  const cell = (h: string, v: number) => (colStatus(h) === "none" && v === 0 ? "—" : v);
  const oppCell = (k: "oppRebounds" | "oppTurnovers" | "rebounds", v: number) =>
    coverage[k].status === "none" && v === 0 ? "—" : coverage[k].status === "partial" ? `${v} · Partial` : v;
  const boxNotes = [
    ...(coverage.players.status !== "full" ? [`Individual player stats: ${COVERAGE_LABEL[coverage.players.status].toLowerCase()}.`] : []),
    ...Object.entries(STAT_CATEGORY_FOR)
      .filter(([, k]) => coverage[k].status !== "full")
      .map(([h, k]) => `${h === "PF" ? "Fouls" : TRACKING_LABELS.find((t) => t.key === k)?.label} ${coverage[k].status === "partial" ? "were only tracked for part of this game (*)" : "were not tracked (—)"}.`),
  ];
  const canEdit = useQuery({
    queryKey: ["is-team-coach", game.data?.team_id],
    queryFn: async () => {
      const { data } = await supabase.rpc("is_team_coach", { _team: game.data!.team_id });
      return data === true;
    },
    enabled: !!game.data,
  });
  const coach = canEdit.data === true;
  const editMode = isFinal && coach && !game.data?.trashed_at && !!search.edit;
  const setEditMode = (on: boolean) =>
    navigate({ to: "/review/$gameId", params: { gameId }, search: on ? { edit: true } : {}, replace: true });

  const deleteEvent = async (e: GameEvent) => {
    await supabase.from("game_events").delete().eq("id", e.id);
    void eventsQ.refetch();
  };

  const exportPdf = (scope: "team" | "player") => {
    if (!game.data) return;
    const selected =
      scope === "player" && playerFilter !== "ALL"
        ? roster.filter((p) => p.id === playerFilter)
        : roster;
    const doc = buildGamePdf({
      title: `${game.data.opponent} — Game Report`,
      subtitle: `${game.data.game_date} · CoachSide`,
      players: selected,
      events,
      teamScore,
      oppScore,
      zones,
    });
    doc.save(
      scope === "player" && playerFilter !== "ALL"
        ? `player-${byId.get(playerFilter)?.jersey}-report.pdf`
        : `team-game-report.pdf`,
    );
    toast.success("PDF report downloaded");
    void trackActivity("stats_exported", { teamId: game.data.team_id, entityId: game.data.id });
  };

  return (
    <AppShell
      wide
      balancedTitle
      title={game.data ? `${game.data.opponent} — Report` : "Game Report"}
      subtitle={game.data?.game_date}
    >
      <Panel className="mb-3 grid min-w-0 max-w-full grid-cols-2 gap-1.5 p-1.5 sm:grid-cols-3">
          <BubbleButton size="sm" tone="grape" onClick={() => exportPdf("team")}>
            PDF · Whole team
          </BubbleButton>
          <BubbleButton
            size="sm"
            tone="flame"
            disabled={playerFilter === "ALL"}
            onClick={() => exportPdf("player")}
          >
            PDF · Selected player
          </BubbleButton>
          {isFinal ? (
            <BubbleButton
              tone="neutral"
              size="sm"
              onClick={() => navigate({ to: "/games" })}
            >
              Game History
            </BubbleButton>
          ) : (
            <BubbleButton
              tone="neutral"
              size="sm"
              onClick={() => navigate({ to: "/game/$gameId", params: { gameId } })}
            >
              Back To Live Court
            </BubbleButton>
          )}
      </Panel>
      {game.data && coach ? <div className="mb-3"><GameLifecycleControls game={game.data} /></div> : null}
      {isFinal && coach && !game.data?.trashed_at ? (
        <div className="mb-3 flex min-w-0 max-w-full flex-wrap items-center justify-center gap-2">
          {!editMode ? (
            <BubbleButton size="md" tone="flame" onClick={() => setEditMode(true)}>
              Edit Game Stats
            </BubbleButton>
          ) : null}
          {game.data && isPublicGameShareable(game.data) ? <ShareGameButton gameId={gameId} size="md" /> : null}
        </div>
      ) : null}
      {editMode && game.data ? (
        <PostGameEditor
          game={game.data}
          events={events}
          roster={roster}
          onChanged={async () => (await eventsQ.refetch()).data ?? []}
          onDone={() => setEditMode(false)}
        />
      ) : null}
      {game.data ? <TrackingCoverageCard coverage={coverage} periods={game.data.periods} /> : null}
      <Panel className="mb-3 flex min-w-0 max-w-full flex-wrap items-center gap-2">
        <Label>Opponent</Label>
        <Pill tone="flame">FG {fmtSplit(opp.fg)}</Pill>
        <Pill tone="muted">3PT {fmtSplit(opp.three)}</Pill>
        <Pill tone="muted">FT {fmtSplit(opp.ft)}</Pill>
        <Pill tone="flame">OREB {game.data ? formatStatReading(statReading(game.data, events, "OREB", { opponent: true })) : "—"}</Pill>
        <Pill tone="muted">DREB {game.data ? formatStatReading(statReading(game.data, events, "DREB", { opponent: true })) : "—"}</Pill>
        <Pill tone="muted">TO {oppCell("oppTurnovers", opp.to)}</Pill>
      </Panel>
      <Panel className="mb-3 flex min-w-0 max-w-full flex-wrap items-center gap-2">
        <Pill tone={isFinal ? "grape" : "flame"}>{game.data?.trashed_at ? "TRASHED — preserved" : isFinal ? "FINAL — saved" : "In progress"}</Pill>
        {game.data ? <GameTypeBadge game={game.data} /> : null}
        {result ? (
          <Pill tone={result === "W" ? "success" : result === "L" ? "danger" : "muted"}>
            {result === "W" ? "WIN" : result === "L" ? "LOSS" : "TIE"}
          </Pill>
        ) : null}
        {game.data ? (
          <>
            <Pill tone="muted">{game.data.home_away === "away" ? "Away" : "Home"}</Pill>
            <Pill tone="muted">
              {game.data.periods} × {game.data.period_minutes} min
            </Pill>
            {game.data.quarter > game.data.periods ? <Pill tone="flame">Overtime</Pill> : null}
          </>
        ) : null}
        {game.data && isAnalyticsEligible(game.data) ? <Label>Counted in Official Team & Player Stats</Label> : null}
        {game.data?.game_type === "scrimmage" ? <Label>Scrimmage · excluded unless included</Label> : null}
        {game.data?.game_type === "test" ? <Label>Test · never counted or publicly shared</Label> : null}
        {!isFinal && game.data && !game.data.trashed_at ? (
          <BubbleButton
            size="sm"
            tone="flame"
            onClick={() => navigate({ to: "/game/$gameId", params: { gameId } })}
          >
            Resume live court
          </BubbleButton>
        ) : null}
      </Panel>
      <div className="mb-3 grid min-w-0 max-w-full grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <StatTile label="Us" value={teamScore} tone="grape" />
        <StatTile label="Opponent" value={oppScore} tone="flame" />
        <StatTile label="Opp fouls" value={oppFouls} />
        <StatTile label="Events" value={events.length} />
        <StatTile label="Subs" value={subsQ.data?.length ?? 0} />
      </div>

      <Panel className="mb-3 flex min-w-0 max-w-full flex-wrap items-center gap-2 overflow-hidden">
        <Label>Filters</Label>
        <BubbleButton
          size="sm"
          tone={playerFilter === "ALL" ? "grape" : "neutral"}
          onClick={() => setPlayerFilter("ALL")}
        >
          Whole team
        </BubbleButton>
        {roster.map((p) => (
          <BubbleButton
            key={p.id}
            size="sm"
            tone={playerFilter === p.id ? "grape" : "neutral"}
            onClick={() => setPlayerFilter(p.id)}
          >
            #{p.jersey}
          </BubbleButton>
        ))}
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" />
        <BubbleButton
          size="sm"
          tone={quarterFilter === "ALL" ? "flame" : "neutral"}
          onClick={() => setQuarterFilter("ALL")}
        >
          All periods
        </BubbleButton>
        {periodList.map((q) => (
          <BubbleButton
            key={q}
            size="sm"
            tone={quarterFilter === q ? "flame" : "neutral"}
            onClick={() => setQuarterFilter(q)}
          >
            {q > periods ? `OT${q - periods}` : `Q${q}`}
          </BubbleButton>
        ))}
      </Panel>

      {game.data ? <ShootingHeatmap games={[game.data]} events={opponentScope ? [] : filtered} defaultGameId={game.data.id} title="Game shooting zones" /> : null}
      {game.data && trendMetric ? <StatTrendSheet teamId={game.data.team_id} metric={trendMetric} scope={statScope}
        scopeLabel={opponentScope ? "Opponent · team-level" : playerFilter === "ALL" ? "Whole team" : `Player ${jersey(playerFilter)}`}
        currentGame={game.data} currentEvents={events} currentSubs={subsQ.data ?? []}
        onClose={() => setTrendMetric(null)} onResetPeriod={() => { setQuarterFilter("ALL"); }} /> : null}

      <div className="grid min-w-0 max-w-full grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <Panel className="flex min-w-0 max-w-full flex-col gap-2 overflow-hidden">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <Label>Location map</Label>
            <BubbleButton size="sm" tone={!opponentScope ? "grape" : "neutral"} onClick={() => setOpponentScope(false)}>Our team</BubbleButton>
            <BubbleButton size="sm" tone={opponentScope ? "flame" : "neutral"} onClick={() => setOpponentScope(true)}>Opponent · team only</BubbleButton>
            <Label>Map filters</Label>
            {MAP_TYPES.map((c) => (
              <BubbleButton
                key={c}
                size="sm"
                tone={mapType === c ? "grape" : "neutral"}
                onClick={() => setMapType(c)}
              >
                {c === "ALL" ? "EVERYTHING" : c}
              </BubbleButton>
            ))}
            <Pill tone="muted">{eventsQ.isPending ? "Loading events…" : `${plotted.length} plotted · ${filtered.length} scoped events`}</Pill>
          </div>
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <BubbleButton
              size="sm"
              tone={mapZoom === "left" ? "flame" : "neutral"}
              onClick={() => setMapZoom("left")}
            >
              Half Court
            </BubbleButton>
            <BubbleButton
              size="sm"
              tone={mapZoom === "full" ? "flame" : "neutral"}
              onClick={() => setMapZoom("full")}
            >
              Full Court
            </BubbleButton>
          </div>
          <Court
            className="max-w-full"
            variant="full"
            zoom={mapZoom}
            cursor="default"
            overlay={
              <svg className="pointer-events-none absolute inset-0 h-full w-full">
                {plotted.map(({ e, p }) => {
                  const c = statColor(String(e.event_type));
                  const hollow = e.event_type === "MISS" || e.event_type === "FT_MISS" || e.event_type === "OPP_MISS" || e.event_type === "OPP_FT_MISS";
                  return (
                    <circle
                      key={e.id}
                      cx={`${p.x * 100}%`}
                      cy={`${p.y * 100}%`}
                      r={7}
                      fill={hollow ? "transparent" : c}
                      stroke={c}
                      strokeWidth={2.5}
                      opacity={0.8}
                    />
                  );
                })}
              </svg>
            }
          />
          <div className="flex min-w-0 max-w-full flex-wrap gap-2">
            <Label>Counts · compare</Label>
            {game.data ? (["PTS", "3PM", "3PA", "MADE", "MISS", "FT_MADE", "FT_MISS", "REBOUND", "OREB", "DREB", "ASSIST", "STEAL", "TURNOVER", "BLOCK", "FOUL", "OUT_OF_BOUNDS"] as StatMetric[])
              .filter(t => !opponentScope || !["ASSIST", "STEAL", "BLOCK", "OUT_OF_BOUNDS"].includes(t))
              .filter(t => t !== "OUT_OF_BOUNDS" || (game.data && statReading(game.data, events, t, statScope).count > 0))
              .map(t => <BubbleButton key={t} size="sm" onClick={() => setTrendMetric(t)} aria-label={`${STAT_METRICS[t]} comparison`}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: statColor(`${opponentScope ? "OPP_" : ""}${["OREB", "DREB"].includes(t) ? "REBOUND" : ["PTS", "3PM", "3PA"].includes(t) ? "MADE" : t}`) }} />
                {STAT_METRICS[t]} {eventsQ.isPending ? "…" : game.data ? formatStatReading(statReading(game.data, events, t, statScope)) : "—"}
                <ChartNoAxesCombined className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </BubbleButton>) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {game.data ? (["3PT", "2PT", "FG", "FT", "EFG", "TS", "PPS"] as StatMetric[]).map(t => <BubbleButton key={t} tone={t === "3PT" ? "grape" : "neutral"} className="min-w-0 flex-col rounded-xl py-3" onClick={() => setTrendMetric(t)} aria-label={`${STAT_METRICS[t]} comparison`}>
              <span className="text-xs">{STAT_METRICS[t]}</span><span className="text-sm font-black">{eventsQ.isPending ? "…" : game.data ? formatStatReading(statReading(game.data, events, t, statScope)) : "—"}</span>
              <span className="flex items-center gap-1 text-xs"><ChartNoAxesCombined className="h-3.5 w-3.5" />Compare</span>
            </BubbleButton>) : null}
          </div>
          <Label>Spatial zone breakdown · location only{coverage.shotLocations.status !== "full" ? ` · ${COVERAGE_LABEL[coverage.shotLocations.status]}` : ""}</Label>
          {locationNotes.unmapped || locationNotes.corrected ? <Pill tone="flame">{locationNotes.unmapped} unmapped attempts · {locationNotes.corrected} shot-value / location corrections · Overall totals use actual shot values, not zone sums</Pill> : null}
          <div className="flex min-w-0 max-w-full flex-wrap gap-2">
            {zoneRows.map((r) => (
              <Pill key={r.z} tone={r.att ? "grape" : "muted"}>
                {ZONE_LABEL[r.z]}: {coverage.shotLocations.status === "none" && !r.att ? "—" : `${r.made}/${r.att}`}
                {r.att ? ` · ${Math.round((r.made / r.att) * 100)}%` : ""}
              </Pill>
            ))}
          </div>
        </Panel>

        <div className="flex min-w-0 max-w-full flex-col gap-3">
          <Panel className="flex min-w-0 max-w-full flex-col gap-2 overflow-hidden">
            <Label>Box score</Label>
            {boxNotes.length ? (
              <div className="rounded-2xl border border-flame/50 bg-flame/10 px-3 py-2 text-xs font-bold">{boxNotes.join(" ")}</div>
            ) : null}
            <div className="max-w-full overflow-x-auto overscroll-x-contain rounded-2xl border border-border bg-surface-2/60 p-2">
              <table className="w-full min-w-[520px] text-xs font-bold">
                <thead>
                  <tr className="text-muted-foreground">
                    {["#", "PTS", "FG", "3", "FT", "REB", "AST", "STL", "TO", "BLK", "PF"].map((h) => (
                      <th key={h} className="px-1.5 py-1 text-left">
                        {h}{colStatus(h) === "partial" ? "*" : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {box.map((r) => (
                    <tr key={r.p.id} className="border-t border-border/60">
                      <td className="px-1.5 py-1.5">
                        <span className="rounded-full bg-grape/25 px-2 py-0.5">#{r.p.jersey}</span>
                      </td>
                      <td className="px-1.5">{r.pts}</td>
                      <td className="px-1.5">
                        {r.fgm}/{r.fga}
                      </td>
                      <td className="px-1.5">{r.threes}</td>
                      <td className="px-1.5">
                        {r.ftm}/{r.fta}
                      </td>
                      <td className="px-1.5">{cell("REB", r.reb)}</td>
                      <td className="px-1.5">{cell("AST", r.ast)}</td>
                      <td className="px-1.5">{cell("STL", r.stl)}</td>
                      <td className="px-1.5">{cell("TO", r.to)}</td>
                      <td className="px-1.5">{cell("BLK", r.blk)}</td>
                      <td className="px-1.5">{cell("PF", r.pf)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel className="flex min-w-0 max-w-full flex-col gap-2 overflow-hidden">
            <Label>Substitution timeline</Label>
            <div className="flex max-h-52 flex-col gap-1.5 overflow-y-auto">
              {subsQ.data?.map((s) => (
                <div
                  key={s.id}
                  className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-surface-2/70 px-2 py-1.5 text-xs font-bold"
                >
                  <Pill tone="muted">Q{s.quarter}</Pill>
                  <Pill tone="muted">{formatClock(s.clock_seconds)}</Pill>
                  <span className="rounded-full bg-flame/20 px-2 py-0.5">
                    OUT {jersey(s.player_out)}
                  </span>
                  <span className="rounded-full bg-grape/25 px-2 py-0.5">
                    IN {jersey(s.player_in)}
                  </span>
                </div>
              ))}
              {!subsQ.data?.length ? <Pill tone="muted">No substitutions yet</Pill> : null}
            </div>
          </Panel>

          <Panel className="flex min-w-0 max-w-full flex-col gap-2 overflow-hidden">
            <Label>Event timeline ({filtered.length})</Label>
            <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto">
              {[...filtered].reverse().map((e) => (
                <div
                  key={e.id}
                  className="grid min-w-0 max-w-full grid-cols-[auto_auto_auto_minmax(0,1fr)_auto] items-center gap-1.5 rounded-2xl border border-border bg-surface-2/70 px-2 py-1.5 text-xs font-bold"
                >
                  <Pill tone="muted">Q{e.quarter}</Pill>
                  <Pill tone="muted">{formatClock(e.clock_seconds)}</Pill>
                  <span className="rounded-full bg-grape/25 px-2 py-0.5">{jersey(e.player_id)}</span>
                  <span className="min-w-0 truncate rounded-full bg-surface/70 px-2 py-0.5">
                    {e.event_type}
                    {e.result ? ` · ${e.result}` : ""}
                    {e.zone ? ` · ${e.zone}` : ""}
                  </span>
                  {coach && !isFinal ? (
                    <BubbleButton size="sm" tone="ghost" onClick={() => void deleteEvent(e)}>
                      ✕
                    </BubbleButton>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
