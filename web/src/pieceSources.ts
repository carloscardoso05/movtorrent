import type { PeerTraffic } from './types'

/**
 * Peer colors are assigned by the peer's position in the live peer list. The
 * palette is intentionally bright enough to stand out against --bg-deep.
 */
export const PEER_SOURCE_COLORS = [
  '#6fb8ff',
  '#b58cff',
  '#5ad8b0',
  '#ff8a72',
  '#f291d8',
  '#b8dc5f',
  '#59d4e8',
  '#d98cff',
  '#8fa7ff',
  '#6fe39a',
] as const

export const localSourceColor = '#f4d9a6'
export const unknownSourceColor = '#7c8794'

function peerIndex(sourceId: string, peers: readonly PeerTraffic[]): number {
  return peers.findIndex((peer) => peer.id === sourceId)
}

export function sourceColor(sourceId: string, peers: readonly PeerTraffic[]): string {
  if (sourceId === 'local') return localSourceColor
  if (sourceId === 'unknown') return unknownSourceColor

  const index = peerIndex(sourceId, peers)
  if (index < 0) return unknownSourceColor
  return PEER_SOURCE_COLORS[index % PEER_SOURCE_COLORS.length]
}

export function sourceLabel(sourceId: string, peers: readonly PeerTraffic[]): string {
  if (sourceId === 'local') return 'Neste dispositivo'
  if (sourceId === 'unknown') return 'Origem desconhecida'

  const index = peerIndex(sourceId, peers)
  if (index < 0) return 'Origem desconhecida'
  return peers[index].label || `Par ${index + 1}`
}

/**
 * Counts the verified pieces received from each source. A verified piece
 * without an owner entry is treated as unknown instead of disappearing from
 * the legend.
 */
export function countSources(
  owners: ReadonlyMap<number, string>,
  verified: ReadonlySet<number>,
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const index of verified) {
    const source = owners.get(index) ?? 'unknown'
    counts.set(source, (counts.get(source) ?? 0) + 1)
  }
  return counts
}

/**
 * Returns the source that owns the largest number of verified pieces in the
 * given range. Ties keep the source seen first, which makes the result stable
 * for the same piece order. Returns null when none of the pieces is verified.
 */
export function dominantSource(
  indices: Iterable<number>,
  owners: ReadonlyMap<number, string>,
  verified: ReadonlySet<number>,
): string | null {
  const counts = new Map<string, number>()
  for (const index of indices) {
    if (!verified.has(index)) continue
    const source = owners.get(index) ?? 'unknown'
    counts.set(source, (counts.get(source) ?? 0) + 1)
  }

  let dominant: string | null = null
  let bestCount = 0
  for (const [source, count] of counts) {
    if (count > bestCount) {
      dominant = source
      bestCount = count
    }
  }
  return dominant
}
