import { isOptionMarker } from './playAnimation'
import { insertSequenceAfter } from './playOptions'
import type { PlayAction, PlayFrame, PlayToken } from './types'

export const FORMATION_PRESETS = [
  { key: '5out', label: '5 Out' },
  { key: '4out', label: '4 Out 1 In' },
  { key: 'horns', label: 'Horns' },
  { key: 'box', label: 'Box' },
  { key: 'stack', label: 'Stack' },
] as const

export type FormationPreset = (typeof FORMATION_PRESETS)[number]['key']
export type AlignmentToken = Pick<PlayToken, 'label' | 'x' | 'y' | 'ball' | 'team'>
type Position = Pick<PlayToken, 'x' | 'y'>

/** Logical full-court positions attacking right; camera/attack flip stays separate. */
const FORMATIONS: Record<FormationPreset, readonly Position[]> = {
  '5out': [
    { x: 0.56, y: 0.5 }, { x: 0.64, y: 0.12 }, { x: 0.64, y: 0.88 },
    { x: 0.77, y: 0.28 }, { x: 0.77, y: 0.72 },
  ],
  '4out': [
    { x: 0.56, y: 0.5 }, { x: 0.65, y: 0.12 }, { x: 0.65, y: 0.88 },
    { x: 0.78, y: 0.28 }, { x: 0.84, y: 0.5 },
  ],
  horns: [
    { x: 0.56, y: 0.5 }, { x: 0.72, y: 0.1 }, { x: 0.72, y: 0.9 },
    { x: 0.72, y: 0.36 }, { x: 0.72, y: 0.64 },
  ],
  box: [
    { x: 0.56, y: 0.5 }, { x: 0.7, y: 0.32 }, { x: 0.7, y: 0.68 },
    { x: 0.83, y: 0.32 }, { x: 0.83, y: 0.68 },
  ],
  stack: [
    { x: 0.56, y: 0.5 }, { x: 0.76, y: 0.36 }, { x: 0.76, y: 0.46 },
    { x: 0.76, y: 0.56 }, { x: 0.76, y: 0.66 },
  ],
}

export function applyFormation(tokens: PlayToken[], preset: FormationPreset): PlayToken[] {
  let offenseIndex = 0
  return tokens.map((token) => {
    if ((token.team ?? 'offense') !== 'offense') return { ...token }
    const position = FORMATIONS[preset][offenseIndex]
    offenseIndex += 1
    return position ? { ...token, ...position } : { ...token }
  })
}

const safeCoordinate = (value: number) => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5

/** Apply a saved alignment without replacing token identities or action links. */
export function applyCustomAlignment(tokens: PlayToken[], saved: readonly AlignmentToken[]): PlayToken[] {
  const used = new Set<number>()
  return tokens.map((token) => {
    const team = token.team ?? 'offense'
    let index = saved.findIndex((candidate, i) =>
      !used.has(i) && (candidate.team ?? 'offense') === team && candidate.label === token.label,
    )
    if (index < 0) index = saved.findIndex((candidate, i) => !used.has(i) && (candidate.team ?? 'offense') === team)
    if (index < 0) return { ...token }
    used.add(index)
    const match = saved[index]!
    return {
      ...token,
      x: safeCoordinate(match.x),
      y: safeCoordinate(match.y),
      ball: (match.team ?? 'offense') === 'offense' ? match.ball : token.ball,
    }
  })
}

/** Same-basket tactical mirror. Attack basket, numbering, branches and possession stay unchanged. */
export function mirrorPlayFrames(frames: PlayFrame[]): PlayFrame[] {
  const mirror = <T extends { x: number; y: number }>(point: T): T => ({
    ...point,
    y: Number((1 - point.y).toFixed(12)),
  })
  return frames.map((frame) => ({
    ...frame,
    tokens: frame.tokens.map(mirror),
    actions: frame.actions.map((action) => ({
      ...action,
      points: action.points.map(mirror),
      ...(action.option ? { option: { ...action.option } } : {}),
    })),
  }))
}

function cloneAction(action: PlayAction, seq: number, newId: () => string): PlayAction {
  return {
    ...action,
    id: newId(),
    seq,
    points: action.points.map((point) => ({ ...point })),
    ...(action.option ? {
      option: {
        ...action.option,
        ...(action.option.branchSeq !== undefined ? { branchSeq: action.option.branchSeq + 1 } : {}),
      },
    } : {}),
  }
}

/** Duplicate one real sequence in its current main/option context, leaving siblings untouched. */
export function duplicateSequence(
  frame: PlayFrame,
  seq: number,
  branch: { group: string; key: string } | undefined,
  newId: () => string,
): { frame: PlayFrame; seq: number } | null {
  const source = frame.actions.filter((action) => {
    if (action.seq !== seq || isOptionMarker(action)) return false
    return branch
      ? action.option?.group === branch.group && action.option.key === branch.key
      : !action.option
  })
  if (!source.length) return null
  const shifted = insertSequenceAfter(frame, seq, branch)
  const copies = source.map((action) => cloneAction(action, seq + 1, newId))
  return { frame: { ...shifted, actions: [...shifted.actions, ...copies] }, seq: seq + 1 }
}
