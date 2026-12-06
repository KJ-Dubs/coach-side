import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import type { Db } from './coachside/service'
import {
  DEFAULT_COACH_PREFERENCES,
  isValidFeatureControlKey,
  isValidFeatureStatus,
  normalizeCoachPreferences,
  type FeatureControlStatus,
} from './featureControls'

async function requireOwner(supabase: Db) {
  const { data, error } = await supabase.rpc('is_app_admin')
  if (error || data !== true) throw new Error('Owner access required')
}

export const getMyFeatureControls = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { teamId?: string | null }) => input)
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase.rpc('my_feature_controls', {
      ...(data.teamId ? { _team_id: data.teamId } : {}),
    })
    if (error) throw new Error('Feature controls are unavailable')
    return (rows ?? []).map((row) => ({
      key: row.feature_key,
      status: row.status as FeatureControlStatus,
      rolloutEnabled: row.rollout_enabled,
      aiMasterEnabled: row.ai_master_enabled,
    }))
  })

export const getFeatureControlAdmin = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireOwner(context.supabase)
    const [controls, grants, audit] = await Promise.all([
      context.supabase.from('feature_controls').select('key, status, updated_by, updated_at').order('key'),
      context.supabase
        .from('feature_control_grants')
        .select('id, feature_key, team_id, user_id, created_by, created_at')
        .order('created_at', { ascending: false })
        .limit(200),
      context.supabase
        .from('feature_control_audit')
        .select('id, feature_key, action, status, target_team_id, target_user_id, actor_user_id, created_at')
        .order('created_at', { ascending: false })
        .limit(80),
    ])
    if (controls.error || grants.error || audit.error) throw new Error('Owner controls are unavailable')
    return {
      controls: controls.data ?? [],
      grants: grants.data ?? [],
      audit: audit.data ?? [],
    }
  })

export const setFeatureControlStatus = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { key: string; status: string }) => {
    if (input.key !== 'ai_enhancements_master' && !isValidFeatureControlKey(input.key)) {
      throw new Error('Unknown feature control')
    }
    if (!isValidFeatureStatus(input.status)) throw new Error('Invalid feature status')
    if (input.key === 'ai_enhancements_master' && input.status === 'beta') {
      throw new Error('AI master switch must be On or Off')
    }
    return { key: input.key, status: input.status }
  })
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase)
    const { error } = await context.supabase.rpc('set_feature_control', {
      _feature_key: data.key,
      _status: data.status,
    })
    if (error) throw new Error('Could not update the feature control')
    return { ok: true as const }
  })

export const addFeatureControlBetaGrant = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { key: string; teamId?: string | null; userId?: string | null }) => {
    if (!isValidFeatureControlKey(input.key)) throw new Error('Unknown feature control')
    if (Boolean(input.teamId) === Boolean(input.userId)) {
      throw new Error('Choose exactly one team or account')
    }
    return {
      key: input.key,
      teamId: input.teamId || null,
      userId: input.userId || null,
    }
  })
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase)
    const { data: id, error } = await context.supabase.rpc('add_feature_control_grant', {
      _feature_key: data.key,
      ...(data.teamId ? { _team_id: data.teamId } : {}),
      ...(data.userId ? { _user_id: data.userId } : {}),
    })
    if (error) throw new Error(error.message.includes('duplicate') ? 'That beta grant already exists' : 'Could not add beta access')
    return { ok: true as const, id }
  })

export const removeFeatureControlBetaGrant = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { grantId: string }) => input)
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase)
    const { error } = await context.supabase.rpc('remove_feature_control_grant', {
      _grant_id: data.grantId,
    })
    if (error) throw new Error('Could not remove beta access')
    return { ok: true as const }
  })

export const getCoachExperiencePreferences = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from('coach_experience_preferences')
      .select('interface_mode, hidden_nav_keys, hidden_feature_keys')
      .eq('user_id', context.userId)
      .maybeSingle()
    if (error) throw new Error('Preferences are unavailable')
    return normalizeCoachPreferences({
      interfaceMode: data?.interface_mode,
      hiddenNavKeys: data?.hidden_nav_keys,
      hiddenFeatureKeys: data?.hidden_feature_keys,
    })
  })

export const saveCoachExperiencePreferences = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: {
    interfaceMode?: string
    hiddenNavKeys?: string[]
    hiddenFeatureKeys?: string[]
  }) => {
    const normalized = normalizeCoachPreferences({
      interfaceMode: input.interfaceMode,
      hiddenNavKeys: input.hiddenNavKeys,
      hiddenFeatureKeys: input.hiddenFeatureKeys,
    })
    if (normalized.hiddenNavKeys.length > 40 || normalized.hiddenNavKeys.some((key) => !/^[a-z0-9_-]+$/.test(key))) {
      throw new Error('Invalid navigation preference')
    }
    return normalized
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from('coach_experience_preferences').upsert({
      user_id: context.userId,
      interface_mode: data.interfaceMode,
      hidden_nav_keys: data.hiddenNavKeys,
      hidden_feature_keys: data.hiddenFeatureKeys,
      updated_at: new Date().toISOString(),
    })
    if (error) throw new Error('Could not save preferences')
    return data
  })

export const resetCoachExperiencePreferences = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await context.supabase.from('coach_experience_preferences').upsert({
      user_id: context.userId,
      interface_mode: DEFAULT_COACH_PREFERENCES.interfaceMode,
      hidden_nav_keys: DEFAULT_COACH_PREFERENCES.hiddenNavKeys,
      hidden_feature_keys: DEFAULT_COACH_PREFERENCES.hiddenFeatureKeys,
      updated_at: new Date().toISOString(),
    })
    if (error) throw new Error('Could not reset preferences')
    return normalizeCoachPreferences(DEFAULT_COACH_PREFERENCES)
  })
