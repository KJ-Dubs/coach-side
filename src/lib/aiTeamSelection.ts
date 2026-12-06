export function chooseAssistantTeamId(input: {
  coachTeamIds: readonly string[]
  currentTeamId?: string | null | undefined
  requestedTeamId?: string | null | undefined
  entitledTeamIds: readonly string[]
}): string | null {
  const { coachTeamIds, currentTeamId, requestedTeamId, entitledTeamIds } = input
  // An explicit Play Finder team stays selected even when locked; never substitute another team.
  if (requestedTeamId && coachTeamIds.includes(requestedTeamId)) return requestedTeamId
  const allowed = (id: string | null | undefined): id is string =>
    !!id && coachTeamIds.includes(id) && entitledTeamIds.includes(id)
  if (allowed(currentTeamId)) return currentTeamId
  const firstEntitled = coachTeamIds.find((id) => entitledTeamIds.includes(id))
  if (firstEntitled) return firstEntitled
  if (currentTeamId && coachTeamIds.includes(currentTeamId)) return currentTeamId
  return coachTeamIds[0] ?? null
}
