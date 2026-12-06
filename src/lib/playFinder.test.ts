import { describe, expect, it } from 'vitest'
import { playFinderFilterKeys, rankPlayFinderCandidates, type PlayFinderCandidate } from './playFinder'
import type { Play } from './types'

const play = (patch: Partial<Play>): Play => ({
  id: 'p1', team_id: 'team-1', name: 'Play', category: 'Offense', attack_basket: 'right',
  is_shared: false, share_token: null, concepts: [], defenses: [], outcomes: [], primary_actions: [], tags: [], ...patch,
})
const candidate = (value: Play, source: 'team' | 'personal' | 'public' = 'team'): PlayFinderCandidate => ({
  play: value, source, href: source === 'public' ? `/library/${value.id}` : `/plays/${value.id}/view`,
})

describe('AI Play Finder deterministic ranking', () => {
  it('enforces every must-have defense, outcome and time constraint', () => {
    const matching = play({ id: 'match', name: 'Zone Hammer', defenses: ['2-3 zone'], outcomes: ['3-point look'], time_pressure: 'Under 10 seconds' })
    const wrongDefense = play({ id: 'man', defenses: ['Man to man'], outcomes: ['3-point look'], time_pressure: 'Under 10 seconds' })
    const wrongTime = play({ id: 'late', defenses: ['2-3 zone'], outcomes: ['3-point look'], time_pressure: 'No rush' })
    const results = rankPlayFinderCandidates([candidate(matching), candidate(wrongDefense), candidate(wrongTime)], {
      query: 'zone three under 10', defenses: ['zone'], outcomes: ['3-point look'], timePressure: 'Under 10 seconds',
    })
    expect(results.map((result) => result.id)).toEqual(['match'])
    expect(results[0]?.matchedFilters).toEqual(['Defense: zone', 'Outcome: 3-point look', 'Time: Under 10 seconds'])
  })

  it('uses exact category and action constraints without inventing compatible results', () => {
    const results = rankPlayFinderCandidates([
      candidate(play({ id: 'blob', category: 'BLOB', primary_actions: ['Backdoor'] })),
      candidate(play({ id: 'slob', category: 'SLOB', primary_actions: ['Backdoor'] })),
    ], { query: 'BLOB backdoor', category: 'BLOB', actions: ['Backdoor'] })
    expect(results.map((result) => result.id)).toEqual(['blob'])
  })

  it('keeps must-have requirements separate from optional ranking terms', () => {
    const low = play({ id: 'low', name: 'Zone set', defenses: ['2-3 zone'] })
    const high = play({ id: 'high', name: 'Hammer', defenses: ['2-3 zone'], tags: ['hammer'] })
    const results = rankPlayFinderCandidates([candidate(low), candidate(high)], {
      query: 'zone play, preferably hammer', defenses: ['zone'], optionalQuery: 'hammer',
    })
    expect(results.map((result) => result.id)).toEqual(['high', 'low'])
  })

  it('returns playable existing links and deterministic name/id tie breaks', () => {
    const results = rankPlayFinderCandidates([
      candidate(play({ id: 'b', name: 'Same' }), 'public'),
      candidate(play({ id: 'a', name: 'Same' }), 'personal'),
    ], { query: '', limit: 1 })
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ id: 'a', href: '/plays/a/view', source: 'personal' })
  })

  it('exposes real discovery filter keys for the applied constraints', () => {
    expect(playFinderFilterKeys({ query: '', category: 'BLOB', defenses: ['2-3 zone'], outcomes: ['Rim finish'] })).toEqual([
      'type:BLOB', 'defenses:2-3 zone', 'outcomes:Rim finish',
    ])
  })
})
