import { useEffect, useRef, useState } from 'react'
import type { DragEvent, FormEvent } from 'react'
import { defaultRoomName, formatBytes, relativeTime } from '../format'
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
  onStartHost: (file: File, title: string, hostName: string) => Promise<boolean>
  onJoin: (room: Room) => Promise<boolean>
  onClearError: () => void
}

const NAME_KEY = 'movtorrent.name'

function readStoredName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || ''
  } catch {
    return ''
  }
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
  const [title, setTitle] = useState('')
  const [titleTouched, setTitleTouched] = useState(false)
  const [hostName, setHostName] = useState(readStoredName)
  const [dragging, setDragging] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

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
    if (!titleTouched) setTitle(defaultRoomName(next.name))
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) acceptFile(dropped)
  }

  function handleNameChange(value: string) {
    setHostName(value)
    try {
      localStorage.setItem(NAME_KEY, value)
    } catch {
      // localStorage can be unavailable in private modes; it is optional.
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) {
      setFormError('Escolha um filme para abrir a sala.')
      return
    }
    setFormError(null)
    await onStartHost(file, title, hostName)
  }

  async function handleJoin(room: Room) {
    setFormError(null)
    await onJoin(room)
  }

  return (
    <main className="home">
      <section className="hero">
        <div className="hero-copy">
          <p className="hero-kicker">Uma sala. Vários dispositivos. Nenhuma nuvem.</p>
          <h1>O filme já está na sala.</h1>
          <p className="hero-lede">
            Escolha um MP4 neste navegador e abra a sessão. A turma entra pelo QR e baixa em pedaços, direto de quem
            também está na sala — enquanto cada um semeia o que já recebeu.
          </p>
          <div className="hero-facts" aria-label="Como o MovTorrent funciona">
            <span><strong>P2P</strong> no navegador</span>
            <span><strong>Sem</strong> upload para servidor</span>
            <span><strong>Sem</strong> código de sala</span>
          </div>
          <div className="hero-actions">
            <a className="button button--primary button--large" href="#criar-sala">
              Criar uma sala
            </a>
            <a className="button button--ghost" href="#em-cartaz">
              Ver salas
            </a>
          </div>
        </div>
        <QRPanel url={config.lanURL} />
      </section>

      <section className="create-layout" id="criar-sala">
        <form className="create-panel" onSubmit={handleSubmit}>
          <div className="panel-heading">
            <div>
              <p className="section-kicker">Abrir a sessão</p>
              <h2>Qual filme vai passar?</h2>
            </div>
            <span className="panel-step">01</span>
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
              ref={inputRef}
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
                  {formatBytes(file.size)} · {file.type || 'vídeo'} · clique para trocar
                </span>
                {file.size > 200 * 1024 * 1024 && (
                  <em>Arquivos grandes usam muita memória no navegador. Para a demo, prefira até 100 MB.</em>
                )}
              </span>
            ) : (
              <span className="dropzone-empty">
                <strong>Arraste o filme aqui</strong>
                <span>ou clique para escolher no computador</span>
                <small>MP4 H.264/AAC toca direto no player. O arquivo não sobe para lugar nenhum.</small>
              </span>
            )}
          </label>

          <div className="field-row">
            <label className="field">
              <span>Nome da sala</span>
              <input
                type="text"
                value={title}
                maxLength={80}
                placeholder="Ex.: Sessão da turma"
                onChange={(event) => {
                  setTitleTouched(true)
                  setTitle(event.target.value)
                }}
              />
            </label>
            <label className="field">
              <span>Seu nome</span>
              <input
                type="text"
                value={hostName}
                maxLength={40}
                placeholder="Quem está abrindo?"
                onChange={(event) => handleNameChange(event.target.value)}
              />
            </label>
          </div>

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
            <button className="button button--primary button--large" type="submit" disabled={busy}>
              {busy ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Preparando a sala…
                </>
              ) : (
                'Criar sala e semear'
              )}
            </button>
            <p className="form-note">
              A aba precisa ficar aberta: é ela que semeia o arquivo. No modo demonstração, a velocidade é limitada
              para a plateia acompanhar a troca de peças.
            </p>
          </div>
        </form>

        <aside className="how-panel">
          <p className="section-kicker">O caminho do arquivo</p>
          <ol className="how-list">
            <li>
              <span className="how-number">01</span>
              <div>
                <strong>O host escolhe o filme</strong>
                <p>O navegador cria as peças e o identificador do torrent. O servidor recebe só o nome e o tamanho.</p>
              </div>
            </li>
            <li>
              <span className="how-number">02</span>
              <div>
                <strong>A turma entra pelo QR</strong>
                <p>A lista de salas aparece sozinha em cada dispositivo na mesma rede. Sem digitar código.</p>
              </div>
            </li>
            <li>
              <span className="how-number">03</span>
              <div>
                <strong>Todos semeiam o que têm</strong>
                <p>Quem baixa também envia pedaços para os próximos. É o enxame que faz o torrent ser torrent.</p>
              </div>
            </li>
          </ol>
          <p className="how-footnote">
            Tudo roda no hotspot ou na rede local. O servidor Go só apresenta as salas e ajuda no NAT com um TURN
            local.
          </p>
        </aside>
      </section>

      <section className="lobby" id="em-cartaz" aria-labelledby="lobby-title">
        <div className="lobby-head">
          <div>
            <p className="section-kicker">Na rede agora</p>
            <h2 id="lobby-title">Em cartaz</h2>
          </div>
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
            <span className="empty-mark" aria-hidden="true">▤</span>
            <div>
              <strong>Nenhuma sala no ar.</strong>
              <p>Crie a primeira acima. Ela aparece automaticamente nos outros dispositivos que abrirem este endereço.</p>
            </div>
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
                <span className="ticket-stripe" aria-hidden="true" />
                <span className="ticket-main">
                  <span className="ticket-title">{room.name}</span>
                  <span className="ticket-file">{room.fileName}</span>
                  <span className="ticket-meta">
                    {formatBytes(room.size)} · {room.pieceCount} peças · por {room.hostName} · {relativeTime(room.createdAt)}
                  </span>
                </span>
                <span className="ticket-action">{busy ? 'Entrando…' : 'Entrar'}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}
