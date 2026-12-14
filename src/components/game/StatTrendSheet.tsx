import { useMemo, useState, type ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChartNoAxesCombined } from "lucide-react";
import { BubbleButton, Label, Pill, StatTile } from "@/components/Bubbles";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fetchSeasonBundle } from "@/lib/data";
import { fmtPct, fmtSplit } from "@/lib/stats";
import { buildStatTrend, isAdvancedShootingMetric, isRatioMetric, priorTrendRows, STAT_METRICS, statReading, trendSummary, type StatMetric, type StatReading, type StatScope, type TrendRow } from "@/lib/statTrends";
import type { Game, GameEvent, Substitution } from "@/lib/types";

export function formatStatReading(r: StatReading) {
  if (r.status === "none") return "Not tracked";
  const value = r.advancedMetric
    ? r.value === null ? "—" : r.advancedMetric === "PPS" ? r.value.toFixed(2) : `${r.value.toFixed(1)}%`
    : r.split ? `${fmtSplit(r.split)} · ${fmtPct(r.split)}` : r.count;
  return `${r.advancedMetric && r.split ? `${fmtSplit(r.split)} · ` : ""}${value}${r.status === "partial" ? " · Partial" : ""}`;
}
type Props = {
  teamId: string; metric: StatMetric; scope?: StatScope; scopeLabel?: string;
  currentGame?: Game; currentEvents?: GameEvent[]; currentSubs?: Substitution[];
  onClose: () => void; onResetPeriod?: (() => void) | undefined;
};
export function StatTrendSheet({ teamId, metric, scope = {}, scopeLabel = "Whole team", currentGame, currentEvents = [], currentSubs = [], onClose, onResetPeriod }: Props) {
  const [includeScrimmages, setIncludeScrimmages] = useState(false);
  const bundle = useQuery({ queryKey: ["season-bundle", "final", teamId, includeScrimmages], queryFn: () => fetchSeasonBundle({ finalOnly: true, teamId, includeScrimmages }), staleTime: 0 });
  // Replace selected-game server rows, never append pending/cached copies twice.
  const rows = useMemo(() => {
    const games = bundle.data?.games ?? [];
    const events = bundle.data?.events ?? [];
    const subs = bundle.data?.subs ?? [];
    return buildStatTrend(currentGame ? [...games.filter(g => g.id !== currentGame.id), currentGame] : games,
      currentGame ? [...events.filter(e => e.game_id !== currentGame.id), ...currentEvents] : events,
      currentGame ? [...subs.filter(s => s.game_id !== currentGame.id), ...currentSubs] : subs,
      teamId, metric, { ...(scope.playerId ? { playerId: scope.playerId } : {}), opponent: !!scope.opponent }, { includeScrimmages });
  }, [bundle.data, currentGame, currentEvents, currentSubs, teamId, metric, scope.playerId, scope.opponent, includeScrimmages]);
  const selected = currentGame ?? rows.at(-1)?.game;
  const current = currentGame ? statReading(currentGame, currentEvents, metric, scope) : rows.at(-1)?.played ? rows.at(-1)?.reading : undefined;
  return <StatTrendPresentation rows={rows} metric={metric} scope={scope} scopeLabel={scopeLabel}
    includeScrimmages={includeScrimmages} onIncludeScrimmagesChange={setIncludeScrimmages}
    selected={selected} current={current} selectedLabel={currentGame ? "Selected" : "Latest"}
    loading={bundle.isPending} failed={bundle.isError} retry={() => void bundle.refetch()}
    onClose={onClose} onResetPeriod={onResetPeriod} />;
}

export function StatTrendPresentation({ rows, metric, scope = {}, scopeLabel = "Whole team", selected, current,
  selectedLabel = "Selected", loading = false, failed = false, retry, onClose, onResetPeriod,
  privateLinks = true, unavailable, includeScrimmages = false, onIncludeScrimmagesChange }: {
  rows: TrendRow[]; metric: StatMetric; scope?: StatScope; scopeLabel?: string;
  includeScrimmages?: boolean; onIncludeScrimmagesChange?: ((include: boolean) => void) | undefined;
  selected?: Game | undefined; current?: StatReading | undefined; selectedLabel?: string;
  loading?: boolean; failed?: boolean; retry?: (() => void) | undefined;
  onClose: () => void; onResetPeriod?: (() => void) | undefined; privateLinks?: boolean; unavailable?: string | undefined;
}) {
  const [range, setRange] = useState<"all" | "five">("all");
  const [cumulative, setCumulative] = useState(false);
  const season = trendSummary(rows);
  const recent = trendSummary(rows.slice(-5));
  // Prior baseline never contains the selected game or later games.
  const priorRows = priorTrendRows(rows, selected);
  const baseline = trendSummary(priorRows, selected?.id);
  const visible = range === "five" ? rows.slice(-5) : rows;
  let running = 0;
  let gap = false;
  const chart = visible.map(r => {
    if (cumulative) {
      if (!r.eligible) gap = true;
      running += r.eligible ? r.reading.count : 0;
    }
    return { ...r, value: r.eligible ? cumulative ? gap ? null : running : r.reading.value : null };
  });
  const max = Math.max(1, ...chart.map(r => r.value ?? 0), season.average ?? 0);
  const x = (i: number) => chart.length < 2 ? 160 : 18 + i * 284 / (chart.length - 1);
  const y = (n: number) => 132 - n / max * 110;
  const ratioLike = isRatioMetric(metric) || isAdvancedShootingMetric(metric);
  const percentMetric = isRatioMetric(metric) || metric === "EFG" || metric === "TS";
  const avg = (v: number | null) => v === null ? "—" : `${v.toFixed(metric === "PPS" ? 2 : 1)}${percentMetric ? "%" : ""}`;
  const recorded = rows.filter(r => r.played && r.reading.status !== "none").reduce((n, r) => n + r.reading.count, 0);
  const recordedSplit = rows.filter(r => r.played && r.reading.status !== "none").reduce((s, r) => ({ made: s.made + (r.reading.split?.made ?? 0), att: s.att + (r.reading.split?.att ?? 0) }), { made: 0, att: 0 });
  return <Sheet open onOpenChange={open => { if (!open) onClose(); }}>
    <SheetContent side="bottom" className="mx-auto max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl p-3 pb-6 sm:p-5">
      <SheetHeader className="mb-3 pr-7">
        <SheetTitle className="rounded-xl border border-border bg-surface-2 px-3 py-2">{STAT_METRICS[metric]} · Comparison</SheetTitle>
        <SheetDescription className="rounded-xl border border-border px-3 py-2">{scopeLabel} · Same team / season · Final games only{includeScrimmages ? " · Scrimmages included" : ""}</SheetDescription>
      </SheetHeader>
      <div className="mb-3 flex flex-wrap gap-2">
        <Pill tone="grape">{selected ? `${selectedLabel} game · ${selected.opponent}` : "No final games"}: {current ? formatStatReading(current) : "—"}</Pill>
        {selected?.status !== "final" && selected ? <Pill tone="flame">In progress · excluded from season</Pill> : null}
        {scope.quarter !== undefined ? <><Pill tone="flame">Period {scope.quarter} selected · benchmarks are full games</Pill><BubbleButton size="sm" onClick={onResetPeriod}>All periods</BubbleButton></> : null}
      </div>
      {unavailable ? <Pill tone="muted">{unavailable}</Pill> : loading ? <Pill>Loading season…</Pill> : failed ? <div className="rounded-xl border border-border p-3"><Pill tone="flame">Season unavailable · current report remains available</Pill><BubbleButton size="sm" onClick={() => retry?.()}>Retry</BubbleButton></div> : <>
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile label="Season recorded" value={ratioLike ? fmtSplit(recordedSplit) : recorded} hint="Includes recorded partial games" />
          <StatTile label={ratioLike ? "Season weighted %" : "Per game"} value={avg(season.average)} hint={`${season.games} fully tracked games`} />
          <StatTile label={ratioLike ? "Last 5 weighted %" : "Last 5 avg"} value={avg(recent.average)} hint={`${recent.games} fully tracked of ${Math.min(5, rows.length)}`} />
          <StatTile label="Prior game baseline" value={avg(baseline.average)} hint={`${baseline.games} fully tracked · selected game excluded`} />
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          <Pill tone="muted">{season.excluded} partial / untracked / DNP games excluded from averages</Pill>
          {current?.value != null && current.status === "full" && baseline.average !== null && scope.quarter === undefined ? <Pill tone="grape">Latest vs prior average: {current.value - baseline.average >= 0 ? "+" : ""}{(current.value - baseline.average).toFixed(1)}{percentMetric ? " percentage points" : ""}</Pill> : null}
          <BubbleButton size="sm" tone={range === "all" ? "grape" : "neutral"} onClick={() => setRange("all")}>All season</BubbleButton>
          <BubbleButton size="sm" tone={range === "five" ? "grape" : "neutral"} onClick={() => { setRange("five"); setCumulative(false); }}>Last 5</BubbleButton>
          {onIncludeScrimmagesChange ? <BubbleButton size="sm" tone={includeScrimmages ? "flame" : "neutral"} aria-pressed={includeScrimmages} onClick={() => onIncludeScrimmagesChange(!includeScrimmages)}>Scrimmages {includeScrimmages ? "included" : "excluded"}</BubbleButton> : includeScrimmages ? <Pill tone="flame">Scrimmages included by link consent</Pill> : null}
          {!ratioLike ? <BubbleButton size="sm" tone={cumulative ? "flame" : "neutral"} onClick={() => { setCumulative(c => !c); setRange("all"); }}>Season cumulative</BubbleButton> : null}
        </div>
        <div className="mb-3 rounded-xl border border-border bg-surface-2 p-2">
          <Label>{cumulative ? "Season cumulative · gaps after incomplete coverage" : "Game by game · dashed season average"}</Label>
          <svg viewBox="0 0 320 158" className="h-40 w-full text-grape" role="img" aria-label={`${STAT_METRICS[metric]} game-by-game chart; values and dates in table below`}>
            {!cumulative && season.average !== null ? <line x1="18" x2="302" y1={y(season.average)} y2={y(season.average)} stroke="currentColor" strokeDasharray="4 4" opacity="0.5" /> : null}
            {chart.map((r, i) => { const prev = chart[i - 1]; return <g key={r.game.id}>
              {prev?.value != null && r.value != null ? <line x1={x(i - 1)} y1={y(prev.value)} x2={x(i)} y2={y(r.value)} stroke="currentColor" strokeWidth="2" /> : null}
              {r.value != null ? <circle cx={x(i)} cy={y(r.value)} r="4" fill="currentColor"><title>{r.game.game_date} · {r.game.opponent}: {formatStatReading(r.reading)}</title></circle> : null}
            </g>; })}
          </svg>
          {!chart.some(r => r.value !== null) ? <Pill>No fully tracked values / no attempts</Pill> : null}
          <Pill tone="muted">{visible[0]?.game.game_date ?? "—"} → {visible.at(-1)?.game.game_date ?? "—"}</Pill>
        </div>
        <div className="max-h-60 overflow-auto rounded-xl border border-border bg-surface-2 p-2">
          <table className="w-full text-left text-xs"><caption className="mb-2 rounded-lg border border-border p-2 text-left font-bold">Game-by-game · full games</caption><thead><tr><th className="p-2">Date / Opponent</th><th className="p-2">Recorded</th><th className="p-2">Coverage</th></tr></thead><tbody>
            {visible.map(r => <tr key={r.game.id} className="border-t border-border"><td className="p-2">{privateLinks ? <Link to="/review/$gameId" params={{ gameId: r.game.id }} className="inline-flex rounded-lg border border-border px-2 py-1 text-grape" onClick={onClose}>{r.game.game_date} · {r.game.opponent}</Link> : <span className="inline-flex rounded-lg border border-border px-2 py-1">{r.game.game_date} · {r.game.opponent}</span>}</td><td className="p-2">{r.played ? formatStatReading(r.reading) : "—"}</td><td className="p-2">{!r.played ? "DNP / no participation recorded" : r.reading.status === "full" ? "Full" : r.reading.status === "none" ? "Not tracked" : "Partial"}</td></tr>)}
          </tbody></table>
        </div>
      </>}
    </SheetContent>
  </Sheet>;
}

/** Same compact comparison entry point for existing season tiles. */
export function StatTrendTile({ teamId, metric, scope, scopeLabel, ...tile }: Omit<ComponentProps<typeof StatTile>, "className"> & { teamId: string; metric: StatMetric; scope?: StatScope; scopeLabel?: string }) {
  const [open, setOpen] = useState(false);
  return <><BubbleButton className="min-w-0 flex-col gap-1 rounded-2xl px-2 py-2" onClick={() => setOpen(true)} aria-label={`${tile.label} comparison`}>
    <span className="flex items-center gap-1 text-xs text-muted-foreground">{tile.label}<ChartNoAxesCombined className="h-3 w-3 shrink-0" /></span>
    <span className="text-xl font-black">{tile.value}</span>{tile.hint ? <span className="text-[10px] text-muted-foreground">{tile.hint}</span> : null}
  </BubbleButton>{open ? <StatTrendSheet teamId={teamId} metric={metric} {...(scope ? { scope } : {})} {...(scopeLabel ? { scopeLabel } : {})} onClose={() => setOpen(false)} /> : null}</>;
}