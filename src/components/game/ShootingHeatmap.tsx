import { useId, useMemo, useState } from "react";
import { BubbleButton, Label, Panel, Pill, StatTile } from "@/components/Bubbles";
import { computeCoverage } from "@/lib/gameConfig";
import { eligibleGames, gameType } from "@/lib/gameLifecycle";
import { PORTRAIT_COURT, portraitToSvg, SHOOTING_ZONE_GEOMETRY, type CourtPoint } from "@/lib/shootingGeometry";
import { formatShootingValue, shootingHeatBand, TS_CONVENTIONS, type ShootingMetricKey, type TrueShootingConvention } from "@/lib/shootingMetrics";
import { isFieldGoal, isOppEvent } from "@/lib/stats";
import { buildShootingAnalytics, rankShootingZones, storedToPortrait, validStoredCoordinate, type ShootingAnalytics, type ShootingZoneId } from "@/lib/shootingZones";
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
      <StatTile label="TS%" value={formatShootingValue(m.tsPct, 1, "%")} tone="grape" />
      <StatTile label="PPS" value={formatShootingValue(m.pps, 2)} hint="FG points / FGA" tone="flame" />
    </div>
  );
}

export function ShootingHeatmap({
  games,
  events,
  players = [],
  defaultGameId,
  title = "Shooting zones",
}: {
  games: Game[];
  events: GameEvent[];
  players?: Player[];
  defaultGameId?: string;
  title?: string;
}) {
  const singleGame = defaultGameId !== undefined;
  const [range, setRange] = useState<"season" | "last5" | "game">(singleGame ? "game" : "season");
  const [gameId, setGameId] = useState(defaultGameId ?? games[0]?.id ?? "");
  const [playerId, setPlayerId] = useState("ALL");
  const [includeScrimmages, setIncludeScrimmages] = useState(false);
  const [metric, setMetric] = useState<ShootingMetricKey>("pps");
  const [convention, setConvention] = useState<Exclude<TrueShootingConvention, "custom">>("high_school");
  const [selectedZone, setSelectedZone] = useState<ShootingZoneId>("rim_front");
  const [volume, setVolume] = useState(false);
  const [shotsVisible, setShotsVisible] = useState(false);
  const [minimumAttempts, setMinimumAttempts] = useState(10);
  const outlineId = `zone-outline-${useId().replace(/:/g, "")}`;

  const finalGames = useMemo(() => games.filter((game) => game.status === "final" && !game.trashed_at), [games]);
  const selectedGames = useMemo(() => {
    if (singleGame || range === "game") return finalGames.filter((game) => game.id === (defaultGameId ?? gameId));
    const eligible = eligibleGames(finalGames, { includeScrimmages })
      .sort((a, b) => a.game_date.localeCompare(b.game_date) || a.id.localeCompare(b.id));
    return range === "last5" ? eligible.slice(-5) : eligible;
  }, [finalGames, singleGame, defaultGameId, range, gameId, includeScrimmages]);
  const selectedIds = useMemo(() => new Set(selectedGames.map((game) => game.id)), [selectedGames]);
  const scopedEvents = useMemo(() => events.filter((event) => selectedIds.has(event.game_id) && !isOppEvent(event) && (singleGame || playerId === "ALL" || event.player_id === playerId)), [events, selectedIds, singleGame, playerId]);
  const analytics = useMemo(() => buildShootingAnalytics(scopedEvents, TS_CONVENTIONS[convention]), [scopedEvents, convention]);
  const rankings = useMemo(() => rankShootingZones(analytics, metric, minimumAttempts), [analytics, metric, minimumAttempts]);
  const selected = analytics.zones.find((zone) => zone.zone === selectedZone) ?? analytics.zones[0]!;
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
        {!singleGame && includeScrimmages && range !== "game" ? <Pill tone="flame">Finalized scrimmages included</Pill> : null}
      </div>

      {!singleGame ? <div className="flex flex-wrap gap-1.5">
        {([["season", "Season"], ["last5", "Last 5"], ["game", "Single game"]] as const).map(([key, label]) => <BubbleButton key={key} size="sm" tone={range === key ? "grape" : "neutral"} onClick={() => setRange(key)}>{label}</BubbleButton>)}
        {range === "game" ? <select aria-label="Heatmap game" className="min-h-11 rounded-full border border-input bg-surface-2 px-3 text-sm font-bold" value={gameId} onChange={(event) => setGameId(event.target.value)}>{finalGames.map((game) => <option key={game.id} value={game.id}>{game.game_date} · {game.opponent} · {gameType(game)}</option>)}</select> : null}
        {players.length ? <select aria-label="Heatmap player" className="min-h-11 rounded-full border border-input bg-surface-2 px-3 text-sm font-bold" value={playerId} onChange={(event) => setPlayerId(event.target.value)}><option value="ALL">Whole team</option>{players.map((player) => <option key={player.id} value={player.id}>#{player.jersey} · {player.name}</option>)}</select> : null}
        {range !== "game" ? <BubbleButton size="sm" tone={includeScrimmages ? "flame" : "neutral"} onClick={() => setIncludeScrimmages((value) => !value)}>{includeScrimmages ? "Scrimmages on" : "Scrimmages off"}</BubbleButton> : null}
      </div> : null}

      <div className="flex flex-wrap items-center gap-1.5">
        {([["pps", "PPS"], ["efgPct", "eFG%"], ["fgPct", "FG%"]] as const).map(([key, label]) => <BubbleButton key={key} size="sm" tone={metric === key ? "flame" : "neutral"} onClick={() => setMetric(key)}>{label}</BubbleButton>)}
        <BubbleButton size="sm" tone={volume ? "grape" : "neutral"} aria-pressed={volume} onClick={() => setVolume((value) => !value)}>Shot volume {volume ? "on" : "off"}</BubbleButton>
        <BubbleButton size="sm" tone={shotsVisible ? "grape" : "neutral"} aria-pressed={shotsVisible} onClick={() => setShotsVisible((value) => !value)}>Actual shots {shotsVisible ? "on" : "off"}</BubbleButton>
        <select aria-label="Selected shooting zone" className="min-h-11 max-w-full rounded-full border border-input bg-surface-2 px-3 text-xs font-bold" value={selectedZone} onChange={(event) => setSelectedZone(event.target.value as ShootingZoneId)}>
          {SHOOTING_ZONE_GEOMETRY.map((geometry) => <option key={geometry.zone} value={geometry.zone}>{geometry.label}</option>)}
        </select>
        <select aria-label="True shooting coefficient" className="min-h-11 max-w-full rounded-full border border-input bg-surface-2 px-3 text-xs font-bold" value={convention} onChange={(event) => setConvention(event.target.value as typeof convention)}>{Object.values(TS_CONVENTIONS).map((config) => <option key={config.convention} value={config.convention}>{config.label}</option>)}</select>
      </div>

      <ShootingMetricTiles analytics={analytics} />
      <div className="flex flex-wrap gap-2">
        <Pill tone="muted">Located {analytics.locatedAttempts}/{analytics.metrics.fgAttempts} FGA</Pill>
        <Pill tone="muted">Unlocated {analytics.unlocatedAttempts + analytics.invalidAttempts}</Pill>
        {analytics.locationCoverage !== null ? <Pill tone={analytics.locationCoverage < 100 ? "flame" : "muted"}>Location coverage {analytics.locationCoverage.toFixed(0)}%</Pill> : null}
        {analytics.locationValueDiscrepancies ? <Pill tone="flame">{analytics.locationValueDiscrepancies} location/value discrepancies · recorded values used</Pill> : null}
        {partialLocationGames ? <Pill tone="flame">Location tracking incomplete in {partialLocationGames} games</Pill> : null}
      </div>

      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
        <div className="min-w-0 rounded-2xl border border-border bg-court p-1">
          <svg viewBox="0 0 500 470" className="mx-auto h-auto w-full max-w-[620px]" role="group" aria-label={`${title} half-court heatmap`}>
            <defs>
              <filter id={outlineId} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
                <feMorphology in="SourceAlpha" operator="dilate" radius="1.8" result="expanded" />
                <feFlood floodColor="var(--foreground)" result="outline-color" />
                <feComposite in="outline-color" in2="expanded" operator="in" result="colored" />
                <feComposite in="colored" in2="SourceAlpha" operator="out" result="outer-outline" />
                <feMerge><feMergeNode in="outer-outline" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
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
                stroke="none"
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
            {SHOOTING_ZONE_GEOMETRY.filter((geometry) => geometry.zone === selectedZone).map((geometry) => {
              const zone = analytics.zones.find((row) => row.zone === geometry.zone)!;
              const band = shootingHeatBand(metric, zone.metrics[metric], zone.metrics.fgAttempts);
              return <path key={geometry.zone} d={geometry.path} fill={band === 0 ? "var(--heat-empty)" : `var(--heat-${band})`} filter={`url(#${outlineId})`} pointerEvents="none" />;
            })}
            {shotsVisible ? <g pointerEvents="none" data-testid="actual-shot-overlay">{shotMarkers.map(({ event, point: p }) => event.event_type === "MADE"
              ? <circle key={event.id} cx={p.x} cy={p.y} r={3.2} fill="var(--green)" stroke="var(--background)" strokeWidth={1} data-shot-id={event.id} data-shot-result="made" />
              : <path key={event.id} d={`M${p.x - 3.2},${p.y - 3.2}L${p.x + 3.2},${p.y + 3.2}M${p.x - 3.2},${p.y + 3.2}L${p.x + 3.2},${p.y - 3.2}`} stroke="var(--heat-1)" strokeWidth={2.4} strokeLinecap="round" data-shot-id={event.id} data-shot-result="missed" />)}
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
            {SHOOTING_ZONE_GEOMETRY.map((geometry) => {
              const zone = analytics.zones.find((row) => row.zone === geometry.zone)!;
              const anchor = portraitToSvg(geometry.anchor);
              return <g key={geometry.zone} pointerEvents="none" data-label-zone={geometry.zone}>
                <text x={anchor.x} y={anchor.y} textAnchor="middle" fill="var(--foreground)" stroke="var(--background)" strokeWidth={3.5} paintOrder="stroke" fontSize={13} fontWeight={900}>{formatMetric(zone.metrics[metric])}{zone.lowSample ? "*" : ""}</text>
                <text x={anchor.x} y={anchor.y + 14} textAnchor="middle" fill="var(--foreground)" stroke="var(--background)" strokeWidth={3} paintOrder="stroke" fontSize={10.5} fontWeight={800} data-volume-zone={volume ? geometry.zone : undefined}>{zone.metrics.fgMade}/{zone.metrics.fgAttempts}{volume ? ` · ${Math.round((zone.metrics.fgAttempts / Math.max(1, analytics.metrics.fgAttempts)) * 100)}%` : ""}</text>
              </g>;
            })}
          </svg>
          <div className="flex flex-wrap items-center justify-center gap-1 rounded-xl border border-border bg-surface-2 p-2 text-[10px] font-bold">
            {[1, 2, 3, 4, 5].map((band) => <span key={band} className="rounded-full px-2 py-1" style={{ backgroundColor: `var(--heat-${band})` }}>{metric === "pps" ? ["<.60", ".60–.89", ".90–1.09", "1.10–1.29", "1.30+"][band - 1] : ["<30%", "30–44%", "45–54%", "55–64%", "65%+"][band - 1]}</span>)}
            <span className="rounded-full bg-heat-empty px-2 py-1">Gray · no attempts</span><span>* · under 5 attempts</span>
            {shotsVisible ? <><span className="rounded-full border border-border px-2 py-1"><span className="text-green">●</span> made</span><span className="rounded-full border border-border px-2 py-1"><span className="text-heat-1">×</span> missed</span></> : null}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <div className="rounded-2xl border border-grape/50 bg-surface-2/60 p-3" data-testid="selected-zone-details">
            <div className="mb-2 flex flex-wrap items-center gap-2"><Pill tone="grape">{selected.label}</Pill>{selected.lowSample ? <Pill tone="flame">Low sample</Pill> : null}</div>
            <div className="grid grid-cols-2 gap-2">
              <StatTile label="PPS" value={formatShootingValue(selected.metrics.pps, 2)} />
              <StatTile label="FG%" value={formatShootingValue(selected.metrics.fgPct, 1, "%")} />
              <StatTile label="eFG%" value={formatShootingValue(selected.metrics.efgPct, 1, "%")} />
              <StatTile label="FG points" value={selected.metrics.fieldGoalPoints} />
              <StatTile label="Made / attempts" value={`${selected.metrics.fgMade}/${selected.metrics.fgAttempts}`} />
              <StatTile label="Attempt share" value={`${selected.attemptShare.toFixed(1)}%`} />
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-surface-2/60 p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2"><Label>Efficiency ranking</Label><label className="flex items-center gap-2 rounded-full border border-border px-2 py-1 text-xs font-bold">Min attempts<input aria-label="Minimum zone attempts" type="number" min={0} value={minimumAttempts} onChange={(event) => setMinimumAttempts(Math.max(0, Number(event.target.value)))} className="w-14 rounded-md border border-input bg-surface px-1 py-1 text-center" /></label></div>
            <div className="flex flex-col gap-1.5">
              {rankings.slice(0, 8).map((zone, index) => <BubbleButton key={zone.zone} size="sm" tone={selectedZone === zone.zone ? "grape" : "neutral"} className="justify-between" onClick={() => setSelectedZone(zone.zone)}><span>#{index + 1} {zone.label}</span><span>{formatMetric(zone.metrics[metric])} · {zone.metrics.fgMade}/{zone.metrics.fgAttempts} · {zone.attemptShare.toFixed(0)}% vol</span></BubbleButton>)}
              {!rankings.length ? <Pill tone="muted">No zones meet {minimumAttempts} attempts</Pill> : null}
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}
