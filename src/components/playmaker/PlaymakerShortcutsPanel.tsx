import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BubbleButton, Label, Note, Panel, Pill, TextInput } from '@/components/Bubbles'
import { deletePlayAlignment, fetchPlayAlignments, savePlayAlignment } from '@/lib/playAlignments'
import {
  applyCustomAlignment,
  applyFormation,
  duplicateSequence,
  FORMATION_PRESETS,
  mirrorPlayFrames,
} from '@/lib/playmakerShortcuts'
import { uuid } from '@/lib/offline'
import type { PlayFrame } from '@/lib/types'

export function PlaymakerShortcutsPanel({
  frame,
  frames,
  branch,
  seq,
  onFrames,
  onPatchFrame,
  onDuplicated,
}: {
  frame: PlayFrame | undefined
  frames: PlayFrame[]
  branch: { group: string; key: string } | null
  seq: number
  onFrames: (frames: PlayFrame[]) => void
  onPatchFrame: (operation: (frame: PlayFrame) => PlayFrame) => void
  onDuplicated: (seq: number) => void
}) {
  const qc = useQueryClient()
  const alignments = useQuery({ queryKey: ['coach-play-alignments'], queryFn: fetchPlayAlignments })
  const [name, setName] = useState('')
  const hasActions = !!frame?.actions.length
  const save = useMutation({
    mutationFn: () => savePlayAlignment(name, frame?.tokens ?? []),
    onSuccess: () => {
      setName('')
      void qc.invalidateQueries({ queryKey: ['coach-play-alignments'] })
      toast.success('Custom alignment saved to your account')
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const remove = useMutation({
    mutationFn: deletePlayAlignment,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['coach-play-alignments'] }),
    onError: (error: Error) => toast.error(error.message),
  })

  return (
    <Panel className="flex flex-col gap-3" aria-label="Playmaker shortcuts">
      <div className="flex flex-wrap items-center gap-2"><Label>Playmaker shortcuts</Label><Pill tone="grape">Beta enhancement</Pill></div>
      <div className="flex flex-wrap gap-2">
        <Label>Starting formation</Label>
        {FORMATION_PRESETS.map((preset) => (
          <BubbleButton key={preset.key} size="sm" tone="neutral" disabled={!frame || hasActions}
            onClick={() => frame && onPatchFrame((current) => ({ ...current, tokens: applyFormation(current.tokens, preset.key) }))}>
            {preset.label}
          </BubbleButton>
        ))}
      </div>
      {hasActions ? <Note>Formations and custom alignments are available before drawing actions, so existing action paths cannot be stranded.</Note> : null}

      <div className="grid gap-2 border-t border-border pt-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <TextInput aria-label="Custom alignment name" placeholder="Name this alignment…" value={name} maxLength={60}
          onChange={(event) => setName(event.target.value)} />
        <BubbleButton size="sm" tone="grape" disabled={!frame || hasActions || !name.trim() || save.isPending}
          onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Save current alignment'}</BubbleButton>
      </div>
      {(alignments.data ?? []).map((alignment) => (
        <div key={alignment.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2/60 p-2">
          <Pill tone="muted">{alignment.name}</Pill>
          <BubbleButton size="sm" tone="neutral" disabled={hasActions}
            onClick={() => onPatchFrame((current) => ({ ...current, tokens: applyCustomAlignment(current.tokens, alignment.tokens) }))}>Apply</BubbleButton>
          <BubbleButton size="sm" tone="ghost" disabled={remove.isPending}
            onClick={() => { if (window.confirm(`Delete saved alignment “${alignment.name}”? Existing plays stay unchanged.`)) remove.mutate(alignment.id) }}>Delete</BubbleButton>
        </div>
      ))}

      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <BubbleButton size="sm" tone="grape" disabled={!frames.length} onClick={() => {
          onFrames(mirrorPlayFrames(frames))
          toast.success('Mirrored every token, action and option to the other wing')
        }}>Mirror entire play</BubbleButton>
        <BubbleButton size="sm" tone="neutral" disabled={!frame} onClick={() => {
          if (!frame) return
          const result = duplicateSequence(frame, seq, branch ?? undefined, uuid)
          if (!result) {
            toast.info('Draw an action in this sequence before duplicating it')
            return
          }
          onPatchFrame(() => result.frame)
          onDuplicated(result.seq)
          toast.success(`Duplicated as sequence ${result.seq}`)
        }}>Duplicate sequence</BubbleButton>
      </div>
      <Note>Mirror keeps the same attack basket and preserves action numbers, OPTION branches, token links and ball ownership.</Note>

      <label className="flex flex-col gap-1 text-xs font-bold text-muted-foreground">
        Setup / frame notes
        <textarea
          aria-label="Setup and frame notes"
          className="min-h-20 rounded-2xl border border-input bg-surface-2/70 px-3 py-2 text-sm font-semibold text-foreground outline-none focus:border-grape"
          placeholder="Coaching cues for this setup…"
          maxLength={1000}
          value={frame?.note ?? ''}
          onChange={(event) => onPatchFrame((current) => ({ ...current, note: event.target.value || null }))}
        />
      </label>
      <Note>OPTION names and conditions remain in the existing OPTION menu.</Note>
    </Panel>
  )
}
