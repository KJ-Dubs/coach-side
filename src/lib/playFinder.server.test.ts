import { beforeEach, describe, expect, it, vi } from 'vitest'
import { findPlaysForCoach } from './playFinder.server'
import { requireCoachTeam } from './coachside/service'
import type { Play } from './types'

vi.mock('./coachside/service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./coachside/service')>()
  return { ...actual, requireCoachTeam: vi.fn() }
})

const play = (patch: Partial<Play>): Play => ({
  id: 'p', team_id: null, name: 'Play', category: 'Offense', attack_basket: 'right', is_shared: false,
  share_token: null, concepts: [], defenses: [], outcomes: [], primary_actions: [], tags: [], ...patch,
})

function dbMock(input: { enabled: boolean; plays: Play[]; assignments?: { play_id: string; team_id: string }[] }) {
  const from = vi.fn((table: string) => ({
    select: () => table === 'plays' ? {
      order: () => ({ limit: async () => ({ data: input.plays, error: null }) }),
    } : {
      eq: () => ({ limit: async () => ({ data: input.assignments ?? [], error: null }) }),
    },
  }))
  const rpc = vi.fn(async (name: string) => name === 'feature_control_enabled'
    ? { data: input.enabled, error: null }
    : { data: [{ id: 'public', name: 'Public', category: 'Offense', author_label: 'Coach' }], error: null })
  return { db: { from, rpc }, from, rpc }
}

beforeEach(() => {
  vi.mocked(requireCoachTeam).mockResolvedValue({
    team: { id: 'team-a', name: 'Team A' },
  } as Awaited<ReturnType<typeof requireCoachTeam>>)
})

describe('Play Finder server authorization and candidate scope', () => {
  it('fails closed before reading plays when the rollout is Off', async () => {
    const mock = dbMock({ enabled: false, plays: [] })
    await expect(findPlaysForCoach(mock.db as never, 'coach', 'team-a', { query: 'zone' })).rejects.toMatchObject({ code: 'NO_ACCESS' })
    expect(mock.from).not.toHaveBeenCalled()
  })

  it('checks the exact selected team and excludes private plays from other teams', async () => {
    const mock = dbMock({
      enabled: true,
      plays: [
        play({ id: 'team', team_id: 'team-a', name: 'A team' }),
        play({ id: 'other', team_id: 'team-b', name: 'B team' }),
        play({ id: 'personal', team_id: null, created_by: 'coach', name: 'C personal' }),
        play({ id: 'own-other', team_id: 'team-b', created_by: 'coach', name: 'D other' }),
      ],
    })
    const result = await findPlaysForCoach(mock.db as never, 'coach', 'team-a', { query: '' })
    expect(mock.rpc).toHaveBeenCalledWith('feature_control_enabled', { _feature_key: 'ai_play_search', _team_id: 'team-a' })
    expect(result.results.map((item) => item.id)).toEqual(['team', 'personal', 'public'])
    expect(result.results.every((item) => item.href === `/plays/${item.id}/view` || item.href === `/library/${item.id}`)).toBe(true)
  })

  it('includes a play explicitly assigned to the selected team', async () => {
    const mock = dbMock({
      enabled: true,
      plays: [play({ id: 'assigned', team_id: 'original-team', name: 'Assigned' })],
      assignments: [{ play_id: 'assigned', team_id: 'team-a' }],
    })
    const result = await findPlaysForCoach(mock.db as never, 'coach', 'team-a', { query: '' })
    expect(result.results.some((item) => item.id === 'assigned' && item.source === 'team')).toBe(true)
  })
})
