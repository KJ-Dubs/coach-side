import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { toast } from 'sonner'
import { BubbleButton, Label, Note, Panel, Pill, SelectInput, TextInput } from '@/components/Bubbles'
import {
  addFeatureControlBetaGrant,
  getFeatureControlAdmin,
  removeFeatureControlBetaGrant,
  setFeatureControlStatus,
} from '@/lib/featureControls.functions'
import { FEATURE_CONTROL_KEYS, FEATURE_CONTROL_LABELS, type FeatureControlKey } from '@/lib/featureControls'
import { fetchTeams } from '@/lib/data'

export function FeatureControlsPanel() {
  const qc = useQueryClient()
  const fetchAdmin = useServerFn(getFeatureControlAdmin)
  const setStatus = useServerFn(setFeatureControlStatus)
  const addGrant = useServerFn(addFeatureControlBetaGrant)
  const removeGrant = useServerFn(removeFeatureControlBetaGrant)
  const admin = useQuery({ queryKey: ['feature-control-admin'], queryFn: () => fetchAdmin() })
  const teams = useQuery({ queryKey: ['teams'], queryFn: fetchTeams })
  const [targetType, setTargetType] = useState<Record<string, 'team' | 'account'>>({})
  const [targetId, setTargetId] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['feature-control-admin'] })
    void qc.invalidateQueries({ queryKey: ['feature-controls'] })
  }

  const run = async (key: string, operation: () => Promise<unknown>, message: string) => {
    setBusy(key)
    try {
      await operation()
      toast.success(message)
      refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Control update failed')
    } finally {
      setBusy(null)
    }
  }

  const controls = admin.data?.controls ?? []
  const grants = admin.data?.grants ?? []
  const master = controls.find((control) => control.key === 'ai_enhancements_master')

  return (
    <Panel className="flex flex-col gap-3" aria-label="Feature controls">
      <div className="flex flex-wrap items-center gap-2">
        <Label>Feature controls</Label>
        <Pill tone="muted">Owner only · audited</Pill>
        <BubbleButton size="sm" tone="ghost" onClick={() => void admin.refetch()}>Refresh</BubbleButton>
      </div>
      <Note>Off hides an enhancement without deleting data. Beta requires an exact team or account grant. Membership and role checks still apply.</Note>
      {admin.isError ? <Note tone="flame">Could not load feature controls. Your existing features are unchanged.</Note> : null}

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-flame/50 bg-surface-2/60 p-3">
        <div className="min-w-0 flex-1">
          <Label>AI enhancements master switch</Label>
          <Note>Separately disables AI Play Finder and AI practice generation. It does not change the existing assistant launch switch.</Note>
        </div>
        <Pill tone={master?.status === 'on' ? 'success' : 'muted'}>{master?.status === 'on' ? 'ON' : 'OFF'}</Pill>
        <BubbleButton
          size="sm"
          tone={master?.status === 'on' ? 'danger' : 'flame'}
          disabled={!master || busy === 'ai_enhancements_master'}
          onClick={() => void run('ai_enhancements_master', () => setStatus({ data: {
            key: 'ai_enhancements_master', status: master?.status === 'on' ? 'off' : 'on',
          } }), 'AI enhancements master switch updated')}
        >{master?.status === 'on' ? 'Turn Off' : 'Turn On'}</BubbleButton>
      </div>

      <div className="grid gap-3">
        {FEATURE_CONTROL_KEYS.map((key) => {
          const control = controls.find((row) => row.key === key)
          const featureGrants = grants.filter((grant) => grant.feature_key === key)
          const kind = targetType[key] ?? 'team'
          return (
            <section key={key} className="flex flex-col gap-2 rounded-2xl border border-border bg-surface-2/50 p-3">
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px_auto] sm:items-center">
                <div><Label>{FEATURE_CONTROL_LABELS[key]}</Label><Note>New enhancement · no entitlement changes</Note></div>
                <SelectInput
                  aria-label={`${FEATURE_CONTROL_LABELS[key]} rollout`}
                  value={control?.status ?? 'off'}
                  disabled={!control || busy === key}
                  onChange={(event) => void run(key, () => setStatus({ data: { key, status: event.target.value } }), `${FEATURE_CONTROL_LABELS[key]} updated`)}
                >
                  <option value="off">Off</option><option value="beta">Beta</option><option value="on">On</option>
                </SelectInput>
                <Pill tone={control?.status === 'on' ? 'success' : control?.status === 'beta' ? 'grape' : 'muted'}>
                  {(control?.status ?? 'off').toUpperCase()}
                </Pill>
              </div>
              {control?.status === 'beta' ? (
                <div className="flex flex-col gap-2 border-t border-border pt-2">
                  <div className="grid gap-2 sm:grid-cols-[130px_minmax(0,1fr)_auto]">
                    <SelectInput aria-label={`${FEATURE_CONTROL_LABELS[key]} beta target type`} value={kind}
                      onChange={(event) => setTargetType((old) => ({ ...old, [key]: event.target.value as 'team' | 'account' }))}>
                      <option value="team">Team</option><option value="account">Account</option>
                    </SelectInput>
                    <TextInput
                      aria-label={`${FEATURE_CONTROL_LABELS[key]} beta target ID`}
                      list={kind === 'team' ? 'feature-beta-teams' : undefined}
                      placeholder={kind === 'team' ? 'Team ID' : 'Coach account ID'}
                      value={targetId[key] ?? ''}
                      onChange={(event) => setTargetId((old) => ({ ...old, [key]: event.target.value }))}
                    />
                    <BubbleButton size="sm" tone="grape" disabled={!targetId[key]?.trim() || busy === `grant-${key}`}
                      onClick={() => void run(`grant-${key}`, async () => {
                        const id = targetId[key]!.trim()
                        await addGrant({ data: { key, teamId: kind === 'team' ? id : null, userId: kind === 'account' ? id : null } })
                        setTargetId((old) => ({ ...old, [key]: '' }))
                      }, 'Beta access added')}>Add beta</BubbleButton>
                  </div>
                  {featureGrants.length ? featureGrants.map((grant) => (
                    <div key={grant.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-background/50 p-2">
                      <Pill tone="grape">{grant.team_id ? 'Team' : 'Account'}</Pill>
                      <span className="min-w-0 flex-1 break-all rounded-lg bg-surface px-2 py-1 text-xs font-semibold text-foreground">{grant.team_id ?? grant.user_id}</span>
                      <BubbleButton size="sm" tone="ghost" disabled={busy === grant.id}
                        onClick={() => void run(grant.id, () => removeGrant({ data: { grantId: grant.id } }), 'Beta access removed')}>Remove</BubbleButton>
                    </div>
                  )) : <Note>No beta grants yet — nobody can use this enhancement.</Note>}
                </div>
              ) : null}
            </section>
          )
        })}
      </div>
      <datalist id="feature-beta-teams">
        {(teams.data ?? []).map((team) => <option key={team.id} value={team.id}>{team.name} · {team.season}</option>)}
      </datalist>

      <details className="rounded-2xl border border-border bg-surface-2/40 p-3">
        <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-foreground">Recent audit history ({admin.data?.audit.length ?? 0})</summary>
        <div className="flex flex-col gap-2 pt-2">
          {(admin.data?.audit ?? []).map((row) => (
            <div key={row.id} className="flex flex-wrap gap-2 rounded-xl bg-background/50 p-2 text-xs">
              <Pill tone="muted">{row.feature_key}</Pill><Pill>{row.action}</Pill>
              {row.status ? <Pill tone="grape">{row.status}</Pill> : null}
              <Pill tone="muted">{new Date(row.created_at).toLocaleString()}</Pill>
            </div>
          ))}
          {!admin.data?.audit.length ? <Note>No changes recorded yet.</Note> : null}
        </div>
      </details>
    </Panel>
  )
}
