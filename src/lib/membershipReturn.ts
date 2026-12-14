export type MembershipReturnSearch = {
  checkout?: string | undefined;
  changed?: string | undefined;
  team?: string | undefined;
  attempt?: string | undefined;
};

export type MembershipReturnAction =
  | { kind: "none" }
  | { kind: "waiting" }
  | { kind: "switch"; teamId: string }
  | {
      kind: "ready";
      state: "checkout" | "now" | "renewal" | "stripe";
      teamId: string | null;
      attemptId: string | null;
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Checkout returns never consume their query or restore until the explicit team is loaded and selected. */
export function resolveMembershipReturn(
  search: MembershipReturnSearch,
  teams: { id: string }[],
  currentTeamId: string | null,
): MembershipReturnAction {
  const changed = search.changed;
  const state =
    search.checkout === "complete"
      ? "checkout"
      : changed === "now" || changed === "renewal" || changed === "stripe"
        ? changed
        : null;
  if (!state) return { kind: "none" };

  const wanted = search.team;
  if (state === "checkout" && !wanted) return { kind: "waiting" };
  if (wanted) {
    if (!teams.some((team) => team.id === wanted)) return { kind: "waiting" };
    if (wanted !== currentTeamId) return { kind: "switch", teamId: wanted };
  }

  return {
    kind: "ready",
    state,
    teamId: wanted ?? currentTeamId,
    attemptId: search.attempt && UUID.test(search.attempt) ? search.attempt : null,
  };
}
