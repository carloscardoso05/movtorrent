import { buildPieceGroups } from '../format'

interface PieceGridProps {
  pieceCount: number
  verified: ReadonlySet<number>
}

export function PieceGrid({ pieceCount, verified }: PieceGridProps) {
  const groups = buildPieceGroups(pieceCount, verified)
  const verifiedCount = groups.reduce((sum, group) => sum + group.done, 0)

  if (pieceCount === 0) {
    return (
      <div className="piece-grid piece-grid--waiting" role="status">
        <span className="spinner" aria-hidden="true" />
        Aguardando os metadados do arquivo…
      </div>
    )
  }

  return (
    <div className="piece-block">
      <div className="piece-head">
        <span className="piece-title">Mapa de peças</span>
        <span className="piece-count">
          {verifiedCount} / {pieceCount}
        </span>
      </div>
      <div
        className="piece-grid"
        role="img"
        aria-label={`${verifiedCount} de ${pieceCount} peças verificadas`}
      >
        {groups.map((group) => {
          const label =
            group.from === group.to
              ? `Peça ${group.from + 1}: ${group.state === 'done' ? 'recebida' : 'faltando'}`
              : `Peças ${group.from + 1}–${group.to + 1}: ${group.done} de ${group.total} recebidas`
          return (
            <span
              key={group.from}
              className={`piece piece--${group.state}`}
              title={label}
              aria-hidden="true"
            />
          )
        })}
      </div>
      <div className="piece-legend" aria-hidden="true">
        <span className="legend-item"><span className="legend-dot legend-dot--done" /> recebida</span>
        <span className="legend-item"><span className="legend-dot legend-dot--partial" /> baixando</span>
        <span className="legend-item"><span className="legend-dot legend-dot--missing" /> faltando</span>
      </div>
    </div>
  )
}
