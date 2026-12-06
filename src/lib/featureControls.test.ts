import { describe, expect, it } from 'vitest'
import {
  canUseFeature,
  hasFeatureRolloutAccess,
  isEnhancementVisible,
  normalizeCoachPreferences,
  type FeatureControlRecord,
} from './featureControls'

const access = { userId: 'coach-1', teamId: 'team-1', aiMasterEnabled: true }
const control = (overrides: Partial<FeatureControlRecord> = {}): FeatureControlRecord => ({
  key: 'playmaker_shortcuts',
  status: 'on',
  ...overrides,
})

describe('feature rollout controls', () => {
  it('keeps new enhancements off by default', () => {
    expect(hasFeatureRolloutAccess(null, access)).toBe(false)
    expect(hasFeatureRolloutAccess(control({ status: 'off' }), access)).toBe(false)
  })

  it('allows an enabled non-AI enhancement without changing core access', () => {
    expect(hasFeatureRolloutAccess(control(), access)).toBe(true)
    expect(hasFeatureRolloutAccess(control(), { ...access, aiMasterEnabled: false })).toBe(true)
  })

  it('limits beta to an explicitly selected team', () => {
    const beta = control({ status: 'beta', betaTeamIds: ['team-1'] })
    expect(hasFeatureRolloutAccess(beta, access)).toBe(true)
    expect(hasFeatureRolloutAccess(beta, { ...access, teamId: 'team-2' })).toBe(false)
    expect(hasFeatureRolloutAccess(beta, { ...access, teamId: null })).toBe(false)
  })

  it('limits beta to an explicitly selected account', () => {
    const beta = control({ status: 'beta', betaUserIds: ['coach-1'] })
    expect(hasFeatureRolloutAccess(beta, access)).toBe(true)
    expect(hasFeatureRolloutAccess(beta, { ...access, userId: 'coach-2' })).toBe(false)
  })

  it('requires the separate AI master switch for AI Play Finder', () => {
    const ai = control({ key: 'ai_play_search' })
    expect(hasFeatureRolloutAccess(ai, access)).toBe(true)
    expect(hasFeatureRolloutAccess(ai, { ...access, aiMasterEnabled: false })).toBe(false)
  })

  it('never lets a rollout flag replace role or membership authorization', () => {
    expect(canUseFeature(control(), { ...access, hasRequiredRole: false, hasRequiredMembership: true })).toBe(false)
    expect(canUseFeature(control(), { ...access, hasRequiredRole: true, hasRequiredMembership: false })).toBe(false)
    expect(canUseFeature(control(), { ...access, hasRequiredRole: true, hasRequiredMembership: true })).toBe(true)
  })
})

describe('coach experience preferences', () => {
  it('normalizes stored values and ignores unknown enhancement keys', () => {
    expect(normalizeCoachPreferences({
      interfaceMode: 'simplified',
      hiddenNavKeys: ['library', 'library', ''],
      hiddenFeatureKeys: ['ai_play_search', 'unknown-key'],
    })).toEqual({
      interfaceMode: 'simplified',
      hiddenNavKeys: ['library'],
      hiddenFeatureKeys: ['ai_play_search'],
    })
  })

  it('cannot make a globally unavailable enhancement visible', () => {
    expect(isEnhancementVisible('ai_play_search', false, { hiddenFeatureKeys: [] })).toBe(false)
    expect(isEnhancementVisible('ai_play_search', true, { hiddenFeatureKeys: [] })).toBe(true)
    expect(isEnhancementVisible('ai_play_search', true, { hiddenFeatureKeys: ['ai_play_search'] })).toBe(false)
  })
})
