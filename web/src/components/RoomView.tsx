import { useEffect, useState } from 'react'
import { formatBytes, formatDuration, formatPercent, formatSpeed } from '../format'
import type { AppConfig, PeerTraffic, Room, RoomSession, TorrentSnapshot } from '../types'
import { PieceGrid } from './PieceGrid'
import { PlayerDialog } from './PlayerDialog'
import { QRPanel } from './QRPanel'
import './RoomView.css'

interface RoomViewProps {
  config: AppConfig
  session: RoomSession
  snapshot: TorrentSnapshot
  verified: ReadonlySet<number>
  pieceOwners: ReadonlyMap<number, string>
  peers: PeerTraffic[]
  error: string | null
  rooms: Room[]
  connected: boolean
  onClose: () => Promise<void>
  onOpenPlayer: () => Promise<string | null>
  onDownload: () => Promise<void>
  onClearError: () => void
}

export function RoomView({
  config,
  session,
  snapshot,
  verified,
  pieceOwners,
  peers,
  error,
  rooms,
  connected,
  onClose,
  onOpenPlayer,
  onDownload,
  onClearError,
}: RoomViewProps) {
  const [showPlayer, setShowPlayer] = useState(false)
  const [playerSrc, setPlayerSrc] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  const { role, room } = session
  const canPlay = role === 'host' || snapshot.done || snapshot.progress >= 0.999
  const progress = role === 'host' ? 1 : snapshot.progress
  const pieceCount = snapshot.pieceCount || room.pieceCount
  const length = snapshot.length || room.size
  const isListed = rooms.some((item) => item.id === room.id)
  const hostGone = role === 'peer' && connected && !isListed
  const status = role === 'host' ? 'Semeando' : snapshot.done ? 'Semeando' : snapshot.ready ? 'Baixando' : 'Conectando'
  const statusClass = snapshot.done || role === 'host' ? 'is-seeding' : snapshot.ready ? 'is-downloading' : 'is-connecting'

  useEffect(() => {
    if (role !== 'host' && (snapshot.done || snapshot.progress >= 0.999)) return
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [role, snapshot.done, snapshot.progress])

  async function handleWatch() {
    const url = await onOpenPlayer()
    if (url) {
      setPlayerSrc(url)
      setShowPlayer(true)
    }
  }

  async function handleConfirmClose() {
    setClosing(true)
    await onClose()
  }

  return (
    <main className="room rv-room">
      <header className="room-top">
        <button
          className="back-button"
          type="button"
          onClick={() => setConfirming(true)}
          aria-label="Voltar para a lista de salas"
        >
          <span aria-hidden="true">←</span> Salas
        </button>
        <div className="room-identity">
          <span className={`room-status ${statusClass}`}>
            <span className="status-dot" aria-hidden="true" />
            {status}
          </span>
          <h1>{room.name}</h1>
          <p className="room-subtitle rv-file-line">
            {room.fileName} <span aria-hidden="true">·</span> {formatBytes(room.size)}{' '}
            <span aria-hidden="true">·</span> {pieceCount} peças
          </p>
        </div>
      </header>

      {error && (
        <div className="message message--error" role="alert">
          <span>{error}</span>
          <button className="text-button" type="button" onClick={onClearError}>
            fechar
          </button>
        </div>
      )}

      {hostGone && (
        <div className="message message--warning" role="status">
          <span>A sala saiu da lista. O host pode ter fechado a aba — o download continua enquanto houver pares.</span>
        </div>
      )}

      <div className="room-layout">
        <section className="progress-panel" aria-labelledby="progress-heading">
          <div className="progress-head rv-progress-head">
            <div>
              <h2 className="sr-only" id="progress-heading">
                Progresso da sala
              </h2>
              <div className="progress-percent" aria-live="polite">
                {formatPercent(progress)}
              </div>
            </div>
            <dl className="rv-traffic" aria-label="Tráfego atual">
              <div>
                <dt>Pares</dt>
                <dd>{snapshot.numPeers}</dd>
              </div>
              <div>
                <dt>Download</dt>
                <dd>{formatSpeed(snapshot.downloadSpeed)}</dd>
              </div>
              <div>
                <dt>Upload</dt>
                <dd>{formatSpeed(snapshot.uploadSpeed)}</dd>
              </div>
            </dl>
          </div>

          <div
            className={`progress-track${progress >= 1 ? ' is-done' : ''}`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            aria-label="Progresso do download"
          >
            <span style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }} />
          </div>

          <div className="progress-meta">
            <span>
              {role === 'host'
                ? `${formatBytes(length)} no ar`
                : `${formatBytes(snapshot.downloaded)} de ${formatBytes(length)}`}
            </span>
            <span>
              {role === 'host'
                ? 'semeando'
                : snapshot.done
                  ? 'download concluído'
                  : snapshot.ready
                    ? `${formatDuration(snapshot.timeRemaining)} restantes`
                    : 'conectando ao enxame…'}
            </span>
          </div>

          {role === 'peer' && !snapshot.ready && (
            <p className="waiting-line">
              <span className="spinner" aria-hidden="true" /> Procurando o host e os outros pares…
            </p>
          )}

          <PieceGrid pieceCount={pieceCount} verified={verified} owners={pieceOwners} peers={peers} />

          <div className="room-actions rv-actions">
            <button
              className="button button--primary button--large"
              type="button"
              onClick={handleWatch}
              disabled={!canPlay}
              title={canPlay ? 'Abrir o player' : 'Aguarde o download terminar'}
            >
              Assistir
            </button>
            <button
              className="button button--soft button--large"
              type="button"
              onClick={() => void onDownload()}
              disabled={!canPlay}
            >
              Salvar
            </button>
            <button className="button button--danger-ghost" type="button" onClick={() => setConfirming(true)}>
              {role === 'host' ? 'Encerrar sala' : 'Sair da sala'}
            </button>
          </div>
        </section>

        <div className="room-side rv-side">
          {role === 'host' && (
            <div className="rv-invite">
              <QRPanel url={config.lanURL} compact />
              <p className="side-note rv-side-note">Mantenha esta aba aberta.</p>
            </div>
          )}

          <section className="side-panel rv-stats-panel" aria-labelledby="stats-title">
            <h2 className="sr-only" id="stats-title">
              Estatísticas da sala
            </h2>
            <dl className="rv-stats">
              <div>
                <dt>Pares</dt>
                <dd>{snapshot.numPeers}</dd>
              </div>
              <div>
                <dt>Baixado</dt>
                <dd>{role === 'host' ? formatBytes(room.size) : formatBytes(snapshot.downloaded)}</dd>
              </div>
              <div>
                <dt>Enviado</dt>
                <dd>{formatBytes(snapshot.uploaded)}</dd>
              </div>
            </dl>
            {role === 'peer' && <p className="side-note rv-side-note">Deixe esta aba aberta para semear.</p>}
          </section>
        </div>
      </div>

      {showPlayer && playerSrc && (
        <PlayerDialog
          url={playerSrc}
          title={room.name}
          fileName={room.fileName}
          onClose={() => setShowPlayer(false)}
          onDownload={() => void onDownload()}
        />
      )}

      {confirming && (
        <div className="confirm-overlay" role="presentation" onMouseDown={() => setConfirming(false)}>
          <div
            className="confirm-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-copy"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id="confirm-title">{role === 'host' ? 'Encerrar a sala?' : 'Sair da sala?'}</h2>
            <p id="confirm-copy">
              {role === 'host'
                ? 'A sala sai da lista para novos dispositivos. Quem já está conectado pode continuar baixando entre si.'
                : 'O download parcial será descartado. Você pode entrar de novo enquanto a sala estiver no ar.'}
            </p>
            <div className="confirm-actions">
              <button
                className="button button--soft"
                type="button"
                autoFocus
                onClick={() => setConfirming(false)}
                disabled={closing}
              >
                Cancelar
              </button>
              <button
                className="button button--danger"
                type="button"
                onClick={() => void handleConfirmClose()}
                disabled={closing}
              >
                {closing ? 'Saindo…' : role === 'host' ? 'Encerrar' : 'Sair'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
