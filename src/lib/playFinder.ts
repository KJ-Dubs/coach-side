import { normalizeIndex, searchScore } from './playIndex'
import { normalizeCategory, type Play } from './types'

export type PlayFinderConstraints = {
  query: string
  category?: string | null | undefined
  concepts?: string[] | undefined
  defenses?: string[] | undefined
  outcomes?: string[] | undefined
  actions?: string[] | undefined
  timePressure?: string | null | undefined
  optionalQuery?: string | null | undefined
  limit?: number | undefined
}

export type PlayFinderCandidate = {
  play: Play
  href: string
  source: 'team' | 'personal' | 'public'
  authorLabel?: string | null | undefined
}

const canonical = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const includesValue = (values: string[], wanted: string) => {
  const target = canonical(wanted)
  return values.some((value) => {
    const actual = canonical(value)
    if (actual === target || actual.includes(target) || target.includes(actual)) return true
    if (target === 'zone' || target === 'vs zone') return actual.includes('zone')
    if (target === 'man' || target === 'man to man' || target === 'vs man') {
      return actual.includes('man') || actual.includes('switching') || actual.includes('denial')
    }
    return false
  })
}

function missingConstraints(play: Play, constraints: PlayFinderConstraints): string[] {
  const index = normalizeIndex(play)
  const missing: string[] = []
  if (constraints.category && normalizeCategory(play.category) !== normalizeCategory(constraints.category)) {
    missing.push(`Play Type: ${constraints.category}`)
  }
  for (const [field, values, label] of [
    ['concepts', constraints.concepts ?? [], 'Concept'],
    ['defenses', constraints.defenses ?? [], 'Defense'],
    ['outcomes', constraints.outcomes ?? [], 'Outcome'],
    ['primary_actions', constraints.actions ?? [], 'Action'],
  ] as const) {
    for (const wanted of values) {
      if (!includesValue(index[field], wanted)) missing.push(`${label}: ${wanted}`)
    }
  }
  if (constraints.timePressure && canonical(index.time_pressure ?? '') !== canonical(constraints.timePressure)) {
    missing.push(`Time: ${constraints.timePressure}`)
  }
  return missing
}

export function playFinderFilterLabels(constraints: PlayFinderConstraints): string[] {
  return [
    constraints.category ? `Play Type: ${normalizeCategory(constraints.category)}` : null,
    ...(constraints.concepts ?? []).map((value) => `Concept: ${value}`),
    ...(constraints.defenses ?? []).map((value) => `Defense: ${value}`),
    ...(constraints.outcomes ?? []).map((value) => `Outcome: ${value}`),
    ...(constraints.actions ?? []).map((value) => `Action: ${value}`),
    constraints.timePressure ? `Time: ${constraints.timePressure}` : null,
  ].filter((value): value is string => !!value)
}

export function rankPlayFinderCandidates(
  candidates: PlayFinderCandidate[],
  constraints: PlayFinderConstraints,
) {
  const limit = Math.max(1, Math.min(8, Math.floor(constraints.limit ?? 6)))
  return candidates
    .filter((candidate) => missingConstraints(candidate.play, constraints).length === 0)
    .map((candidate) => {
      const index = normalizeIndex(candidate.play)
      const searchable = {
        ...candidate.play,
        ...index,
        creator: candidate.authorLabel,
        situation: candidate.play.situation ?? null,
      }
      const relevanceQuery = constraints.optionalQuery?.trim() || constraints.query.trim()
      const score = relevanceQuery ? searchScore(searchable, relevanceQuery) : 1
      const matchedFilters = playFinderFilterLabels(constraints)
      return {
        id: candidate.play.id,
        name: candidate.play.name,
        href: candidate.href,
        source: candidate.source,
        score,
        matchedFilters,
        explanation: matchedFilters.length
          ? `Matches required ${matchedFilters.join(' · ')}`
          : score > 0
            ? 'Matches the play name or saved coaching metadata'
            : 'Authorized play; no optional keyword match',
      }
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .slice(0, limit)
}

export function playFinderFilterKeys(constraints: PlayFinderConstraints): string[] {
  return [
    ...(constraints.category ? [`type:${normalizeCategory(constraints.category)}`] : []),
    ...(constraints.defenses ?? []).map((value) => `defenses:${value}`),
    ...(constraints.outcomes ?? []).map((value) => `outcomes:${value}`),
    ...(constraints.actions ?? []).map((value) => `actions:${value}`),
    ...(constraints.concepts ?? []).map((value) => `concepts:${value}`),
  ]
}
