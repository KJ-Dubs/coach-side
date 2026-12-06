import { describe, expect, it } from 'vitest'
import { enhancedPlayScore, PLAY_COLLECTIONS, playCoachingCue, rankEnhancedPlays } from './enhancedDiscovery'
import type { Play } from './types'

const play = (patch: Partial<Play>): Play => ({
  id: 'p1', team_id: null, name: 'Play', category: 'Offense', attack_basket: 'right', is_shared: true,
  share_token: null, concepts: [], defenses: [], outcomes: [], primary_actions: [], tags: [], ...patch,
})

describe('enhanced deterministic discovery', () => {
  it('expands coaching synonyms only against saved metadata', () => {
    const lastShot = play({ name: 'Winner', time_pressure: 'Last shot' })
    expect(enhancedPlayScore(lastShot, 'buzzer beater')).toBeGreaterThan(0)
    expect(enhancedPlayScore(play({ name: 'Other' }), 'buzzer beater')).toBe(0)
  })

  it('ranks stronger saved matches deterministically', () => {
    const ranked = rankEnhancedPlays([
      play({ id: 'b', name: 'Zone', defenses: ['2-3 zone'] }),
      play({ id: 'a', name: 'Zone', defenses: ['2-3 zone'] }),
    ], 'zone')
    expect(ranked.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('builds collections only from real saved indexes and categories', () => {
    const zone = play({ defenses: ['2-3 zone'] })
    const blob = play({ category: 'BLOB' })
    const ordinary = play({})
    expect(PLAY_COLLECTIONS.find((collection) => collection.key === 'zone')?.match(zone)).toBe(true)
    expect(PLAY_COLLECTIONS.find((collection) => collection.key === 'oob')?.match(blob)).toBe(true)
    expect(PLAY_COLLECTIONS.some((collection) => collection.match(ordinary))).toBe(false)
  })

  it('creates coaching cues from saved defense, outcome, action and time only', () => {
    expect(playCoachingCue(play({
      defenses: ['2-3 zone'], outcomes: ['3-point look'], primary_actions: ['Ball screen'], time_pressure: 'Under 10 seconds',
    }))).toBe('vs 2-3 zone · 3-point look · Ball screen · Under 10 seconds')
  })
})
