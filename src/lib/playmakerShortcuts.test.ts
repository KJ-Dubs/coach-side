import { beforeEach, describe, expect, it } from 'vitest'
import { applyCustomAlignment, applyFormation, duplicateSequence, mirrorPlayFrames } from './playmakerShortcuts'
import type { PlayAction, PlayFrame, PlayToken } from './types'

const tokens: PlayToken[] = [
  { id: 'o1', label: '1', x: 0.5, y: 0.5, ball: true, team: 'offense' },
  { id: 'o2', label: '2', x: 0.6, y: 0.2, ball: false, team: 'offense' },
  { id: 'o3', label: '3', x: 0.6, y: 0.8, ball: false, team: 'offense' },
  { id: 'o4', label: '4', x: 0.7, y: 0.3, ball: false, team: 'offense' },
  { id: 'o5', label: '5', x: 0.7, y: 0.7, ball: false, team: 'offense' },
  { id: 'd1', label: '1', x: 0.6, y: 0.5, ball: false, team: 'defense' },
]
const action = (patch: Partial<PlayAction> = {}): PlayAction => ({
  id: 'action-1', type: 'cut', seq: 2, actor: 'o2', target: 'o3', transfersBall: false,
  points: [{ x: 0.6, y: 0.2 }, { x: 0.8, y: 0.4 }], ...patch,
})
const frame = (actions: PlayAction[]): PlayFrame => ({ id: 'f1', play_id: 'p1', idx: 0, tokens, actions, note: 'setup' })
let id = 0
const newId = () => `new-${++id}`
beforeEach(() => { id = 0 })

describe('Playmaker formations and alignments', () => {
  it('applies 5 Out without replacing token IDs, ball ownership, numbering or defense', () => {
    const result = applyFormation(tokens, '5out')
    expect(result.map((token) => token.id)).toEqual(tokens.map((token) => token.id))
    expect(result.find((token) => token.id === 'o1')?.ball).toBe(true)
    expect(result.find((token) => token.id === 'o2')).toMatchObject({ x: 0.64, y: 0.12, label: '2' })
    expect(result.find((token) => token.id === 'd1')).toEqual(tokens[5])
  })

  it('supports Horns, Box, Stack and 4 Out 1 In with five valid offensive positions', () => {
    for (const preset of ['horns', 'box', 'stack', '4out'] as const) {
      const offense = applyFormation(tokens, preset).filter((token) => token.team === 'offense')
      expect(offense).toHaveLength(5)
      expect(offense.every((token) => token.x >= 0 && token.x <= 1 && token.y >= 0 && token.y <= 1)).toBe(true)
    }
  })

  it('reuses saved custom coordinates while preserving current token identity', () => {
    const saved = tokens.map((token) => ({ ...token, x: 0.9, y: 0.1 }))
    const result = applyCustomAlignment(tokens, saved)
    expect(result[0]).toMatchObject({ id: 'o1', x: 0.9, y: 0.1, ball: true })
    expect(result[5]).toMatchObject({ id: 'd1', team: 'defense', x: 0.9, y: 0.1 })
  })
})

describe('whole-play tactical mirror', () => {
  it('mirrors every token and action point across frames and options without changing links or numbering', () => {
    const original = [frame([
      action(),
      action({ id: 'option-action', option: { group: 'g1', key: 'a', label: 'Option A', branchSeq: 1 } }),
    ])]
    const mirrored = mirrorPlayFrames(original)
    expect(mirrored[0]?.tokens[0]).toMatchObject({ id: 'o1', x: 0.5, y: 0.5, ball: true })
    expect(mirrored[0]?.actions[0]).toMatchObject({ id: 'action-1', actor: 'o2', target: 'o3', seq: 2 })
    expect(mirrored[0]?.actions[0]?.points).toEqual([{ x: 0.6, y: 0.8 }, { x: 0.8, y: 0.6 }])
    expect(mirrored[0]?.actions[1]?.option).toEqual(original[0]?.actions[1]?.option)
    expect(mirrorPlayFrames(mirrored)).toEqual(original)
  })
})

describe('sequence duplication', () => {
  it('duplicates a main sequence with fresh IDs and shifts later actions without changing their branch anchors', () => {
    const source = frame([
      action({ seq: 1 }),
      action({ id: 'later', seq: 2 }),
      action({ id: 'option', seq: 3, option: { group: 'g', key: 'a', label: 'A', branchSeq: 1 } }),
    ])
    const result = duplicateSequence(source, 1, undefined, newId)!
    const copied = result.frame.actions.find((item) => item.id === 'new-1')!
    expect(copied).toMatchObject({ seq: 2, actor: 'o2' })
    expect(copied.points).not.toBe(source.actions[0]?.points)
    expect(result.frame.actions.find((item) => item.id === 'later')?.seq).toBe(3)
    expect(result.frame.actions.find((item) => item.id === 'option')).toMatchObject({ seq: 4, option: { group: 'g', key: 'a', branchSeq: 1 } })
  })

  it('duplicates only the selected option sequence and leaves its sibling untouched', () => {
    const source = frame([
      action({ id: 'a1', seq: 2, option: { group: 'g', key: 'a', label: 'A', branchSeq: 1 } }),
      action({ id: 'a2', seq: 3, option: { group: 'g', key: 'a', label: 'A', branchSeq: 2 } }),
      action({ id: 'b1', seq: 2, option: { group: 'g', key: 'b', label: 'B', branchSeq: 1 } }),
    ])
    const result = duplicateSequence(source, 2, { group: 'g', key: 'a' }, newId)!
    expect(result.frame.actions.find((item) => item.id === 'new-1')).toMatchObject({ seq: 3, option: { key: 'a', branchSeq: 2 } })
    expect(result.frame.actions.find((item) => item.id === 'a2')).toMatchObject({ seq: 4, option: { branchSeq: 3 } })
    expect(result.frame.actions.find((item) => item.id === 'b1')).toEqual(source.actions[2])
  })

  it('refuses to duplicate an empty sequence', () => {
    expect(duplicateSequence(frame([]), 1, undefined, newId)).toBeNull()
  })
})
