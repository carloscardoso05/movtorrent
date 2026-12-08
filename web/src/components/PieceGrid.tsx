import { buildPieceGroups, type PieceGroup } from '../format'
import {
  countSources,
  dominantSource,
  sourceColor,
  sourceLabel,
} from '../pieceSources'
import type { PeerTraffic } from '../types'
import './PieceGrid.css'

const MAX_CELLS = 400

interface PieceGridProps {
  pieceCount: number
  verified: ReadonlySet<number>
  owners: ReadonlyMap<number, string>
  peers: PeerTraffic[]
}

interface LegendSource {
  id: string
  count: number
}

function pieceRange(from: number, to: number): number[] {
  const indices: number[] = []
  for (let index = from; index <= to; index += 1) indices.push(index)
  return indices
}

function pieceCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'peça' : 'peças'}`
}

function legendSources(
  counts: ReadonlyMap<string, number>,
  peers: readonly PeerTraffic[],
): LegendSource[] {
  const entries: LegendSource[] = []
  const seen = new Set<string>()
  const orderedIds = ['local', ...peers.map((peer) => peer.id), 'unknown']

  for (const id of orderedIds) {
    if (seen.has(id)) continue
    seen.add(id)
    const count = counts.get(id) ?? 0
    if (count > 0) entries.push({ id, count })
  }

  for (const [id, count] of counts) {
    if (count > 0 && !seen.has(id)) entries.push({ id, count })
  }

  return entries
}

function cellTooltip(
  group: PieceGroup,
  source: string | null,
  peers: readonly PeerTraffic[],
): string {
  const prefix =
    group.from === group.to
      ? `Peça ${group.from + 1}`
      : `Peças ${group.from + 1}–${group.to + 1}`

  if (group.state === 'missing') return `${prefix} · faltando`

  const majority = group.from === group.to ? '' : 'maioria '
  return `${prefix} · ${majority}${sourceLabel(source ?? 'unknown', peers)}`
}

export function PieceGrid({ pieceCount, verified, owners, peers }: PieceGridProps) {
  if (pieceCount === 0) {
    return (
      <div className="piece-grid piece-grid--waiting" role="status">
        <span className="spinner" aria-hidden="true" />
        Aguardando os metadados do arquivo…
      </div>
    )
  }

  const groups = buildPieceGroups(pieceCount, verified, MAX_CELLS)
  const verifiedCount = groups.reduce((sum, group) => sum + group.done, 0)
  const missingCount = Math.max(0, pieceCount - verifiedCount)
  const counts = countSources(owners, verified)
  const sources = legendSources(counts, peers)

  const sourceSummary =
    sources.length > 0
      ? sources
          .map(({ id, count }) => `${sourceLabel(id, peers)}: ${pieceCountLabel(count)}`)
          .join('; ')
      : 'nenhuma peça recebida'
  const missingSummary =
    missingCount > 0 ? `${pieceCountLabel(missingCount)} faltando` : 'nenhuma peça faltando'
  const ariaLabel = `Mapa de peças: ${verifiedCount} de ${pieceCount} verificadas. Fontes: ${sourceSummary}. ${missingSummary}.`

  return (
    <div className="piece-block">
      <div className="piece-head">
        <span className="piece-title">Mapa de peças por fonte</span>
        <span className="piece-count">
          {verifiedCount} / {pieceCount}
        </span>
      </div>

      <div className="piece-grid" role="img" aria-label={ariaLabel}>
        {groups.map((group) => {
          const indices = group.state === 'missing' ? [] : pieceRange(group.from, group.to)
          const source =
            group.state === 'missing' ? null : dominantSource(indices, owners, verified)
          const tooltip = cellTooltip(group, source, peers)
          const className =
            group.state === 'missing'
              ? 'piece piece--missing'
              : group.state === 'partial'
                ? 'piece piece--source piece--source-partial'
                : 'piece piece--source'

          return (
            <span
              key={group.from}
              className={className}
              style={source ? { backgroundColor: sourceColor(source, peers) } : undefined}
              title={tooltip}
              aria-hidden="true"
            />
          )
        })}
      </div>

      <ul className="piece-source-legend" aria-label="Legenda das fontes das peças">
        {sources.map(({ id, count }) => (
          <li className="piece-source-item" key={id}>
            <span
              className="piece-source-dot"
              style={{ backgroundColor: sourceColor(id, peers) }}
              aria-hidden="true"
            />
            <span className="piece-source-name">{sourceLabel(id, peers)}</span>
            <span className="piece-source-count">{pieceCountLabel(count)}</span>
          </li>
        ))}
        <li className="piece-source-item piece-source-item--missing">
          <span className="piece-source-dot piece-source-dot--missing" aria-hidden="true" />
          <span className="piece-source-name">faltando</span>
          {missingCount > 0 && (
            <span className="piece-source-count">{pieceCountLabel(missingCount)}</span>
          )}
        </li>
      </ul>
    </div>
  )
}
