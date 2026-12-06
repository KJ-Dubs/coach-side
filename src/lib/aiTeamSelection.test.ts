import { describe, expect, it } from 'vitest'
import { chooseAssistantTeamId } from './aiTeamSelection'

describe('assistant selected-team scope', () => {
  it('keeps an explicitly requested non-Complete team selected instead of substituting a paid team', () => {
    expect(chooseAssistantTeamId({
      coachTeamIds: ['free-team', 'paid-team'], currentTeamId: 'paid-team', requestedTeamId: 'free-team', entitledTeamIds: ['paid-team'],
    })).toBe('free-team')
  })

  it('uses the current Complete team without an explicit request', () => {
    expect(chooseAssistantTeamId({
      coachTeamIds: ['free-team', 'paid-team'], currentTeamId: 'paid-team', entitledTeamIds: ['paid-team'],
    })).toBe('paid-team')
  })

  it('never accepts a requested team the coach does not belong to', () => {
    expect(chooseAssistantTeamId({
      coachTeamIds: ['mine'], currentTeamId: 'mine', requestedTeamId: 'other', entitledTeamIds: ['mine'],
    })).toBe('mine')
  })
})
