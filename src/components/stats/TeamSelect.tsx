import type { Team } from "@/lib/types";
import { teamSelectOptions } from "@/lib/statsTeamSelect";

export function TeamSelect({ teams, value, onChange, loading }: { teams: readonly Team[]; value: string | null | undefined; onChange: (id: string) => void; loading?: boolean }) {
  const options = teamSelectOptions(teams);
  return (
    <label className="flex w-full min-w-0 items-center gap-2 rounded-full border border-border bg-surface-2/70 px-3 py-1 text-xs font-bold sm:w-auto">
      <span className="shrink-0">Team</span>
      <select
        aria-label="Team"
        data-testid="stats-team-select"
        className="min-h-9 min-w-0 flex-1 rounded-md border border-input bg-surface px-2 py-1 text-sm sm:min-w-56"
        value={value && options.some((o) => o.id === value) ? value : ""}
        disabled={loading || !options.length}
        onChange={(event) => { if (event.target.value) onChange(event.target.value); }}
      >
        <option value="" disabled>{loading ? "Loading teams…" : options.length ? "Choose a team" : "No teams"}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  );
}
