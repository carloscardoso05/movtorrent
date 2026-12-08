export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exp
  const digits = exp === 0 ? 0 : decimals
  return `${value.toFixed(digits)} ${units[exp]}`
}

export function formatSpeed(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—'
  const total = Math.round(ms / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}min`
  if (minutes > 0) return `${minutes}min ${String(seconds).padStart(2, '0')}s`
  return `${seconds}s`
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '0%'
  const pct = Math.min(100, Math.max(0, value * 100))
  const digits = pct === 0 || pct === 100 ? 0 : 1
  return `${pct.toFixed(digits)}%`
}

export function relativeTime(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime()
  if (!Number.isFinite(then)) return ''
  const seconds = Math.max(0, Math.round((now - then) / 1000))
  if (seconds < 10) return 'agora'
  if (seconds < 60) return `há ${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `há ${minutes}min`
  const hours = Math.floor(minutes / 60)
  return `há ${hours}h`
}

export interface PieceGroup {
  from: number
  to: number
  total: number
  done: number
  state: 'done' | 'partial' | 'missing'
}

/**
 * The visual grid has a fixed budget of cells. For a 50 MB file with 256 KiB
 * pieces we render one cell per piece; for very large torrents we aggregate
 * several pieces into one cell without lying about completion.
 */
export function buildPieceGroups(
  pieceCount: number,
  verified: ReadonlySet<number>,
  maxCells = 240,
): PieceGroup[] {
  if (pieceCount <= 0) return []
  const groupSize = Math.max(1, Math.ceil(pieceCount / maxCells))
  const groups: PieceGroup[] = []
  for (let from = 0; from < pieceCount; from += groupSize) {
    const to = Math.min(pieceCount - 1, from + groupSize - 1)
    const total = to - from + 1
    let done = 0
    for (let i = from; i <= to; i++) {
      if (verified.has(i)) done++
    }
    groups.push({
      from,
      to,
      total,
      done,
      state: done === total ? 'done' : done > 0 ? 'partial' : 'missing',
    })
  }
  return groups
}

export function defaultRoomName(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[^.]+$/, '')
  return withoutExtension.replace(/[._]+/g, ' ').trim() || 'Nova sala'
}
