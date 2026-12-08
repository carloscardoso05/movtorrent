import MemoryChunkStore from 'memory-chunk-store'
import { useCallback, useEffect, useRef, useState } from 'react'
import type WebTorrentClient from 'webtorrent'
import type { Torrent } from 'webtorrent'
import { createRoom, deleteRoom, heartbeatRoom } from './api'
import { defaultRoomName } from './format'
import { WebTorrent } from './webtorrent'
import type {
  ActivityItem,
  AppConfig,
  Role,
  Room,
  RoomSession,
  TorrentSnapshot,
} from './types'

const PIECE_LENGTH = 256 * 1024
const DEMO_HOST_UPLOAD = 3 * 1024 * 1024
const DEMO_PEER_DOWNLOAD = 1.5 * 1024 * 1024
const HEARTBEAT_MS = 8000

const emptySnapshot: TorrentSnapshot = {
  ready: false,
  done: false,
  progress: 0,
  downloaded: 0,
  uploaded: 0,
  downloadSpeed: 0,
  uploadSpeed: 0,
  numPeers: 0,
  length: 0,
  pieceCount: 0,
  pieceLength: 0,
  timeRemaining: 0,
  ratio: 0,
  fileName: '',
}

interface TorrentRoomApi {
  session: RoomSession | null
  snapshot: TorrentSnapshot
  verified: ReadonlySet<number>
  events: ActivityItem[]
  error: string | null
  busy: boolean
  playerURL: string | null
  startHost: (file: File, title: string, hostName: string) => Promise<boolean>
  joinRoom: (room: Room) => Promise<boolean>
  closeSession: () => Promise<void>
  openPlayer: () => Promise<string | null>
  downloadFile: () => Promise<void>
  clearError: () => void
}

function applyDemoLimits(client: WebTorrentClient, role: Role, demo: boolean) {
  if (!demo) {
    client.throttleDownload(-1)
    client.throttleUpload(-1)
    return
  }
  if (role === 'host') {
    // The host is the initial source; limiting its upload makes the swarm
    // visible and forces peers to exchange pieces with each other.
    client.throttleUpload(DEMO_HOST_UPLOAD)
    client.throttleDownload(-1)
  } else {
    client.throttleDownload(DEMO_PEER_DOWNLOAD)
    client.throttleUpload(-1)
  }
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  return 'Erro inesperado no torrent'
}

export function useTorrentRoom(config: AppConfig | null, demoMode: boolean, forceRelay = false): TorrentRoomApi {
  const [session, setSession] = useState<RoomSession | null>(null)
  const [snapshot, setSnapshot] = useState<TorrentSnapshot>(emptySnapshot)
  const [verified, setVerified] = useState<ReadonlySet<number>>(new Set())
  const [events, setEvents] = useState<ActivityItem[]>([])
  const [error, setError] = useState<string | null>(
    WebTorrent.WEBRTC_SUPPORT ? null : 'Este navegador não suporta WebRTC. Use Chrome, Edge ou Firefox atualizado.',
  )
  const [busy, setBusy] = useState(false)
  const [playerURL, setPlayerURL] = useState<string | null>(null)

  const clientRef = useRef<WebTorrentClient | null>(null)
  const torrentRef = useRef<Torrent | null>(null)
  const sessionRef = useRef<RoomSession | null>(null)
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const playerURLRef = useRef<string | null>(null)
  const activityID = useRef(0)
  const lastPieceLog = useRef(0)
  const lastPeerLog = useRef(0)
  const mounted = useRef(true)

  const addActivity = useCallback((text: string, tone: ActivityItem['tone'] = 'neutral') => {
    if (!mounted.current) return
    activityID.current += 1
    const item: ActivityItem = { id: activityID.current, text, tone }
    setEvents((prev) => [item, ...prev].slice(0, 8))
  }, [])

  const updateSession = useCallback((next: RoomSession | null) => {
    sessionRef.current = next
    if (mounted.current) setSession(next)
  }, [])

  const stopHeartbeat = useCallback(() => {
    if (heartbeatRef.current) {
      clearInterval(heartbeatRef.current)
      heartbeatRef.current = null
    }
  }, [])

  const startHeartbeat = useCallback((room: Room, token: string) => {
    stopHeartbeat()
    heartbeatRef.current = setInterval(() => {
      heartbeatRoom(room.id, token).catch((err: unknown) => {
        const message = errorMessage(err)
        if (message.includes('401') || message.includes('404') || message.includes('expirada')) {
          stopHeartbeat()
          setError('A sala expirou no servidor. Encerre e crie outra.')
        }
      })
    }, HEARTBEAT_MS)
  }, [stopHeartbeat])

  // Keep the client alive while the app is mounted. The tracker object carries
  // both the public WSS trackers and the local TURN server credentials.
  useEffect(() => {
    if (!config) return
    if (!WebTorrent.WEBRTC_SUPPORT) return

    let client: WebTorrentClient
    try {
      client = new WebTorrent({
        tracker: {
          announce: config.trackers,
          rtcConfig: {
            iceServers: config.iceServers,
            ...(forceRelay ? { iceTransportPolicy: 'relay' } : {}),
          },
        } as never,
      })
    } catch (err) {
      setError(errorMessage(err))
      return
    }

    clientRef.current = client
    client.on('error', (err: Error | string) => {
      console.warn('[webtorrent]', err)
    })

    return () => {
      clientRef.current = null
      torrentRef.current = null
      void client.destroy()
    }
  }, [config, forceRelay])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stopHeartbeat()
    }
  }, [stopHeartbeat])

  useEffect(() => {
    const client = clientRef.current
    if (!client) return
    if (!session) {
      client.throttleDownload(-1)
      client.throttleUpload(-1)
      return
    }
    applyDemoLimits(client, session.role, demoMode)
  }, [demoMode, session])

  // Poll the torrent for aggregate stats. Piece completion is event-driven so
  // the grid can react as each piece is verified.
  useEffect(() => {
    if (!session) return
    const tick = () => {
      const torrent = torrentRef.current
      if (!torrent) return
      const pieceCount = torrent.pieces.length || session.room.pieceCount
      setSnapshot({
        ready: torrent.ready,
        done: torrent.done,
        progress: torrent.progress,
        downloaded: torrent.downloaded,
        uploaded: torrent.uploaded,
        downloadSpeed: torrent.downloadSpeed,
        uploadSpeed: torrent.uploadSpeed,
        numPeers: torrent.numPeers,
        length: torrent.length || session.room.size,
        pieceCount,
        pieceLength: torrent.pieceLength || session.room.pieceLength,
        timeRemaining: torrent.timeRemaining,
        ratio: torrent.ratio,
        fileName: torrent.files[0]?.name || session.room.fileName,
      })
    }
    tick()
    const id = setInterval(tick, 500)
    return () => clearInterval(id)
  }, [session])

  const attachTorrent = useCallback((torrent: Torrent, role: Role, room: Room) => {
    torrentRef.current = torrent
    setVerified(new Set())

    torrent.on('verified', (index: number) => {
      setVerified((prev) => {
        if (prev.has(index)) return prev
        const next = new Set(prev)
        next.add(index)
        return next
      })
      const now = Date.now()
      if (now - lastPieceLog.current > 350) {
        lastPieceLog.current = now
        addActivity(`Peça ${index + 1} verificada`, 'good')
      }
    })

    torrent.on('wire', () => {
      const now = Date.now()
      if (now - lastPeerLog.current > 800) {
        lastPeerLog.current = now
        addActivity('Novo par conectado', 'neutral')
      }
    })

    torrent.on('done', () => {
      const count = torrent.pieces.length || room.pieceCount
      setVerified(new Set(Array.from({ length: count }, (_, i) => i)))
      addActivity(
        role === 'host' ? 'Sala semeando para a turma' : 'Download concluído. Você está semeando agora.',
        'good',
      )
    })

    torrent.on('error', (err: Error | string) => {
      setError(errorMessage(err))
      addActivity(`Erro no torrent: ${errorMessage(err)}`, 'warn')
    })

    torrent.on('warning', (err: Error | string) => {
      console.warn('[webtorrent warning]', err)
    })

    if (role === 'host') {
      const count = torrent.pieces.length || room.pieceCount
      setVerified(new Set(Array.from({ length: count }, (_, i) => i)))
    }
  }, [addActivity])

  const startHost = useCallback(async (file: File, title: string, hostName: string): Promise<boolean> => {
    const client = clientRef.current
    if (!client) {
      setError('O cliente torrent ainda não está pronto. Tente novamente em instantes.')
      return false
    }
    setBusy(true)
    setError(null)
    setEvents([])
    setPlayerURL(null)
    if (playerURLRef.current) {
      URL.revokeObjectURL(playerURLRef.current)
      playerURLRef.current = null
    }

    let seeded: Torrent | null = null
    try {
      const torrent = await new Promise<Torrent>((resolve, reject) => {
        const timer = window.setTimeout(
          () => reject(new Error('O navegador demorou demais para preparar as peças do torrent.')),
          60_000,
        )
        const created = client.seed(
          file,
          {
            announce: config?.trackers ?? [],
            pieceLength: PIECE_LENGTH,
          } as never,
          (value) => {
            window.clearTimeout(timer)
            resolve(value)
          },
        )
        seeded = created
        created.once('error', (err) => {
          window.clearTimeout(timer)
          reject(err)
        })
      })

      const pieceLength = torrent.pieceLength || PIECE_LENGTH
      const pieceCount = torrent.pieces.length || Math.max(1, Math.ceil((torrent.length || file.size) / pieceLength))
      const name = title.trim() || defaultRoomName(file.name)
      const response = await createRoom({
        name,
        fileName: file.name,
        size: file.size,
        infoHash: torrent.infoHash,
        pieceCount,
        pieceLength,
        hostName: hostName.trim() || 'Anfitrião',
        mimeType: file.type,
      })

      const nextSession: RoomSession = { role: 'host', room: response.room, token: response.token }
      attachTorrent(torrent, 'host', response.room)
      updateSession(nextSession)
      startHeartbeat(response.room, response.token)
      addActivity('Sala no ar. Mostre o QR para a turma entrar.', 'good')
      setBusy(false)
      return true
    } catch (err) {
      if (seeded) {
        await client.remove(seeded, { destroyStore: true }).catch(() => undefined)
      }
      setError(errorMessage(err))
      setBusy(false)
      return false
    }
  }, [addActivity, attachTorrent, config, startHeartbeat, updateSession])

  const joinRoom = useCallback(async (room: Room): Promise<boolean> => {
    const client = clientRef.current
    if (!client) {
      setError('O cliente torrent ainda não está pronto. Tente novamente em instantes.')
      return false
    }
    setBusy(true)
    setError(null)
    setEvents([])
    setPlayerURL(null)
    if (playerURLRef.current) {
      URL.revokeObjectURL(playerURLRef.current)
      playerURLRef.current = null
    }

    try {
      const torrent = client.add(
        room.infoHash,
        {
          announce: config?.trackers ?? [],
          store: MemoryChunkStore,
          strategy: 'rarest',
        } as never,
        () => {
          addActivity('Metadados recebidos. Começando a baixar peças.', 'neutral')
        },
      )
      attachTorrent(torrent, 'peer', room)
      updateSession({ role: 'peer', room })
      addActivity('Conectando ao enxame…', 'neutral')
      setBusy(false)
      return true
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
      return false
    }
  }, [addActivity, attachTorrent, config, updateSession])

  const closeSession = useCallback(async () => {
    stopHeartbeat()
    const current = sessionRef.current
    const torrent = torrentRef.current
    const client = clientRef.current

    updateSession(null)
    torrentRef.current = null
    setVerified(new Set())
    setSnapshot(emptySnapshot)
    setEvents([])
    setError(null)
    setPlayerURL(null)

    if (playerURLRef.current) {
      URL.revokeObjectURL(playerURLRef.current)
      playerURLRef.current = null
    }

    if (current?.role === 'host' && current.token) {
      await deleteRoom(current.room.id, current.token).catch(() => undefined)
    }
    if (client && torrent) {
      await client.remove(torrent, { destroyStore: true }).catch(() => undefined)
    }
  }, [stopHeartbeat, updateSession])

  const ensureBlobURL = useCallback(async (): Promise<string | null> => {
    if (playerURLRef.current) return playerURLRef.current
    const torrent = torrentRef.current
    const file = torrent?.files[0]
    const current = sessionRef.current
    const complete = Boolean(
      torrent && file && (torrent.done || current?.role === 'host' || torrent.progress >= 1 || file.done),
    )
    if (!torrent || !file || !complete) {
      setError('O arquivo ainda não terminou de baixar.')
      return null
    }
    try {
      const blob = await file.blob()
      const url = URL.createObjectURL(blob)
      playerURLRef.current = url
      setPlayerURL(url)
      return url
    } catch (err) {
      setError(errorMessage(err))
      return null
    }
  }, [setPlayerURL])

  const openPlayer = useCallback(async (): Promise<string | null> => {
    return ensureBlobURL()
  }, [ensureBlobURL])

  const downloadFile = useCallback(async () => {
    const url = await ensureBlobURL()
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = sessionRef.current?.room.fileName || 'filme.mp4'
    document.body.appendChild(a)
    a.click()
    a.remove()
  }, [ensureBlobURL])

  const clearError = useCallback(() => setError(null), [])

  return {
    session,
    snapshot,
    verified: new Set(verified),
    events,
    error,
    busy,
    playerURL,
    startHost,
    joinRoom,
    closeSession,
    openPlayer,
    downloadFile,
    clearError,
  }
}
