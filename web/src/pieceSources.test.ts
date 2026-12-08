import { describe, expect, it } from 'vitest'
import {
  PEER_SOURCE_COLORS,
  countSources,
  dominantSource,
  localSourceColor,
  sourceColor,
  sourceLabel,
  unknownSourceColor,
} from './pieceSources'
import type { PeerTraffic } from './types'

const peers: PeerTraffic[] = [
  { id: 'peer-a', label: 'Par 1' },
  { id: 'peer-b', label: 'Par 2' },
  { id: 'peer-c', label: 'Par 3' },
]

describe('sourceColor', () => {
  it('assigns stable colors by peer position', () => {
    expect(sourceColor('peer-a', peers)).toBe(PEER_SOURCE_COLORS[0])
    expect(sourceColor('peer-b', peers)).toBe(PEER_SOURCE_COLORS[1])
    expect(sourceColor('peer-a', peers)).toBe(sourceColor('peer-a', peers))
  })

  it('uses dedicated colors for local and unknown sources', () => {
    expect(sourceColor('local', peers)).toBe(localSourceColor)
    expect(sourceColor('unknown', peers)).toBe(unknownSourceColor)
    expect(localSourceColor).not.toBe(unknownSourceColor)
  })

  it('wraps the palette for peers beyond its length', () => {
    const manyPeers = Array.from({ length: PEER_SOURCE_COLORS.length + 1 }, (_, index) => ({
      id: `peer-${index}`,
      label: `Par ${index + 1}`,
    }))
    expect(sourceColor('peer-0', manyPeers)).toBe(PEER_SOURCE_COLORS[0])
    expect(sourceColor(`peer-${PEER_SOURCE_COLORS.length}`, manyPeers)).toBe(
      PEER_SOURCE_COLORS[0],
    )
  })

  it('falls back to unknown for a peer that is no longer listed', () => {
    expect(sourceColor('peer-gone', peers)).toBe(unknownSourceColor)
  })
})

describe('sourceLabel', () => {
  it('labels local, peer and unknown sources', () => {
    expect(sourceLabel('local', peers)).toBe('Neste dispositivo')
    expect(sourceLabel('peer-b', peers)).toBe('Par 2')
    expect(sourceLabel('unknown', peers)).toBe('Origem desconhecida')
  })

  it('falls back to the peer position when the label is empty', () => {
    const unlabeled: PeerTraffic[] = [{ id: 'peer-x', label: '' }]
    expect(sourceLabel('peer-x', unlabeled)).toBe('Par 1')
  })
})

describe('countSources', () => {
  it('counts only verified pieces and includes unknown origins', () => {
    const owners = new Map<number, string>([
      [0, 'local'],
      [1, 'peer-a'],
      [2, 'peer-a'],
      [3, 'peer-b'],
    ])
    const verified = new Set([0, 1, 2, 4])

    expect(Object.fromEntries(countSources(owners, verified))).toEqual({
      local: 1,
      'peer-a': 2,
      unknown: 1,
    })
  })
})

describe('dominantSource', () => {
  it('picks the source with the most verified pieces in a group', () => {
    const owners = new Map<number, string>([
      [0, 'local'],
      [1, 'peer-a'],
      [2, 'peer-b'],
      [3, 'peer-b'],
    ])
    const verified = new Set([0, 1, 2, 3])

    expect(dominantSource([0, 1, 2, 3], owners, verified)).toBe('peer-b')
  })

  it('ignores unverified pieces and breaks ties by first appearance', () => {
    const owners = new Map<number, string>([
      [0, 'peer-a'],
      [1, 'peer-b'],
      [2, 'peer-b'],
    ])
    const verified = new Set([0, 1])

    expect(dominantSource([0, 1, 2], owners, verified)).toBe('peer-a')
  })

  it('returns null when the group has no verified pieces', () => {
    const owners = new Map<number, string>([[0, 'peer-a']])
    expect(dominantSource([0, 1], owners, new Set())).toBeNull()
  })
})
