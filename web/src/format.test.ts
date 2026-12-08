import { describe, expect, it } from 'vitest'
import {
  buildPieceGroups,
  defaultRoomName,
  formatBytes,
  formatDuration,
  formatPercent,
  formatSpeed,
  relativeTime,
} from './format'

describe('formatBytes', () => {
  it('formats zero and small values', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
  })
  it('formats megabytes and speed', () => {
    expect(formatBytes(8_699_617)).toBe('8.3 MB')
    expect(formatSpeed(2 * 1024 * 1024)).toBe('2.0 MB/s')
  })
})

describe('formatDuration', () => {
  it('handles unknown and short durations', () => {
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('—')
    expect(formatDuration(14_000)).toBe('14s')
    expect(formatDuration(125_000)).toBe('2min 05s')
  })
})

describe('formatPercent', () => {
  it('clamps and rounds', () => {
    expect(formatPercent(0.1234)).toBe('12.3%')
    expect(formatPercent(1.2)).toBe('100%')
    expect(formatPercent(-1)).toBe('0%')
  })
})

describe('relativeTime', () => {
  it('describes recent rooms', () => {
    const now = new Date('2026-01-01T12:00:30Z').getTime()
    expect(relativeTime('2026-01-01T12:00:25Z', now)).toBe('agora')
    expect(relativeTime('2026-01-01T12:00:10Z', now)).toBe('há 20s')
    expect(relativeTime('2026-01-01T11:58:00Z', now)).toBe('há 2min')
  })
})

describe('buildPieceGroups', () => {
  it('renders one group per piece when the count is small', () => {
    const groups = buildPieceGroups(4, new Set([0, 2]))
    expect(groups).toHaveLength(4)
    expect(groups[0].state).toBe('done')
    expect(groups[1].state).toBe('missing')
    expect(groups[2].state).toBe('done')
  })

  it('aggregates large torrents and marks partial groups', () => {
    const verified = new Set([0, 1, 2, 10])
    const groups = buildPieceGroups(100, verified, 10)
    expect(groups).toHaveLength(10)
    expect(groups[0]).toMatchObject({ from: 0, to: 9, total: 10, done: 3, state: 'partial' })
    expect(groups[1]).toMatchObject({ from: 10, to: 19, done: 1, state: 'partial' })
    expect(groups[9]).toMatchObject({ from: 90, to: 99, done: 0, state: 'missing' })
  })
})

describe('defaultRoomName', () => {
  it('cleans the file name', () => {
    expect(defaultRoomName('Seth-MacFarlane.mp4')).toBe('Seth-MacFarlane')
    expect(defaultRoomName('meu.filme.2026.mkv')).toBe('meu filme 2026')
  })
})
