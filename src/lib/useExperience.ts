import { useQuery } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { useMemo } from 'react'
import { getCoachExperiencePreferences, getMyFeatureControls } from './featureControls.functions'
import { DEFAULT_COACH_PREFERENCES, type FeatureControlKey } from './featureControls'
import { useMe } from './useMe'

export function useFeatureControls(teamId?: string | null) {
  const me = useMe()
  const fetchControls = useServerFn(getMyFeatureControls)
  const query = useQuery({
    queryKey: ['feature-controls', me.user?.id ?? null, teamId ?? null],
    queryFn: () => fetchControls({ data: { teamId: teamId ?? null } }),
    enabled: !!me.user,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  })
  const byKey = useMemo(
    () => new Map(query.data?.map((control) => [control.key, control]) ?? []),
    [query.data],
  )
  return {
    ...query,
    byKey,
    aiMasterEnabled: byKey.get('ai_enhancements_master')?.rolloutEnabled === true,
    isEnabled: (key: FeatureControlKey) => byKey.get(key)?.rolloutEnabled === true,
  }
}

export function useCoachExperiencePreferences() {
  const me = useMe()
  const fetchPreferences = useServerFn(getCoachExperiencePreferences)
  const query = useQuery({
    queryKey: ['coach-experience-preferences', me.user?.id ?? null],
    queryFn: () => fetchPreferences(),
    enabled: !!me.user,
    staleTime: 30_000,
  })
  return { ...query, preferences: query.data ?? DEFAULT_COACH_PREFERENCES }
}
