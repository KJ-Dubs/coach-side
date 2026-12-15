export const FEATURE_CONTROL_KEYS = [
  'ai_play_search',
  'ai_playmaker',
  'playmaker_shortcuts',
  'enhanced_discovery',
  'ai_practice_generation',
  'play_discussions',
  'rotation_planner',
] as const

export type FeatureControlKey = (typeof FEATURE_CONTROL_KEYS)[number]
export type FeatureControlStatus = 'off' | 'beta' | 'on'
export type InterfaceMode = 'simplified' | 'expanded'

export const AI_ENHANCEMENTS_MASTER_KEY = 'ai_enhancements_master' as const

export const FEATURE_CONTROL_LABELS: Record<FeatureControlKey, string> = {
  ai_play_search: 'AI Play Finder',
  ai_playmaker: 'AI Playmaker',
  playmaker_shortcuts: 'Playmaker shortcuts',
  enhanced_discovery: 'Enhanced discovery',
  ai_practice_generation: 'AI practice generation',
  play_discussions: 'Play discussions',
  rotation_planner: 'Rotation planner',
}

export const AI_FEATURE_CONTROL_KEYS = [
  'ai_play_search',
  'ai_playmaker',
  'ai_practice_generation',
] as const satisfies readonly FeatureControlKey[]

export type FeatureControlRecord = {
  key: FeatureControlKey
  status: FeatureControlStatus
  betaTeamIds?: readonly string[]
  betaUserIds?: readonly string[]
}

export type FeatureAccessInput = {
  userId: string
  teamId?: string | null
  aiMasterEnabled?: boolean
}

export function isAiFeature(key: FeatureControlKey): boolean {
  return (AI_FEATURE_CONTROL_KEYS as readonly FeatureControlKey[]).includes(key)
}

export function isValidFeatureControlKey(value: string): value is FeatureControlKey {
  return (FEATURE_CONTROL_KEYS as readonly string[]).includes(value)
}

export function isValidFeatureStatus(value: string): value is FeatureControlStatus {
  return value === 'off' || value === 'beta' || value === 'on'
}

/** Rollout eligibility only. Callers must still enforce roles, ownership and membership. */
export function hasFeatureRolloutAccess(
  control: FeatureControlRecord | null | undefined,
  access: FeatureAccessInput,
): boolean {
  if (!control || control.status === 'off') return false
  if (isAiFeature(control.key) && access.aiMasterEnabled !== true) return false
  if (control.status === 'on') return true

  return Boolean(
    (access.teamId && control.betaTeamIds?.includes(access.teamId)) ||
      control.betaUserIds?.includes(access.userId),
  )
}

export function canUseFeature(
  control: FeatureControlRecord | null | undefined,
  access: FeatureAccessInput & {
    hasRequiredRole: boolean
    hasRequiredMembership: boolean
  },
): boolean {
  return (
    access.hasRequiredRole &&
    access.hasRequiredMembership &&
    hasFeatureRolloutAccess(control, access)
  )
}

export const DEFAULT_COACH_PREFERENCES = {
  interfaceMode: 'expanded' as InterfaceMode,
  hiddenNavKeys: [] as string[],
  hiddenFeatureKeys: [] as FeatureControlKey[],
}

export function normalizeCoachPreferences(input?: {
  interfaceMode?: string | null | undefined
  hiddenNavKeys?: readonly string[] | null | undefined
  hiddenFeatureKeys?: readonly string[] | null | undefined
} | null) {
  return {
    interfaceMode:
      input?.interfaceMode === 'simplified' ? ('simplified' as const) : ('expanded' as const),
    hiddenNavKeys: [...new Set((input?.hiddenNavKeys ?? []).filter((key) => key.trim().length > 0))],
    hiddenFeatureKeys: [
      ...new Set(
        (input?.hiddenFeatureKeys ?? []).filter((key): key is FeatureControlKey =>
          isValidFeatureControlKey(key),
        ),
      ),
    ],
  }
}

export function isEnhancementVisible(
  key: FeatureControlKey,
  rolloutEligible: boolean,
  preferences: Pick<ReturnType<typeof normalizeCoachPreferences>, 'hiddenFeatureKeys'>,
): boolean {
  return rolloutEligible && !preferences.hiddenFeatureKeys.includes(key)
}
