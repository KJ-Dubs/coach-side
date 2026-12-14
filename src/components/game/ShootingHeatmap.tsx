import { useMemo, useState } from "react";
import { BubbleButton, Label, Panel, Pill, StatTile } from "@/components/Bubbles";
import { computeCoverage } from "@/lib/gameConfig";
import { eligibleGames, gameType } from "@/lib/gameLifecycle";
import { formatShootingValue, shootingHeatBand, TS_CONVENTIONS, type ShootingMetricKey, type TrueShootingConvention } from "@/lib/shootingMetrics";
import { isOppEvent } from "@/lib/stats";
import { buildShootingAnalytics, rankShootingZones, SHOOTING_ZONE_IDS, type ShootingAnalytics, type ShootingZoneId } from "@/lib/shootingZones";
import type { Game, GameEvent, Player } from "@/lib/types";

const CX = 250, CY = 52.5;
const polar = (radius: number, angle: number) => ({ x: CX + radius * Math.sin(angle * Math.PI / 180), y: CY + radius * Math.cos(angle * Math.PI / 180) });
const xy = (p: { x: number; y: number }) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
function sector(inner: number, outer: number, start: number, end: number) {
  const a = polar(outer * 10, start), b = polar(outer * 10, end);
  const large = end - start > 180 ? 1 : 0;
  if (inner === 0) return `M ${CX} ${CY} L ${xy(a)} A ${outer * 10} ${outer * 10} 0 ${large} 1 ${xy(b)} Z`;
  const c = polar(inner * 10, end), d = polar(inner * 10, start);
  return `M ${xy(a)} A ${outer * 10} ${outer * 10} 0 ${large} 1 ${xy(b)} L ${xy(c)} A ${inner * 10} ${inner * 10} 0 ${large} 0 ${xy(d)} Z`;
}
const rect = (x: number, y: number, w: number, h: number) => `M ${x} ${y} H ${x+w} V ${y+h} H ${x} Z`;
const COURT_PATH = rect(0, 0, 500, 470);
const DEEP_PATH = `${COURT_PATH} M 250 -197.5 A 250 250 0 1 1 250 302.5 A 250 250 0 1 1 250 -197.5 Z`;

type Geometry = { zone: ShootingZoneId; path: string; clip?: "paint" };
const GEOMETRY: Geometry[] = [
  { zone: "deep3", path: DEEP_PATH },
  { zone: "front3", path: sector(19.75, 25, -30, 30) },
  { zone: "wing3_left", path: sector(19.75, 25, -180, -30) },
  { zone: "wing3_right", path: sector(19.75, 25, 30, 180) },
  { zone: "corner3_left", path: rect(0, 0, 140, 140) },
  { zone: "corner3_right", path: rect(360, 0, 140, 140) },
  { zone: "midrange_left", path: sector(0, 19.75, -180, -30) },
  { zone: "midrange_front", path: sector(0, 19.75, -30, 30) },
  { zone: "midrange_right", path: sector(0, 19.75, 30, 180) },
  { zone: "baseline_left", path: rect(0, 0, 170, 190) },
  { zone: "baseline_right", path: rect(330, 0, 170, 190) },
  { zone: "paint_left", path: sector(0, 25, -180, -45), clip: "paint" },
  { zone: "paint_front", path: sector(0, 25, -45, 45), clip: "paint" },
  { zone: "paint_right", path: sector(0, 25, 45, 180), clip: "paint" },
  { zone: "rim_left", path: sector(0, 4.5, -180, -45) },
  { zone: "rim_front", path: sector(0, 4.5, -45, 45) },
  { zone: "rim_right", path: sector(0, 4.5, 45, 180) },
];
if (GEOMETRY.length !== SHOOTING_ZONE_IDS.length) throw new Error("Every shooting zone needs SVG geometry");

const ANCHORS: Record<ShootingZoneId, { x: number; y: number }> = {
  rim_left: { x: 215, y: 55 }, rim_front: { x: 250, y: 82 }, rim_right: { x: 285, y: 55 },
  paint_left: { x: 192, y: 128 }, paint_front: { x: 250, y: 145 }, paint_right: { x: 308, y: 128 },
  midrange_left: { x: 120, y: 190 }, midrange_front: { x: 250, y: 225 }, midrange_right: { x: 380, y: 190 },
  baseline_left: { x: 82, y: 105 }, baseline_right: { x: 418, y: 105 },
  corner3_left: { x: 42, y: 38 }, corner3_right: { x: 458, y: 38 },
  wing3_left: { x: 48, y: 185 }, wing3_right: { x: 452, y: 185 }, front3: { x: 250, y: 275 }, deep3: { x: 250, y: 380 },
};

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
  const [range, setRange] = useState<"season" | "last5" | "game">(defaultGameId ? "game" : "season");
  const [gameId, setGameId] = useState(defaultGameId ?? games[0]?.id ?? "");
  const [playerId, setPlayerId] = useState("ALL");
  const [includeScrimmages, setIncludeScrimmages] = useState(false);
  const [metric, setMetric] = useState<ShootingMetricKey>("pps");
  const [convention, setConvention] = useState<Exclude<TrueShootingConvention, "custom">>("high_school");
  const [selectedZone, setSelectedZone] = useState<ShootingZoneId>("rim_front");
  const [volume, setVolume] = useState(false);
  const [minimumAttempts, setMinimumAttempts] = useState(10);

  const finalGames = useMemo(() => games.filter((game) => game.status === "final" && !game.trashed_at), [games]);
  const selectedGames = useMemo(() => {
    if (range === "game") return finalGames.filter((game) => game.id === gameId);
    const eligible = eligibleGames(finalGames, { includeScrimmages })
      .sort((a, b) => a.game_date.localeCompare(b.game_date) || a.id.localeCompare(b.id));
    return range === "last5" ? eligible.slice(-5) : eligible;
  }, [finalGames, range, gameId, includeScrimmages]);
  const selectedIds = useMemo(() => new Set(selectedGames.map((game) => game.id)), [selectedGames]);
  const scopedEvents = useMemo(() => events.filter((event) => selectedIds.has(event.game_id) && !isOppEvent(event) && (playerId === "ALL" || event.player_id === playerId)), [events, selectedIds, playerId]);
  const analytics = useMemo(() => buildShootingAnalytics(scopedEvents, TS_CONVENTIONS[convention]), [scopedEvents, convention]);
  const rankings = useMemo(() => rankShootingZones(analytics, metric, minimumAttempts), [analytics, metric, minimumAttempts]);
  const selected = analytics.zones.find((zone) => zone.zone === selectedZone) ?? analytics.zones[0]!;
  const partialLocationGames = selectedGames.filter((game) => computeCoverage(game, events.filter((event) => event.game_id === game.id)).shotLocations.status !== "full").length;
  const maxAttempts = Math.max(1, ...analytics.zones.map((zone) => zone.metrics.fgAttempts));
  const formatMetric = (value: number | null) => metric === "pps" ? formatShootingValue(value, 2) : formatShootingValue(value, 0, "%");

  return (
    <Panel className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Label>{title}</Label>
        <Pill tone="muted">{selectedGames.length} games</Pill>
        {range === "game" && selectedGames[0] && gameType(selectedGames[0]) !== "official" ? <Pill tone="flame">{gameType(selectedGames[0])} · individual review</Pill> : null}
        {includeScrimmages && range !== "game" ? <Pill tone="flame">Finalized scrimmages included</Pill> : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {([["season","Season"],["last5","Last 5"],["game","Single game"]] as const).map(([key,label]) => <BubbleButton key={key} size="sm" tone={range === key ? "grape" : "neutral"} onClick={() => setRange(key)}>{label}</BubbleButton>)}
        {range === "game" ? <select aria-label="Heatmap game" className="min-h-11 rounded-full border border-input bg-surface-2 px-3 text-sm font-bold" value={gameId} onChange={(event) => setGameId(event.target.value)}>{finalGames.map((game) => <option key={game.id} value={game.id}>{game.game_date} · {game.opponent} · {gameType(game)}</option>)}</select> : null}
        {players.length ? <select aria-label="Heatmap player" className="min-h-11 rounded-full border border-input bg-surface-2 px-3 text-sm font-bold" value={playerId} onChange={(event) => setPlayerId(event.target.value)}><option value="ALL">Whole team</option>{players.map((player) => <option key={player.id} value={player.id}>#{player.jersey} · {player.name}</option>)}</select> : null}
        {range !== "game" ? <BubbleButton size="sm" tone={includeScrimmages ? "flame" : "neutral"} onClick={() => setIncludeScrimmages((value) => !value)}>{includeScrimmages ? "Scrimmages on" : "Scrimmages off"}</BubbleButton> : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {([["pps","PPS"],["efgPct","eFG%"],["fgPct","FG%"]] as const).map(([key,label]) => <BubbleButton key={key} size="sm" tone={metric === key ? "flame" : "neutral"} onClick={() => setMetric(key)}>{label}</BubbleButton>)}
        <BubbleButton size="sm" tone={volume ? "grape" : "neutral"} onClick={() => setVolume((value) => !value)}>Shot volume {volume ? "on" : "off"}</BubbleButton>
        <select aria-label="True shooting coefficient" className="min-h-11 rounded-full border border-input bg-surface-2 px-3 text-xs font-bold" value={convention} onChange={(event) => setConvention(event.target.value as typeof convention)}>{Object.values(TS_CONVENTIONS).map((config) => <option key={config.convention} value={config.convention}>{config.label}</option>)}</select>
      </div>

      <ShootingMetricTiles analytics={analytics} />
      <div className="flex flex-wrap gap-2">
        <Pill tone="muted">Located {analytics.locatedAttempts}/{analytics.metrics.fgAttempts} FGA</Pill>
        <Pill tone="muted">Unlocated {analytics.unlocatedAttempts + analytics.invalidAttempts}</Pill>
        {analytics.locationCoverage !== null ? <Pill tone={analytics.locationCoverage < 100 ? "flame" : "muted"}>Location coverage {analytics.locationCoverage.toFixed(0)}%</Pill> : null}
        {partialLocationGames ? <Pill tone="flame">Location tracking incomplete in {partialLocationGames} games</Pill> : null}
      </div>

      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
        <div className="min-w-0 rounded-2xl border border-border bg-court p-1">
          <svg viewBox="0 0 500 470" className="mx-auto h-auto w-full max-w-[620px]" role="img" aria-label={`${title} half-court heatmap`}>
            <defs><clipPath id="court-clip"><path d={COURT_PATH} /></clipPath><clipPath id="paint-clip"><path d={rect(170,0,160,190)} /></clipPath></defs>
            <g clipPath="url(#court-clip)">
              {GEOMETRY.map((geometry) => {
                const zone = analytics.zones.find((row) => row.zone === geometry.zone)!;
                const attempts = zone.metrics.fgAttempts;
                const band = shootingHeatBand(metric, zone.metrics[metric], attempts);
                const anchor = ANCHORS[geometry.zone];
                const label = `${zone.label}: ${formatMetric(zone.metrics[metric])}, ${zone.metrics.fgMade} of ${attempts}${zone.lowSample ? ", low sample" : ""}`;
                return (
                  <g key={geometry.zone} clipPath={geometry.clip === "paint" ? "url(#paint-clip)" : undefined}>
                    <path
                      d={geometry.path}
                      fill={`var(--heat-${band})`}
                      fillRule="evenodd"
                      opacity={selectedZone === geometry.zone ? 0.95 : 0.76}
                      stroke={selectedZone === geometry.zone ? "var(--foreground)" : "var(--court-line)"}
                      strokeWidth={selectedZone === geometry.zone ? 3 : 1}
                      role="button"
                      tabIndex={0}
                      aria-label={label}
                      onClick={() => setSelectedZone(geometry.zone)}
                      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedZone(geometry.zone); } }}
                    />
                    <text x={anchor.x} y={anchor.y} textAnchor="middle" fill="var(--foreground)" stroke="var(--background)" strokeWidth={3} paintOrder="stroke" fontSize={12} fontWeight={900} pointerEvents="none">{formatMetric(zone.metrics[metric])}{zone.lowSample ? "*" : ""}</text>
                    <text x={anchor.x} y={anchor.y + 14} textAnchor="middle" fill="var(--foreground)" stroke="var(--background)" strokeWidth={3} paintOrder="stroke" fontSize={10} fontWeight={800} pointerEvents="none">{zone.metrics.fgMade}/{attempts}</text>
                    {volume && attempts ? <><circle cx={anchor.x} cy={anchor.y - 20} r={5 + 10 * attempts / maxAttempts} fill="var(--foreground)" opacity={0.35} pointerEvents="none" /><text x={anchor.x} y={anchor.y - 17} textAnchor="middle" fill="var(--background)" fontSize={9} fontWeight={900} pointerEvents="none">{attempts}</text></> : null}
                  </g>
                );
              })}
              <rect x={0} y={0} width={500} height={470} fill="none" stroke="var(--court-line)" strokeWidth={4} pointerEvents="none" />
              <rect x={170} y={0} width={160} height={190} fill="none" stroke="var(--court-line)" strokeWidth={2} pointerEvents="none" />
              <circle cx={250} cy={52.5} r={197.5} fill="none" stroke="var(--court-line)" strokeWidth={2} pointerEvents="none" />
              <circle cx={250} cy={52.5} r={45} fill="none" stroke="var(--court-line)" strokeWidth={2} pointerEvents="none" />
              <circle cx={250} cy={52.5} r={9} fill="none" stroke="var(--basketball)" strokeWidth={3} pointerEvents="none" />
            </g>
          </svg>
          <div className="flex flex-wrap items-center justify-center gap-1 rounded-xl border border-border bg-surface-2/80 p-2 text-[10px] font-bold">
            {[1,2,3,4,5].map((band) => <span key={band} className="rounded-full px-2 py-1" style={{ backgroundColor: `var(--heat-${band})` }}>{metric === "pps" ? ["<.60",".60–.89",".90–1.09","1.10–1.29","1.30+"][band-1] : ["<30%","30–44%","45–54%","55–64%","65%+"][band-1]}</span>)}
            <span className="rounded-full bg-heat-empty px-2 py-1">Gray · no attempts</span><span>* · under 5 attempts</span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <div className="rounded-2xl border border-grape/50 bg-surface-2/60 p-3">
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
