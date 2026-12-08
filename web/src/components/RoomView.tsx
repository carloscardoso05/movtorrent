import { useEffect, useState } from 'react'
import { formatBytes, formatDuration, formatPercent, formatSpeed } from '../format'
import type { ActivityItem, AppConfig, Room, RoomSession, TorrentSnapshot } from '../types'
import { PieceGrid } from './PieceGrid'
import { PlayerDialog } from './PlayerDialog'
import { QRPanel } from './QRPanel'

interface RoomViewProps {
  config: AppConfig
  session: RoomSession
  snapshot: TorrentSnapshot
  verified: ReadonlySet<number>
  events: ActivityItem[]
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
  events,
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
  const sharing = role === 'host' || snapshot.done || snapshot.uploaded > 64 * 1024
  const status = role === 'host' ? 'Semeando' : snapshot.done ? 'Semeando' : snapshot.ready ? 'Baixando' : 'Conectando'
  const statusClass = snapshot.done || role === 'host' ? 'is-seeding' : snapshot.ready ? 'is-downloading' : 'is-connecting'
  const ratioText =
    Number.isFinite(snapshot.ratio) && snapshot.ratio > 0 && snapshot.ratio < 100 ? snapshot.ratio.toFixed(2) : '—'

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
    <main className="room">
      <div className="room-top">
        <button className="back-button" type="button" onClick={() => setConfirming(true)}>
          <span aria-hidden="true">←</span> Salas
        </button>
        <div className="room-identity">
          <span className={`room-status ${statusClass}`}>
            <span className="status-dot" aria-hidden="true" />
            {status}
          </span>
          <h1>{room.name}</h1>
          <p className="room-subtitle">
            {room.fileName} <span aria-hidden="true">·</span> {formatBytes(room.size)}{' '}
            <span aria-hidden="true">·</span> {pieceCount} peças <span aria-hidden="true">·</span> por {room.hostName}
          </p>
        </div>
      </div>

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
          <div className="progress-head">
            <div>
              <p className="section-kicker" id="progress-heading">
                {role === 'host' ? 'Sessão aberta' : 'Nesta sessão'}
              </p>
              <div className="progress-percent" aria-live="polite">
                {formatPercent(progress)}
              </div>
            </div>
            <div className={`sharing-badge${sharing ? ' is-active' : ''}`}>
              <span className="sharing-arrow" aria-hidden="true">↑</span>
              {role === 'host' ? 'semeando' : sharing ? 'compartilhando' : 'baixando'}
              <strong>{formatSpeed(snapshot.uploadSpeed)}</strong>
            </div>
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
                ? `${formatBytes(room.size)} no ar`
                : `${formatBytes(snapshot.downloaded)} de ${formatBytes(length)}`}
            </span>
            <span>
              {role === 'host'
                ? `${snapshot.numPeers} ${snapshot.numPeers === 1 ? 'par conectado' : 'pares conectados'}`
                : snapshot.done
                  ? 'download concluído'
                  : snapshot.ready
                    ? `${formatSpeed(snapshot.downloadSpeed)} · ${formatDuration(snapshot.timeRemaining)} restantes`
                    : 'conectando ao enxame…'}
            </span>
          </div>

          {role === 'peer' && !snapshot.ready && (
            <p className="waiting-line">
              <span className="spinner" aria-hidden="true" /> Procurando o host e os outros pares na rede. Mantenha esta
              aba aberta.
            </p>
          )}

          <PieceGrid pieceCount={pieceCount} verified={verified} />

          <div className="room-actions">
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

        <aside className="room-side">
          {role === 'host' && (
            <section className="host-invite">
              <QRPanel url={config.lanURL} compact />
              <p className="side-note">Mantenha esta aba aberta. Fechar a sala remove o anúncio para novos dispositivos.</p>
            </section>
          )}

          <section className="side-panel" aria-labelledby="stats-title">
            <div className="side-heading">
              <h2 id="stats-title">Nesta sala</h2>
              <span className="side-live">{role === 'host' ? 'você é o host' : 'você entrou'}</span>
            </div>
            <div className="stats">
              <div className="stat">
                <span>Pares</span>
                <strong>{snapshot.numPeers}</strong>
              </div>
              <div className="stat">
                <span>Download</span>
                <strong>{formatSpeed(snapshot.downloadSpeed)}</strong>
              </div>
              <div className="stat">
                <span>Upload</span>
                <strong>{formatSpeed(snapshot.uploadSpeed)}</strong>
              </div>
              <div className="stat">
                <span>Enviado</span>
                <strong>{formatBytes(snapshot.uploaded)}</strong>
              </div>
              <div className="stat">
                <span>Baixado</span>
                <strong>{role === 'host' ? formatBytes(room.size) : formatBytes(snapshot.downloaded)}</strong>
              </div>
              <div className="stat">
                <span>{role === 'host' ? 'Peças' : 'Proporção'}</span>
                <strong>{role === 'host' ? `${verified.size}/${pieceCount}` : ratioText}</strong>
              </div>
            </div>
            <p className={`side-note${sharing ? ' is-good' : ''}`}>
              {role === 'host'
                ? 'A sua aba é a fonte inicial. Os outros navegadores recebem e repassam peças entre si.'
                : sharing
                  ? 'Você já está enviando peças para a turma. Esse é o enxame funcionando.'
                  : 'Quando as primeiras peças chegarem, esta aba também começa a enviar para os outros.'}
            </p>
          </section>

          {role === 'peer' && (
            <section className="side-panel side-panel--quiet">
              <h2>O que acontece agora</h2>
              <p>
                O navegador baixa peças de vários pares e verifica cada uma pelo hash do torrent. O que já chegou é
                enviado adiante automaticamente.
              </p>
              <p className="mono-line">infohash {room.infoHash.slice(0, 12)}…</p>
            </section>
          )}

          <section className="activity" aria-labelledby="activity-title">
            <div className="side-heading">
              <h2 id="activity-title">Diário da sala</h2>
            </div>
            {events.length === 0 ? (
              <p className="activity-empty">A sala está começando.</p>
            ) : (
              <ol className="activity-list">
                {events.map((item) => (
                  <li key={item.id} className={`activity-item activity-item--${item.tone}`}>
                    <span className="activity-dot" aria-hidden="true" />
                    <span>{item.text}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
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
          <div className="confirm-card" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
            <p className="section-kicker">{role === 'host' ? 'Fechar a sessão' : 'Deixar a sala'}</p>
            <h2>{role === 'host' ? 'Encerrar a sala?' : 'Sair da sala?'}</h2>
            <p>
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
