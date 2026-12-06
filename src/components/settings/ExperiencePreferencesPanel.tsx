import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { toast } from 'sonner'
import { BubbleButton, Heading, Label, Note, Panel, Pill } from '@/components/Bubbles'
import { resetCoachExperiencePreferences, saveCoachExperiencePreferences } from '@/lib/featureControls.functions'
import { FEATURE_CONTROL_KEYS, FEATURE_CONTROL_LABELS, type FeatureControlKey, type InterfaceMode } from '@/lib/featureControls'
import { useCoachExperiencePreferences, useFeatureControls } from '@/lib/useExperience'
import { useCurrentTeam } from '@/lib/teamContext'

const NAV_CHOICES = [
  { key: 'plays', label: 'Playbook' },
  { key: 'lockerroom', label: 'Locker Room' },
  { key: 'stats', label: 'Team Stats' },
  { key: 'tools', label: 'Tools' },
] as const

export function ExperiencePreferencesPanel() {
  const qc = useQueryClient()
  const current = useCurrentTeam()
  const controls = useFeatureControls(current.teamId)
  const saved = useCoachExperiencePreferences()
  const saveFn = useServerFn(saveCoachExperiencePreferences)
  const resetFn = useServerFn(resetCoachExperiencePreferences)
  const [mode, setMode] = useState<InterfaceMode>('expanded')
  const [hiddenNav, setHiddenNav] = useState<string[]>([])
  const [hiddenFeatures, setHiddenFeatures] = useState<FeatureControlKey[]>([])
  const [busy, setBusy] = useState(false)
  const ready = !!saved.data && !saved.isLoading

  useEffect(() => {
    setMode(saved.preferences.interfaceMode)
    setHiddenNav(saved.preferences.hiddenNavKeys)
    setHiddenFeatures(saved.preferences.hiddenFeatureKeys)
  }, [saved.preferences])

  const persist = async (operation: () => Promise<unknown>, message: string) => {
    setBusy(true)
    try {
      await operation()
      await qc.invalidateQueries({ queryKey: ['coach-experience-preferences'] })
      toast.success(message)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save preferences')
    } finally {
      setBusy(false)
    }
  }

  const toggle = (key: string, values: string[], setValues: (next: string[]) => void) =>
    setValues(values.includes(key) ? values.filter((value) => value !== key) : [...values, key])

  return (
    <Panel className="flex flex-col gap-3" aria-label="Customize Experience">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Heading>Customize Experience</Heading><Pill tone="muted">Only your account</Pill>
      </div>
      <Note>Hide optional shortcuts or use a simpler navigation. Core features stay available, and these choices never unlock paid or disabled enhancements.</Note>
      <div className="flex flex-wrap items-center gap-2">
        <Label>Interface</Label>
        <BubbleButton size="sm" tone={mode === 'simplified' ? 'grape' : 'neutral'} disabled={!ready || busy} aria-pressed={mode === 'simplified'} onClick={() => setMode('simplified')}>Simplified</BubbleButton>
        <BubbleButton size="sm" tone={mode === 'expanded' ? 'grape' : 'neutral'} disabled={!ready || busy} aria-pressed={mode === 'expanded'} onClick={() => setMode('expanded')}>Expanded</BubbleButton>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Label>Optional navigation</Label>
        {NAV_CHOICES.map((choice) => {
          const shown = !hiddenNav.includes(choice.key)
          return <BubbleButton key={choice.key} size="sm" tone={shown ? 'grape' : 'neutral'} aria-pressed={shown} disabled={!ready || busy}
            onClick={() => toggle(choice.key, hiddenNav, setHiddenNav)}>{shown ? 'Show' : 'Hide'} {choice.label}</BubbleButton>
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Label>Eligible enhancements</Label>
        {FEATURE_CONTROL_KEYS.filter((key) => controls.isEnabled(key)).map((key) => {
          const shown = !hiddenFeatures.includes(key)
          return <BubbleButton key={key} size="sm" tone={shown ? 'grape' : 'neutral'} aria-pressed={shown} disabled={!ready || busy}
            onClick={() => toggle(key, hiddenFeatures, (next) => setHiddenFeatures(next as FeatureControlKey[]))}>
            {shown ? 'Show' : 'Hide'} {FEATURE_CONTROL_LABELS[key]}</BubbleButton>
        })}
        {!controls.isLoading && !FEATURE_CONTROL_KEYS.some((key) => controls.isEnabled(key)) ? (
          <Pill tone="muted">No optional enhancements are enabled for this team</Pill>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <BubbleButton tone="flame" disabled={!ready || busy} onClick={() => void persist(() => saveFn({ data: {
          interfaceMode: mode, hiddenNavKeys: hiddenNav, hiddenFeatureKeys: hiddenFeatures,
        } }), 'Experience preferences saved')}>{busy ? 'Saving…' : 'Save preferences'}</BubbleButton>
        <BubbleButton tone="ghost" disabled={!ready || busy} onClick={() => void persist(() => resetFn(), 'Experience preferences reset')}>Reset to defaults</BubbleButton>
      </div>
    </Panel>
  )
}
