import { useEffect, useState } from 'react'
import { getConfig } from './api'
import { Header } from './components/Header'
import { Home } from './components/Home'
import { RoomView } from './components/RoomView'
import type { AppConfig } from './types'
import { useRooms } from './useRooms'
import { useTorrentRoom } from './useTorrentRoom'

const DEMO_KEY = 'movtorrent.demo'

function readDemoMode(): boolean {
  try {
    return localStorage.getItem(DEMO_KEY) !== 'off'
  } catch {
    return true
  }
}

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [configError, setConfigError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [demoMode, setDemoMode] = useState(readDemoMode)

  const roomsState = useRooms()
  const forceRelay = new URLSearchParams(window.location.search).get('relay') === '1'
  const torrent = useTorrentRoom(config, demoMode, forceRelay)

  useEffect(() => {
    let alive = true
    getConfig()
      .then((value) => {
        if (alive) setConfig(value)
      })
      .catch((err: unknown) => {
        if (alive) setConfigError(err instanceof Error ? err.message : 'Não foi possível falar com o servidor')
      })
    return () => {
      alive = false
    }
  }, [reloadKey])

  useEffect(() => {
    document.title = torrent.session ? `${torrent.session.room.name} · MovTorrent` : 'MovTorrent · cinema em pedaços'
  }, [torrent.session])

  function toggleDemo(value: boolean) {
    setDemoMode(value)
    try {
      localStorage.setItem(DEMO_KEY, value ? 'on' : 'off')
    } catch {
      // localStorage is optional.
    }
  }

  if (configError && !config) {
    return (
      <div className="app">
        <Header demoMode={demoMode} onToggleDemo={toggleDemo} />
        <main className="center-screen">
          <div className="error-panel">
            <p className="section-kicker">Servidor fora do ar</p>
            <h1>Não consegui abrir a sala.</h1>
            <p>{configError}</p>
            <p className="form-note">
              Confira se o executable do MovTorrent ainda está rodando e se este navegador está no mesmo endereço do
              painel.
            </p>
            <button
              className="button button--primary"
              type="button"
              onClick={() => {
                setConfigError(null)
                setReloadKey((value) => value + 1)
              }}
            >
              Tentar de novo
            </button>
          </div>
        </main>
      </div>
    )
  }

  if (!config) {
    return (
      <div className="app">
        <Header demoMode={demoMode} onToggleDemo={toggleDemo} />
        <main className="center-screen">
          <div className="loading-screen">
            <span className="spinner spinner--large" aria-hidden="true" />
            <h1>Acendendo o projetor…</h1>
            <p>Conectando ao servidor local.</p>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="app">
      <Header demoMode={demoMode} onToggleDemo={toggleDemo} />

      {torrent.session ? (
        <RoomView
          config={config}
          session={torrent.session}
          snapshot={torrent.snapshot}
          verified={torrent.verified}
          events={torrent.events}
          error={torrent.error}
          rooms={roomsState.rooms}
          connected={roomsState.connected}
          onClose={torrent.closeSession}
          onOpenPlayer={torrent.openPlayer}
          onDownload={torrent.downloadFile}
          onClearError={torrent.clearError}
        />
      ) : (
        <Home
          config={config}
          rooms={roomsState.rooms}
          connected={roomsState.connected}
          loading={roomsState.loading}
          roomsError={roomsState.error}
          busy={torrent.busy}
          error={torrent.error}
          onStartHost={torrent.startHost}
          onJoin={torrent.joinRoom}
          onClearError={torrent.clearError}
        />
      )}

      <footer className="footer">
        <span>MovTorrent {config.version}</span>
        <span>O arquivo não passa pelo servidor. Use conteúdo que você pode compartilhar.</span>
        <span>{config.turnEnabled ? 'TURN local ativo' : 'Conexão direta'}</span>
      </footer>
    </div>
  )
}
