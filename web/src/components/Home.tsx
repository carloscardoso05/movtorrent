import { useEffect, useState } from 'react'
import type { DragEvent, FormEvent } from 'react'
import { formatBytes } from '../format'
import type { AppConfig, Room } from '../types'
import { QRPanel } from './QRPanel'

interface HomeProps {
  config: AppConfig
  rooms: Room[]
  connected: boolean
  loading: boolean
  roomsError: string | null
  busy: boolean
  error: string | null
  onStartHost: (file: File) => Promise<boolean>
  onJoin: (room: Room) => Promise<boolean>
  onClearError: () => void
}

function isVideoFile(file: File): boolean {
  if (file.type.startsWith('video/')) return true
  return /\.(mp4|m4v|webm|mkv|mov)$/i.test(file.name)
}

export function Home({
  config,
  rooms,
  connected,
  loading,
  roomsError,
  busy,
  error,
  onStartHost,
  onJoin,
  onClearError,
}: HomeProps) {
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  const shownError = formError || error

  function acceptFile(next: File | null) {
    if (!next) return
    if (!isVideoFile(next)) {
      setFormError('Escolha um arquivo de vídeo (MP4, WebM ou MKV).')
      return
    }
    setFormError(null)
    onClearError()
    setFile(next)
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) acceptFile(dropped)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) {
      setFormError('Escolha um filme para abrir a sala.')
      return
    }
    setFormError(null)
    await onStartHost(file)
  }

  async function handleJoin(room: Room) {
    setFormError(null)
    await onJoin(room)
  }

  return (
    <main className="home">
      <section className="hero hero--compact">
        <div className="hero-copy">
          <h1>Compartilhe o filme. Cada um leva um pedaço.</h1>
          <p className="hero-lede">
            Escolha um vídeo e abra a sala. Quem entra baixa direto dos outros navegadores, sem upload para servidor.
          </p>
          <div className="hero-actions">
            <a className="button button--primary button--large" href="#criar-sala">
              Abrir uma sala
            </a>
          </div>
        </div>
        <QRPanel url={config.lanURL} />
      </section>

      <section className="create-layout" id="criar-sala">
        <form className="create-panel" onSubmit={handleSubmit} aria-labelledby="create-title" aria-busy={busy}>
          <div className="panel-heading">
            <h2 id="create-title">Abrir uma sala</h2>
          </div>

          <label
            className={`dropzone${dragging ? ' is-dragging' : ''}${file ? ' has-file' : ''}`}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <input
              className="sr-only"
              type="file"
              accept="video/*,.mp4,.m4v,.webm,.mkv,.mov"
              onChange={(event) => acceptFile(event.target.files?.[0] ?? null)}
            />
            <span className="dropzone-icon" aria-hidden="true">
              {file ? '▶' : '＋'}
            </span>
            {file ? (
              <span className="dropzone-file">
                <strong>{file.name}</strong>
                <span>
                  {formatBytes(file.size)} · clique para trocar
                </span>
              </span>
            ) : (
              <span className="dropzone-empty">
                <strong>Arraste o filme aqui</strong>
                <span>ou clique para escolher no computador</span>
                <small>MP4, WebM ou MKV. O arquivo não sobe para lugar nenhum.</small>
              </span>
            )}
          </label>

          {shownError && (
            <div className="message message--error" role="alert">
              <span>{shownError}</span>
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  setFormError(null)
                  onClearError()
                }}
              >
                fechar
              </button>
            </div>
          )}

          <div className="create-actions">
            <button className="button button--primary button--large" type="submit" disabled={busy || !file}>
              {busy ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Preparando a sala…
                </>
              ) : (
                'Criar sala'
              )}
            </button>
            <p className="form-note">Mantenha esta aba aberta para semear.</p>
          </div>
        </form>

        <aside className="lobby-panel" aria-labelledby="lobby-title">
          <div className="lobby-head">
            <h2 id="lobby-title">Salas abertas</h2>
            <div className="lobby-status" aria-live="polite">
              <span className={`status-dot${connected ? ' is-live' : ''}`} aria-hidden="true" />
              {connected ? `${rooms.length} ${rooms.length === 1 ? 'sala' : 'salas'}` : 'reconectando…'}
            </div>
          </div>

          {roomsError && <p className="inline-warning">{roomsError}</p>}

          {loading ? (
            <div className="lobby-empty">
              <span className="spinner" aria-hidden="true" />
              Procurando salas na rede…
            </div>
          ) : rooms.length === 0 ? (
            <div className="lobby-empty">
              <strong>Nenhuma sala aberta.</strong>
              <p>Crie a primeira no formulário.</p>
            </div>
          ) : (
            <div className="room-list">
              {rooms.map((room) => (
                <button
                  key={room.id}
                  className="room-ticket"
                  type="button"
                  onClick={() => handleJoin(room)}
                  disabled={busy}
                >
                  <span className="ticket-main">
                    <span className="ticket-title">{room.name}</span>
                    <span className="ticket-meta">{formatBytes(room.size)}</span>
                  </span>
                  <span className="ticket-action">{busy ? 'Entrando…' : 'Entrar'}</span>
                </button>
              ))}
            </div>
          )}
        </aside>
      </section>
    </main>
  )
}
