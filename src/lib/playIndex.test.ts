import { describe, expect, it } from 'vitest'
import { suggestFromFrames } from './playIndex'
import type { PlayFrame } from './types'

function shotFrame(x: number, y: number): PlayFrame[] {
  return [{
    id: 'f1', play_id: 'p1', idx: 0, tokens: [], note: null,
    actions: [{ id: 'shot', type: 'shot', seq: 1, points: [{ x, y }] }],
  }]
}

describe('frame indexing suggestions', () => {
  it('gives equivalent shot outcomes for logically mirrored left and right attacks', () => {
    const right = suggestFromFrames(shotFrame(0.7, 0.5), 'right')
    const left = suggestFromFrames(shotFrame(0.3, 0.5), 'left')
    expect(left.outcomes).toEqual(right.outcomes)
    expect(left.outcomes).toEqual(['3-point look'])
  })
})
