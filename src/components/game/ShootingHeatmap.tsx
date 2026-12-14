import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { BubbleButton, Label, Panel, Pill, StatTile } from "@/components/Bubbles";
import { computeCoverage } from "@/lib/gameConfig";
import { eligibleGames, gameType } from "@/lib/gameLifecycle";
import { PORTRAIT_COURT, portraitToSvg, SHOOTING_ZONE_GEOMETRY, type CourtPoint } from "@/lib/shootingGeometry";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatShootingValue, shootingHeatBand, TS_CONVENTIONS, type ShootingMetricKey } from "@/lib/shootingMetrics";
import { isFieldGoal } from "@/lib/stats";
import { buildShootingAnalytics, formatLocationCoverage, rankAllShootingZones, shootingEventsForScope, storedToPortrait, validStoredCoordinate, type ShootingAnalytics, type ShootingZoneId } from "@/lib/shootingZones";
import type { Game, GameEvent, Player } from "@/lib/types";

const C = PORTRAIT_COURT;
const coords = (p: CourtPoint) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
const linePath = (points: CourtPoint[]) => points.map((p, index) => `${index ? "L" : "M"}${coords(portraitToSvg(p))}`).join(" ");
const arc = (radius: number, start: number, end: number, steps = 90) => linePath(Array.from({ length: steps + 1 }, (_, index) => {
  const angle = (start + ((end - start) * index) / steps) * Math.PI / 180;
  return { x: C.basketX + radius * Math.cos(angle), y: C.basketY + radius * Math.sin(angle) };
}));
const THREE_LINE = linePath([
  { x: 5.25, y: 0 }, { x: 5.25, y: 5.25 },
  ...Array.from({ length: 90 }, (_, index) => {
    const angle = (180 - ((180 * (index + 1)) / 90)) * Math.PI / 180;
    return { x: C.basketX + C.threeRadius * Math.cos(angle), y: C.basketY + C.threeRadius * Math.sin(angle) };
  }),
  { x: 44.75, y: 0 },
]);
const RESTRICTED_ARC = arc(4, 180, 0, 40);

export function ShootingMetricTiles({ analytics }: { analytics: ShootingAnalytics }) {
  const m = analytics.metrics;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
      <StatTile label="FG" value={formatShootingValue(m.fgPct, 1, "%")} hint={`${m.fgMade}/${m.fgAttempts}`} />
      <StatTile label="2PT" value={formatShootingValue(m.twoPct, 1, "%")} hint={`${m.twoMade}/${m.twoAttempts}`} />
      <StatTile label="3PT" value={formatShootingValue(m.threePct, 1, "%")} hint={`${m.threeMade}/${m.threeAttempts}`} />
      <StatTile label="FT" value={formatShootingValue(m.ftPct, 1, "%")} hint={`${m.ftMade}/${m.ftAttempts}`} />
      <StatTile label="eFG%" value={formatShootingValue(m.efgPct, 1, "%")} tone="grape" />
      <StatTile label="TS%" value={formatShootingValue(m.tsPct, 1, "%")} hint="FTA × 0.475 (approx.)" tone="grape" />
      <StatTile label="PPS" value={formatShootingValue(m.pps, 2)} hint="FG points / FGA" tone="flame" />
    </div>
  );
}

export function ShootingHeatmap({
  games,
  events,
  players = [],
  selectedPlayerIds,
  defaultGameId,
  title = "Shooting zones",
  scopeControls,
}: {
  games: Game[];
  events: GameEvent[];
  players?: Player[];
  /** Controlled scope: null = whole team, IDs = only those players, [] = none. */
  selectedPlayerIds?: readonly string[] | null;
  defaultGameId?: string;
  title?: string;
  scopeControls?: ReactNode;
}) {
  const singleGame = defaultGameId !== undefined;
  const [range, setRange] = useState<"season" | "last5" | "game">(singleGame ? "game" : "season");
  const [gameId, setGameId] = useState(defaultGameId ?? games[0]?.id ?? "");
  const [playerId, setPlayerId] = useState("ALL");
  const [includeScrimmages, setIncludeScrimmages] = useState(false);
  const [metric, setMetric] = useState<ShootingMetricKey>("pps");
  const [selectedZone, setSelectedZone] = useState<ShootingZoneId | null>(null);
  const [volume, setVolume] = useState(false);
  const [shotsVisible, setShotsVisible] = useState(false);
  const chartId = useId();

  const finalGames = useMemo(() => games.filter((game) => game.status === "final" && !game.trashed_at), [games]);
  const selectableGames = useMemo(
    () => singleGame ? finalGames : eligibleGames(finalGames, { includeScrimmages }),
    [finalGames, singleGame, includeScrimmages],
  );
  const selectedGames = useMemo(() => {
    if (singleGame || range === "game") return selectableGames.filter((game) => game.id === (defaultGameId ?? gameId));
    const eligible = [...selectableGames]
      .sort((a, b) => a.game_date.localeCompare(b.game_date) || a.id.localeCompare(b.id));
    return range === "last5" ? eligible.slice(-5) : eligible;
  }, [selectableGames, singleGame, defaultGameId, range, gameId]);
  const selectedIds = useMemo(() => new Set(selectedGames.map((game) => game.id)), [selectedGames]);
  const scopedEvents = useMemo(() => shootingEventsForScope(
    events,
    selectedIds,
    singleGame ? null : selectedPlayerIds === undefined ? (playerId === "ALL" ? null : [playerId]) : selectedPlayerIds,
  ), [events, selectedIds, singleGame, playerId, selectedPlayerIds]);

  useEffect(() => {
    setGameId((current) => selectableGames.some((game) => game.id === current) ? current : defaultGameId ?? selectableGames[0]?.id ?? "");
  }, [selectableGames, defaultGameId]);
  useEffect(() => {
    if (selectedPlayerIds === undefined && playerId !== "ALL" && !players.some((player) => player.id === playerId)) setPlayerId("ALL");
  }, [players, playerId, selectedPlayerIds]);
  const analytics = useMemo(() => buildShootingAnalytics(scopedEvents, TS_CONVENTIONS.high_school), [scopedEvents]);
  const rankings = useMemo(() => rankAllShootingZones(analytics, metric), [analytics, metric]);
  const unlocatedCount = analytics.unlocatedAttempts + analytics.invalidAttempts;
  const coverageText = formatLocationCoverage(analytics.locatedAttempts, analytics.locatedAttempts + unlocatedCount);
  const selected = selectedZone ? analytics.zones.find((zone) => zone.zone === selectedZone) ?? null : null;
  const partialLocationGames = selectedGames.filter((game) => computeCoverage(game, events.filter((event) => event.game_id === game.id)).shotLocations.status !== "full").length;
  const formatMetric = (value: number | null) => metric === "pps" ? formatShootingValue(value, 2) : formatShootingValue(value, 0, "%");
  const shotMarkers = scopedEvents.flatMap((event) => {
    if (!isFieldGoal(event) || !validStoredCoordinate(event.x, event.y)) return [];
    return [{ event, point: portraitToSvg(storedToPortrait(event.x, event.y as number)) }];
  });

  return (
    <Panel className="flex min-w-0 flex-col gap-3" data-testid="shooting-heatmap">
      <div className="flex flex-wrap items-center gap-2">
        <Label>{title}</Label>
        <Pill tone="muted">{selectedGames.length} {singleGame ? "current game" : "games"}</Pill>
        {singleGame && selectedGames[0] && gameType(selectedGames[0]) !== "official" ? <Pill tone="flame">{gameType(selectedGames[0])} · individual review</Pill> : null}
        {!singleGame && includeScrimmages ? <Pill tone="flame">Finalized scrimmages included</Pill> : null}
      </div>

      {scopeControls}

      {!singleGame ? <div className="flex flex-wrap gap-1.5">
        {([["season", "Season"], ["last5", "Last 5"], ["game", "Single game"]] as const).map(([key, label]) => <BubbleButton key={key} size="sm" tone={range === key ? "grape" : "neutral"} onClick={() => setRange(key)}>{label}</BubbleButton>)}
        {range === "game" ? <select aria-label="Heatmap game" className="min-h-11 max-w-full rounded-full border border-input bg-surface-2 px-3 text-sm font-bold" value={gameId} onChange={(event) => setGameId(event.target.value)}>{selectableGames.map((game) => <option key={game.id} value={game.id}>{game.game_date} · {game.opponent} · {gameType(game)}</option>)}</select> : null}
        {selectedPlayerIds === undefined && players.length ? <select aria-label="Heatmap player" className="min-h-11 rounded-full border border-input bg-surface-2 px-3 text-sm font-bold" value={playerId} onChange={(event) => setPlayerId(event.target.value)}><option value="ALL">Whole team</option>{players.map((player) => <option key={player.id} value={player.id}>#{player.jersey} · {player.name}</option>)}</select> : null}
        <BubbleButton size="sm" tone={includeScrimmages ? "flame" : "neutral"} onClick={() => setIncludeScrimmages((value) => !value)}>{includeScrimmages ? "Scrimmages on" : "Scrimmages off"}</BubbleButton>
      </div> : null}

      <div className="flex flex-wrap items-center gap-1.5">
        {([["pps", "PPS"], ["efgPct", "eFG%"], ["fgPct", "FG%"]] as const).map(([key, label]) => <BubbleButton key={key} size="sm" tone={metric === key ? "flame" : "neutral"} onClick={() => setMetric(key)}>{label}</BubbleButton>)}
        <BubbleButton size="sm" tone={volume ? "grape" : "neutral"} aria-pressed={volume} onClick={() => setVolume((value) => !value)}>Shot volume {volume ? "on" : "off"}</BubbleButton>
        <BubbleButton size="sm" tone={shotsVisible ? "grape" : "neutral"} aria-pressed={shotsVisible} onClick={() => setShotsVisible((value) => !value)}>Actual shots {shotsVisible ? "on" : "off"}</BubbleButton>
      </div>

      <ShootingMetricTiles analytics={analytics} />
      <div className="flex flex-wrap gap-2">
        <Pill tone="grape" data-testid="basket-count-summary">Both baskets: {analytics.nearAttempts} near + {analytics.farAttempts} far{unlocatedCount ? ` · ${unlocatedCount} unlocated` : ""} = {analytics.metrics.fgAttempts} FGA</Pill>
        <details className="group rounded-full border border-border bg-surface-2/70 px-3 py-1 text-xs font-semibold open:rounded-2xl" data-testid="shot-reconciliation">
          <summary className="cursor-pointer list-none">Shot count breakdown</summary>
          <div className="mt-1 flex flex-wrap gap-1.5 pb-1">
            <Pill tone="muted">Total FGA {analytics.metrics.fgAttempts}</Pill>
            <Pill tone="muted">Near basket {analytics.nearAttempts}</Pill>
            <Pill tone="muted">Far basket {analytics.farAttempts}</Pill>
            <Pill tone="muted">Located {analytics.locatedAttempts}</Pill>
            <Pill tone="muted">Unlocated/invalid {analytics.unlocatedAttempts + analytics.invalidAttempts}</Pill>
          </div>
        </details>
        {coverageText ? <Pill tone={unlocatedCount ? "flame" : "muted"} data-testid="location-coverage">Location coverage {coverageText} · {analytics.locatedAttempts}/{analytics.locatedAttempts + unlocatedCount}</Pill> : null}
        {analytics.locationValueDiscrepancies ? <Pill tone="flame">{analytics.locationValueDiscrepancies} location/value discrepancies · recorded values used</Pill> : null}
        {partialLocationGames ? <Pill tone="flame">Location tracking incomplete in {partialLocationGames} games</Pill> : null}
      </div>

      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
        <div className="min-w-0 rounded-2xl border border-border bg-court p-1">
          <svg id={chartId} viewBox="0 0 500 470" className="mx-auto h-auto w-full max-w-[620px]" role="group" aria-label={`${title} half-court heatmap`}>
            <rect x={0} y={0} width={500} height={470} fill="var(--heat-empty)" />
            {SHOOTING_ZONE_GEOMETRY.map((geometry) => {
              const zone = analytics.zones.find((row) => row.zone === geometry.zone)!;
              const attempts = zone.metrics.fgAttempts;
              const band = shootingHeatBand(metric, zone.metrics[metric], attempts);
              const fill = band === 0 ? "var(--heat-empty)" : `var(--heat-${band})`;
              const label = `${zone.label}: ${formatMetric(zone.metrics[metric])}, ${zone.metrics.fgMade} of ${attempts}${zone.lowSample ? ", low sample" : ""}`;
              return <path
                key={geometry.zone}
                d={geometry.path}
                fill={fill}
                fillRule="evenodd"
                stroke="none"
                className="cursor-pointer outline-hidden focus-visible:opacity-100"
                role="button"
                tabIndex={0}
                aria-label={label}
                aria-pressed={selectedZone === geometry.zone}
                data-zone={geometry.zone}
                data-anchor-x={geometry.anchor.x}
                data-anchor-y={geometry.anchor.y}
                onClick={() => setSelectedZone(geometry.zone)}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedZone(geometry.zone); } }}
              />;
            })}
            <g fill="none" stroke="#1b1c20" strokeWidth={1.4} strokeLinejoin="round" pointerEvents="none" data-testid="zone-boundaries">
              {SHOOTING_ZONE_GEOMETRY.map((geometry) => <path key={geometry.zone} d={geometry.path} />)}
            </g>
            {shotsVisible ? <g pointerEvents="none" data-testid="actual-shot-overlay">{shotMarkers.map(({ event, point: p }) => event.event_type === "MADE"
              ? <circle key={event.id} cx={p.x} cy={p.y} r={3.4} fill="#ffffff" stroke="#111214" strokeWidth={1.6} data-shot-id={event.id} data-shot-result="made" />
              : <g key={event.id} data-shot-id={event.id} data-shot-result="missed" strokeLinecap="round">
                  <path d={`M${p.x - 3},${p.y - 3}L${p.x + 3},${p.y + 3}M${p.x - 3},${p.y + 3}L${p.x + 3},${p.y - 3}`} stroke="#ffffff" strokeWidth={4} />
                  <path d={`M${p.x - 3},${p.y - 3}L${p.x + 3},${p.y + 3}M${p.x - 3},${p.y + 3}L${p.x + 3},${p.y - 3}`} stroke="#111214" strokeWidth={1.8} />
                </g>)}
            </g> : null}
            <g fill="none" stroke="var(--court-line)" strokeWidth={2.2} pointerEvents="none">
              <rect x={1} y={1} width={498} height={468} strokeWidth={3} />
              <rect x={190} y={0} width={120} height={190} />
              <circle cx={250} cy={190} r={60} />
              <path d={THREE_LINE} strokeWidth={3} />
              <path d={RESTRICTED_ARC} />
              <line x1={0} y1={468} x2={500} y2={468} />
            </g>
            <g pointerEvents="none">
              <line x1={220} y1={40} x2={280} y2={40} stroke="var(--basketball)" strokeWidth={6} />
              <line x1={250} y1={40} x2={250} y2={49} stroke="var(--basketball)" strokeWidth={3} />
              <circle cx={250} cy={52.5} r={9} fill="none" stroke="var(--basketball)" strokeWidth={3} />
            </g>
            {SHOOTING_ZONE_GEOMETRY.filter((geometry) => geometry.zone === selectedZone).map((geometry) => <path key={geometry.zone} d={geometry.path} fill="none" stroke="#ffffff" strokeWidth={3.5} strokeLinejoin="round" pointerEvents="none" data-selected-outline={geometry.zone} />)}
            {SHOOTING_ZONE_GEOMETRY.map((geometry) => {
              const zone = analytics.zones.find((row) => row.zone === geometry.zone)!;
              const anchor = portraitToSvg(geometry.anchor);
              return <g key={geometry.zone} pointerEvents="none" data-label-zone={geometry.zone}>
                <text x={anchor.x} y={anchor.y - 1} textAnchor="middle" fill="#ffffff" stroke="#111214" strokeWidth={3.2} paintOrder="stroke" fontSize={shotsVisible ? 12 : 13} fontWeight={900}>{formatMetric(zone.metrics[metric])}{zone.lowSample ? "*" : ""}</text>
                <text x={anchor.x} y={anchor.y + 10.5} textAnchor="middle" fill="#ffffff" stroke="#111214" strokeWidth={2.8} paintOrder="stroke" fontSize={shotsVisible ? 9 : 10} fontWeight={800} data-volume-zone={volume ? geometry.zone : undefined}>{zone.metrics.fgMade}/{zone.metrics.fgAttempts}{volume && !shotsVisible ? ` · ${Math.round(zone.attemptShare)}%` : ""}</text>
              </g>;
            })}
          </svg>
          <div className="flex flex-wrap items-center justify-center gap-1 rounded-xl border border-border bg-surface-2 p-2 text-[10px] font-bold">
            {[1, 2, 3, 4, 5].map((band) => <span key={band} className="rounded-full px-2 py-1" style={{ backgroundColor: `var(--heat-${band})`, color: band === 3 ? "#111214" : "#ffffff" }}>{metric === "pps" ? ["<.60", ".60–.89", ".90–1.09", "1.10–1.29", "1.30+"][band - 1] : ["<30%", "30–44%", "45–54%", "55–64%", "65%+"][band - 1]}</span>)}
            <span className="rounded-full bg-heat-empty px-2 py-1 text-white">Gray · no attempts</span><span>* · under 5 attempts</span>
            {shotsVisible ? <><span className="rounded-full border border-border px-2 py-1"><span aria-hidden>○</span> made</span><span className="rounded-full border border-border px-2 py-1"><span aria-hidden>×</span> missed</span></> : null}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <div className="rounded-2xl border border-border bg-surface-2/60 p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2"><Label>Efficiency ranking · all 17 zones</Label></div>
            <div className="flex flex-col gap-1.5" data-testid="zone-ranking">
              {rankings.ranked.map((zone, index) => <BubbleButton key={zone.zone} size="sm" tone={selectedZone === zone.zone ? "grape" : "neutral"} className="justify-between gap-2" onClick={() => setSelectedZone(zone.zone)}><span className="min-w-0 truncate">#{index + 1} {zone.label}{zone.metrics.fgAttempts < 5 ? <span className="ml-1 rounded-full border border-border px-1.5 text-[10px]">small sample</span> : null}</span><span className="shrink-0">{formatMetric(zone.metrics[metric])} · {zone.metrics.fgMade}/{zone.metrics.fgAttempts} · {zone.attemptShare.toFixed(0)}% vol</span></BubbleButton>)}
              {rankings.unattempted.map((zone) => <BubbleButton key={zone.zone} size="sm" tone={selectedZone === zone.zone ? "grape" : "neutral"} className="justify-between gap-2 opacity-80" onClick={() => setSelectedZone(zone.zone)}><span className="min-w-0 truncate">— {zone.label}</span><span className="shrink-0">N/A · 0/0</span></BubbleButton>)}
            </div>
          </div>
        </div>
      </div>
      <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelectedZone(null); }}>
        <DialogContent className="max-w-sm" data-testid="selected-zone-details">
          {selected ? <>
            <DialogHeader><DialogTitle>{selected.label}</DialogTitle><DialogDescription>{selected.metrics.fgMade}/{selected.metrics.fgAttempts} FG{selected.lowSample ? " · low sample" : ""}</DialogDescription></DialogHeader>
            <div className="grid grid-cols-2 gap-2">
              <StatTile label="PPS" value={formatShootingValue(selected.metrics.pps, 2)} />
              <StatTile label="FG%" value={formatShootingValue(selected.metrics.fgPct, 1, "%")} />
              <StatTile label="eFG%" value={formatShootingValue(selected.metrics.efgPct, 1, "%")} />
              <StatTile label="FG points" value={selected.metrics.fieldGoalPoints} />
              <StatTile label="Made / attempts" value={`${selected.metrics.fgMade}/${selected.metrics.fgAttempts}`} />
              <StatTile label="Attempt share" value={`${selected.attemptShare.toFixed(1)}%`} />
            </div>
          </> : null}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
