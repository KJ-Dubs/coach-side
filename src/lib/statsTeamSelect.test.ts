import { describe, expect, it } from "vitest";
import { resolveTeamId, seasonSwitch, teamSelectOptions } from "./statsTeamSelect";

const teams = [
  { id: "a26", name: "Sophomores", season: "2026-2027", previous_season_team_id: "a25" },
  { id: "a25", name: "Sophomores", season: "2025-2026" },
  { id: "v26", name: "Varsity", season: "2026-2027" },
  { id: "x25", name: "North", season: "2025-2026" },
  { id: "y25", name: "North", season: "2025-2026" },
];

describe("stats team selector", () => {
  it("lists every authorized team across seasons with unique labels", () => {
    const opts = teamSelectOptions(teams);
    expect(opts.map((o) => o.id).sort()).toEqual(["a25", "a26", "v26", "x25", "y25"]);
    expect(new Set(opts.map((o) => o.label)).size).toBe(5);
    expect(opts.find((o) => o.id === "a25")?.label).toBe("Sophomores · 2025-2026");
  });
  it("never resolves an unauthorized team", () => {
    expect(resolveTeamId(teams, "zzz")).toBeNull();
    expect(resolveTeamId(teams, "v26")).toBe("v26");
  });
  it("season switch follows lineage both ways, otherwise offers choices", () => {
    expect(seasonSwitch(teams, teams[0]!, "2025-2026")).toEqual({ teamId: "a25" });
    expect(seasonSwitch(teams, teams[1]!, "2026-2027")).toEqual({ teamId: "a26" });
    const r = seasonSwitch(teams, teams[2]!, "2025-2026");
    expect("choices" in r && r.choices.map((t) => t.id)).toEqual(["a25", "x25", "y25"]);
  });
});
