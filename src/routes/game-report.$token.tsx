import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { BubbleButton, Label, Panel, Pill, StatTile } from "@/components/Bubbles";
import { Court, toLocal, type CourtZoom } from "@/components/court/Court";
import { foldToNearBasket } from "@/lib/shootingZones";
import { getPublicGameReport, type PublicGameReport } from "@/lib/gameReport.functions";
import { gameResult, scoreFromEvents } from "@/lib/stats";
import { boxRow } from "@/lib/pdf";
import { statColor } from "@/lib/statColors";
import { ZONE_LABEL, type Zone } from "@/lib/court";
import { STAT_CATEGORY_FOR, computeCoverage } from "@/lib/gameConfig";
import { TrackingCoverageCard } from "@/components/game/TrackingCoverage";
import { PublicStatComparison } from "@/components/game/PublicStatComparison";
import { ShootingHeatmap } from "@/components/game/ShootingHeatmap";
import { formatStatReading } from "@/components/game/StatTrendSheet";
import { scopedEvents, shotLocationNotes, STAT_METRICS, statReading, type StatMetric, type StatScope } from "@/lib/statTrends";
import { ChartNoAxesCombined } from "lucide-react";

export const Route = createFileRoute("/game-report/$token")({
  staticData: { sitemap: false },
  loader: async ({ params }) => {
    const raw = await getPublicGameReport({ data: { token: params.token } }).catch(() => null);
    return { report: raw ? (JSON.parse(raw) as PublicGameReport) : null };
  },
  head: ({ loaderData }) => {
    const r = loaderData?.report;
    const title = r
      ? `${r.team?.name ?? "Team"} vs ${r.game.opponent} — Game Report | CoachSide`
      : "Game Report | CoachSide";
    const desc = "Final score and game stats shared from CoachSide.";
    return {
      meta: [
        { title },
        { name: "description", content: desc },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  staleTime: 0,
  gcTime: 0,
  component: PublicReport,
});

const SHOTS = ["MADE", "MISS", "FT_MADE", "FT_MISS", "REBOUND", "ASSIST", "STEAL", "TURNOVER", "BLOCK", "FOUL"];

function PublicReport() {
  const { report } = Route.useLoaderData();
  const { token } = Route.useParams();
  const router = useRouter();
  const [zoom, setZoom] = useState<CourtZoom>("left");
  const [q, setQ] = useState<number | "ALL">("ALL");
  const [player, setPlayer] = useState("ALL");
  const [opponent, setOpponent] = useState(false);
  const [mapFilter, setMapFilter] = useState("ALL");
  const [metric, setMetric] = useState<StatMetric | null>(null);
  const scope: StatScope = { opponent, ...(q !== "ALL" ? { quarter: q } : {}), ...(!opponent && player !== "ALL" ? { playerId: player } : {}) };

  const events = report?.events ?? [];
  const filtered = scopedEvents(events, scope);
  const plotted = useMemo(
    () =>
      filtered
        .filter((e) => { const t = String(e.event_type).replace(/^OPP_/, ""); return e.x != null && e.y != null && SHOTS.includes(t) && (mapFilter === "ALL" || t === mapFilter); })
        .map((e) => { const t = String(e.event_type).replace(/^OPP_/, ""); const pt = zoom === "left" && (t === "MADE" || t === "MISS") ? foldToNearBasket(e.x as number, e.y as number) : { x: e.x as number, y: e.y as number }; return { e, p: toLocal(zoom, { x: pt.x / 2, y: pt.y }) }; })
        .filter((m) => m.p.x >= 0 && m.p.x <= 1 && m.p.y >= 0 && m.p.y <= 1),
    [filtered, zoom, mapFilter],
  );

  if (!report) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-3 p-4">
        <Panel className="flex flex-col items-center gap-2 text-center">
          <Pill tone="grape">CoachSide</Pill>
          <Label>This game report link is no longer active</Label>
        </Panel>
      </main>
    );
  }

  const { game, team, players } = report;
  const { team: us, opp: them } = scoreFromEvents(events);
  const result = gameResult(game, events);
  const coverage = computeCoverage(game, events);
  const colStatus = (h: string) => {
    const k = STAT_CATEGORY_FOR[h];
    if (!k) return "full";
    const a = coverage[k].status, p = coverage.players.status;
    return a === "none" || p === "none" ? "none" : a === "full" && p === "full" ? "full" : "partial";
  };
  const cell = (h: string, v: number) => (colStatus(h) === "none" && v === 0 ? "—" : v);
  const anyIncomplete = ["PTS", ...Object.keys(STAT_CATEGORY_FOR)].some((h) => colStatus(h) !== "full") || coverage.players.status !== "full";
  const periods = game.periods || 4;
  const maxP = events.reduce((m, e) => Math.max(m, e.quarter), periods);
  const pList = Array.from({ length: maxP }, (_, i) => i + 1);
  const pLabel = (p: number) => (p > periods ? `OT${p - periods}` : `Q${p}`);
  const byPeriod = pList.map((p) => ({ p, ...scoreFromEvents(events.filter((e) => e.quarter === p)) }));
  const box = players.map((p) => ({ p, ...boxRow(p, events.filter(e => q === "ALL" || e.quarter === q)) })).filter((r) => r.fga || r.fta || r.pts || r.reb || r.ast || r.stl || r.to || r.blk || r.pf);
  const zones: Zone[] = ["rim", "paint", "midrange", "corner3", "wing3", "top3", "deep3"];
  const zoneRows = zones.map((z) => {
    const s = filtered.filter((e) => e.zone === z && e.x != null && e.y != null && ["MADE", "MISS", "OPP_MADE", "OPP_MISS"].includes(e.event_type));
    return { z, made: s.filter((e) => e.event_type === "MADE" || e.event_type === "OPP_MADE").length, att: s.length };
  });
  const dateLabel = new Date(`${game.game_date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const notes = shotLocationNotes(events, scope);
  const scopeLabel = opponent ? "Opponent · team-level" : player === "ALL" ? "Whole team" : `Player #${players.find(p => p.id === player)?.jersey ?? "?"}`;

  return (
    <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-3 overflow-x-hidden p-3 sm:p-5">
      <Panel className="flex flex-col items-center gap-2 text-center">
        <Pill tone="grape">CoachSide</Pill>
        <h1 className="text-2xl font-black leading-tight text-foreground sm:text-3xl">
          {team?.name ?? "Team"} {game.home_away === "away" ? "@" : "vs"} {game.opponent}
        </h1>
        <Pill tone="muted">{dateLabel}</Pill>
      </Panel>

      <div className="grid grid-cols-3 gap-2">
        <StatTile label={team?.name ?? "Us"} value={us} tone="grape" />
        <StatTile label={game.opponent} value={them} tone="flame" />
        <StatTile label="Final" value={result === "W" ? "WIN" : result === "L" ? "LOSS" : "TIE"} />
      </div>

      <Panel className="flex min-w-0 flex-col gap-2 overflow-hidden">
        <Label>By period</Label>
        <div className="max-w-full overflow-x-auto rounded-2xl border border-border bg-surface-2/60 p-2">
          <table className="w-full text-xs font-bold">
            <thead>
              <tr className="text-muted-foreground">
                <th className="px-1.5 py-1 text-left">Team</th>
                {byPeriod.map((r) => <th key={r.p} className="px-1.5 text-left">{pLabel(r.p)}</th>)}
                <th className="px-1.5 text-left">T</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-border/60"><td className="px-1.5 py-1.5">{team?.name ?? "Us"}</td>{byPeriod.map((r) => <td key={r.p} className="px-1.5">{r.team}</td>)}<td className="px-1.5">{us}</td></tr>
              <tr className="border-t border-border/60"><td className="px-1.5 py-1.5">{game.opponent}</td>{byPeriod.map((r) => <td key={r.p} className="px-1.5">{r.opp}</td>)}<td className="px-1.5">{them}</td></tr>
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="flex min-w-0 flex-wrap items-center gap-2">
        <Label>Period</Label>
        <BubbleButton size="sm" tone={q === "ALL" ? "flame" : "neutral"} onClick={() => setQ("ALL")}>All</BubbleButton>
        {pList.map((p) => (
          <BubbleButton key={p} size="sm" tone={q === p ? "flame" : "neutral"} onClick={() => setQ(p)}>{pLabel(p)}</BubbleButton>
        ))}
      </Panel>

      <TrackingCoverageCard coverage={coverage} periods={periods} />
      <Panel className="flex flex-wrap items-center gap-2">
        <Pill tone={report.includeSeasonStats ? "grape" : "muted"}>{report.includeSeasonStats ? "Season graphs shared · team totals only" : "Season statistics not shared · game only"}</Pill>
        <BubbleButton size="sm" onClick={() => void router.invalidate()}>Refresh report</BubbleButton>
        <BubbleButton size="sm" tone={!opponent ? "grape" : "neutral"} onClick={() => setOpponent(false)}>Our team</BubbleButton>
        <BubbleButton size="sm" tone={opponent ? "flame" : "neutral"} onClick={() => setOpponent(true)}>Opponent · team only</BubbleButton>
        {!opponent ? <><BubbleButton size="sm" onClick={() => setPlayer("ALL")} tone={player === "ALL" ? "grape" : "neutral"}>Whole team</BubbleButton>
          {players.map(p => <BubbleButton key={p.id} size="sm" tone={player === p.id ? "grape" : "neutral"} onClick={() => setPlayer(p.id)}>#{p.jersey}</BubbleButton>)}</> : null}
      </Panel>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(["3PT", "2PT", "FG", "FT", "EFG", "TS", "PPS"] as StatMetric[]).map(t => <BubbleButton key={t} tone={t === "3PT" ? "grape" : "neutral"} className="min-w-0 flex-col rounded-xl py-3" onClick={() => setMetric(t)} aria-label={`${STAT_METRICS[t]} comparison`}>
          <span className="text-xs">{STAT_METRICS[t]} · {scopeLabel}</span><span className="text-sm font-black">{formatStatReading(statReading(game, events, t, scope))}</span>
          <span className="flex items-center gap-1 text-xs"><ChartNoAxesCombined className="h-3.5 w-3.5" />Compare</span>
        </BubbleButton>)}
      </div>
      <ShootingHeatmap games={[game]} events={opponent ? [] : filtered} defaultGameId={game.id} title="Shared game shooting zones" />
      {metric ? <PublicStatComparison token={token} report={report} metric={metric} scope={scope} scopeLabel={scopeLabel} onClose={() => setMetric(null)} onResetPeriod={() => setQ("ALL")} /> : null}
      <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel className="flex min-w-0 flex-col gap-2 overflow-hidden">
          <Label>Player stats</Label>
          {anyIncomplete ? <div className="rounded-2xl border border-flame/50 bg-flame/10 px-3 py-2 text-xs font-bold">Some stats were only tracked for part of this game (*) or not tracked (—). See Stat tracking coverage.</div> : null}
          <div className="max-w-full overflow-x-auto overscroll-x-contain rounded-2xl border border-border bg-surface-2/60 p-2">
            <table className="w-full min-w-[520px] text-xs font-bold">
              <thead>
                <tr className="text-muted-foreground">
                  {["Player", "PTS", "FG", "3", "FT", "REB", "AST", "STL", "TO", "BLK", "PF"].map((h) => <th key={h} className="px-1.5 py-1 text-left">{h}{colStatus(h) === "partial" ? "*" : ""}</th>)}
                </tr>
              </thead>
              <tbody>
                {box.map((r) => (
                  <tr key={r.p.id} className="border-t border-border/60">
                    <td className="px-1.5 py-1.5"><span className="rounded-full bg-grape/25 px-2 py-0.5">#{r.p.jersey} {r.p.name?.split(" ")[0]}</span></td>
                    <td className="px-1.5">{r.pts}</td>
                    <td className="px-1.5">{r.fgm}/{r.fga}</td>
                    <td className="px-1.5">{r.threes}</td>
                    <td className="px-1.5">{r.ftm}/{r.fta}</td>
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
          <div className="flex flex-wrap gap-2">
            <Label>Spatial zones · location only{coverage.shotLocations.status !== "full" ? ` · ${coverage.shotLocations.status === "none" ? "Not tracked" : "Partial"}` : ""}</Label>
            {notes.unmapped || notes.corrected ? <Pill tone="flame">{notes.unmapped} unmapped · {notes.corrected} corrected shot values · overall totals may differ from zone sums</Pill> : null}
            {zoneRows.map((r) => (
              <Pill key={r.z} tone={r.att ? "grape" : "muted"}>
                {ZONE_LABEL[r.z]}: {coverage.shotLocations.status === "none" && !r.att ? "—" : `${r.made}/${r.att}`}{r.att ? ` · ${Math.round((r.made / r.att) * 100)}%` : ""}
              </Pill>
            ))}
          </div>
          <Label>Opponent</Label>
          <div className="flex flex-wrap gap-2">
            {(["FG", "3PT", "FT", "OREB", "DREB", "TURNOVER"] as StatMetric[]).map(t => <Pill key={t} tone="muted">{STAT_METRICS[t]} {formatStatReading(statReading(game, events, t, { opponent: true, ...(q !== "ALL" ? { quarter: q } : {}) }))}</Pill>)}
          </div>
        </Panel>

        <Panel className="flex min-w-0 flex-col gap-2 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2">
            <Label>Shot chart</Label>
            <Pill tone="muted">{plotted.length} plotted · {filtered.length} scoped events</Pill>
            <BubbleButton size="sm" tone={zoom === "left" ? "flame" : "neutral"} onClick={() => setZoom("left")}>Half Court</BubbleButton>
            <BubbleButton size="sm" tone={zoom === "full" ? "flame" : "neutral"} onClick={() => setZoom("full")}>Full Court</BubbleButton>
          </div>
          <div className="flex flex-wrap gap-2"><Label>Map filters</Label>{["ALL", ...SHOTS].map(t => <BubbleButton key={t} size="sm" tone={mapFilter === t ? "grape" : "neutral"} onClick={() => setMapFilter(t)}>{t === "ALL" ? "Everything" : t.replaceAll("_", " ")}</BubbleButton>)}</div>
          <Court
            className="max-w-full"
            variant="full"
            zoom={zoom}
            cursor="default"
            overlay={
              <svg className="pointer-events-none absolute inset-0 h-full w-full">
                {plotted.map(({ e, p }) => {
                  const c = statColor(String(e.event_type));
                  const hollow = e.event_type.endsWith("MISS");
                  return <circle key={e.id} cx={`${p.x * 100}%`} cy={`${p.y * 100}%`} r={7} fill={hollow ? "transparent" : c} stroke={c} strokeWidth={2.5} opacity={0.8} />;
                })}
              </svg>
            }
          />
          <div className="flex flex-wrap gap-2">
            <Label>Counts · compare</Label>
            {(Object.keys(STAT_METRICS) as StatMetric[]).filter(t => !["FG", "2PT", "3PT", "FT"].includes(t))
              .filter(t => !opponent || !["ASSIST", "STEAL", "BLOCK", "OUT_OF_BOUNDS"].includes(t))
              .filter(t => t !== "OUT_OF_BOUNDS" || statReading(game, events, t, scope).count > 0)
              .map(t => <BubbleButton key={t} size="sm" aria-label={`${STAT_METRICS[t]} comparison`} onClick={() => setMetric(t)}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: statColor(`${opponent ? "OPP_" : ""}${["OREB", "DREB"].includes(t) ? "REBOUND" : ["PTS", "3PM", "3PA"].includes(t) ? "MADE" : t}`) }} />
                {STAT_METRICS[t]} {formatStatReading(statReading(game, events, t, scope))}<ChartNoAxesCombined className="h-3.5 w-3.5 shrink-0" />
              </BubbleButton>)}
          </div>
        </Panel>
      </div>

      <div className="flex justify-center pb-4">
        <a href="https://coachside.live" className="rounded-full border border-border bg-surface-2/70 px-4 py-2 text-xs font-bold text-muted-foreground">
          Powered by CoachSide
        </a>
      </div>
    </main>
  );
}
