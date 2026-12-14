import { useQuery } from "@tanstack/react-query";
import { StatTrendPresentation } from "./StatTrendSheet";
import { getPublicGameSeason } from "@/lib/gameReport.functions";
import { statReading, type StatMetric, type StatScope, type TrendRow } from "@/lib/statTrends";
import type { PublicGameReport } from "@/lib/gameReport.functions";

export function PublicStatComparison({ token, report, metric, scope, scopeLabel, onClose, onResetPeriod }: {
  token: string; report: PublicGameReport; metric: StatMetric; scope: StatScope; scopeLabel: string;
  onClose: () => void; onResetPeriod: () => void;
}) {
  const allowed = report.includeSeasonStats === true && !scope.playerId;
  const history = useQuery({ queryKey: ["public-game-season", token], queryFn: () => getPublicGameSeason({ data: { token } }),
    enabled: allowed, staleTime: 0, gcTime: 0, refetchInterval: 15000 });
  const rows: TrendRow[] = (allowed ? history.data ?? [] : []).map((r, i) => {
    const reading = scope.opponent ? r.opponentStats[metric] : r.team[metric];
    return { game: { ...report.game, id: r.selected ? report.game.id : `public-row-${i}`, game_date: r.date, opponent: r.opponent },
      reading, played: true, eligible: reading.status === "full" };
  });
  return <StatTrendPresentation rows={rows} metric={metric} scope={scope} scopeLabel={scopeLabel}
    selected={report.game} current={statReading(report.game, report.events, metric, scope)}
    privateLinks={false} includeScrimmages={report.includeScrimmages === true} onClose={onClose} onResetPeriod={onResetPeriod}
    loading={allowed && history.isPending} failed={allowed && history.isError} retry={() => void history.refetch()}
    unavailable={!allowed ? scope.playerId ? "Individual player season history is not shared. Current-game stats only." : "Season statistics are not shared for this link. Current-game stats only."
      : history.data === null ? "Season statistics are no longer shared or this link has been disabled." : undefined} />;
}