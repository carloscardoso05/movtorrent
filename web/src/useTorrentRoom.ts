import MemoryChunkStore from 'memory-chunk-store'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Wire } from 'bittorrent-protocol'
import type WebTorrentClient from 'webtorrent'
import type { Torrent } from 'webtorrent'
import { createRoom, deleteRoom, heartbeatRoom } from './api'
import { defaultRoomName } from './format'
import { WebTorrent } from './webtorrent'
import type { AppConfig, PeerTraffic, Role, Room, RoomSession, TorrentSnapshot } from './types'

const PIECE_LENGTH = 256 * 1024
const HEARTBEAT_MS = 8000
const POLL_MS = 500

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

interface PeerTrack {
  wire: Wire
  detach: () => void
}

interface TorrentRoomApi {
  session: RoomSession | null
  snapshot: TorrentSnapshot
  verified: ReadonlySet<number>
  peers: PeerTraffic[]
  pieceOwners: ReadonlyMap<number, string>
  error: string | null
  busy: boolean
  playerURL: string | null
  startHost: (file: File) => Promise<boolean>
  joinRoom: (room: Room) => Promise<boolean>
  closeSession: () => Promise<void>
  openPlayer: () => Promise<string | null>
  downloadFile: () => Promise<void>
  clearError: () => void
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  return 'Erro inesperado no torrent'
}

export function useTorrentRoom(config: AppConfig | null, forceRelay = false): TorrentRoomApi {
  const [session, setSession] = useState<RoomSession | null>(null)
  const [snapshot, setSnapshot] = useState<TorrentSnapshot>(emptySnapshot)
  const [verified, setVerified] = useState<ReadonlySet<number>>(new Set())
  const [peers, setPeers] = useState<PeerTraffic[]>([])
  const [pieceOwners, setPieceOwners] = useState<ReadonlyMap<number, string>>(new Map())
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
  const mounted = useRef(true)

  // Active wires are tracked separately from the labels: labels live for the
  // whole session so pieces can still be credited to a peer that already left.
  const peersRef = useRef<Map<string, PeerTrack>>(new Map())
  const peerLabelsRef = useRef<Map<string, string>>(new Map())
  const registeredWiresRef = useRef<Set<Wire>>(new Set())
  const pieceContribRef = useRef<Map<number, Map<string, number>>>(new Map())
  const labelID = useRef(0)
  const fallbackID = useRef(0)

  const updateSession = useCallback((next: RoomSession | null) => {
    sessionRef.current = next
    if (mounted.current) setSession(next)
  }, [])

  const publishPeers = useCallback(() => {
    const list: PeerTraffic[] = []
    peerLabelsRef.current.forEach((label, id) => {
      list.push({ id, label })
    })
    if (mounted.current) setPeers(list)
  }, [])

  const resetTorrentState = useCallback(() => {
    peersRef.current.forEach((peer) => peer.detach())
    peersRef.current.clear()
    registeredWiresRef.current.clear()
    peerLabelsRef.current.clear()
    pieceContribRef.current.clear()
    labelID.current = 0
    fallbackID.current = 0
    if (mounted.current) {
      setPeers([])
      setPieceOwners(new Map())
    }
  }, [])

  const registerWire = useCallback(
    (wire: Wire) => {
      if (registeredWiresRef.current.has(wire)) return
      registeredWiresRef.current.add(wire)

      let id = wire.peerId
      if (!id) {
        fallbackID.current += 1
        id = `par-${fallbackID.current}`
      }

      // A peer can reconnect with a fresh wire while the old one is still
      // around. Detach the superseded handlers so contributions are not
      // counted twice.
      const previous = peersRef.current.get(id)
      if (previous && previous.wire !== wire) {
        previous.detach()
        registeredWiresRef.current.delete(previous.wire)
      }

      // Labels outlive their wire so pieces received before a peer left keep
      // a readable source in the legend.
      if (!peerLabelsRef.current.has(id)) {
        labelID.current += 1
        peerLabelsRef.current.set(id, `Par ${labelID.current}`)
        publishPeers()
      }

      const onPiece = (index: number, _offset: number, buffer: { length: number }) => {
        const bytes = buffer.length
        if (!Number.isFinite(bytes) || bytes <= 0) return
        let contributions = pieceContribRef.current.get(index)
        if (!contributions) {
          contributions = new Map<string, number>()
          pieceContribRef.current.set(index, contributions)
        }
        contributions.set(id, (contributions.get(id) ?? 0) + bytes)
      }

      const detach = () => {
        wire.removeListener('piece', onPiece)
        wire.removeListener('close', onClose)
      }
      function onClose() {
        detach()
        registeredWiresRef.current.delete(wire)
        if (peersRef.current.get(id)?.wire === wire) peersRef.current.delete(id)
      }

      wire.on('piece', onPiece)
      wire.once('close', onClose)

      peersRef.current.set(id, { wire, detach })
    },
    [publishPeers],
  )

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
    const id = setInterval(tick, POLL_MS)
    return () => clearInterval(id)
  }, [session])

  const attachTorrent = useCallback((torrent: Torrent, role: Role, room: Room) => {
    torrentRef.current = torrent
    setVerified(new Set())
    resetTorrentState()

    const pieceTotal = () => torrent.pieces.length || room.pieceCount

    // Dominant source for a piece: the peer that sent the most payload bytes.
    // Ties keep the first contributor in insertion order. The host always owns
    // every piece locally because the file is its original source.
    const ownerFor = (index: number): string => {
      if (role === 'host') return 'local'
      const contributions = pieceContribRef.current.get(index)
      if (!contributions || contributions.size === 0) return 'unknown'
      let owner = 'unknown'
      let best = -1
      contributions.forEach((bytes, peerId) => {
        if (bytes > best) {
          best = bytes
          owner = peerId
        }
      })
      return owner
    }

    const markOwner = (index: number) => {
      const owner = ownerFor(index)
      setPieceOwners((prev) => {
        if (prev.get(index) === owner) return prev
        const next = new Map(prev)
        next.set(index, owner)
        return next
      })
    }

    torrent.on('verified', (index: number) => {
      setVerified((prev) => {
        if (prev.has(index)) return prev
        const next = new Set(prev)
        next.add(index)
        return next
      })
      markOwner(index)
    })

    torrent.on('wire', (wire: Wire) => registerWire(wire))
    for (const wire of torrent.wires) registerWire(wire)

    torrent.on('done', () => {
      const count = pieceTotal()
      setVerified(new Set(Array.from({ length: count }, (_, i) => i)))
      setPieceOwners((prev) => {
        const next = new Map(prev)
        let changed = false
        for (let i = 0; i < count; i++) {
          if (next.has(i)) continue
          next.set(i, ownerFor(i))
          changed = true
        }
        return changed ? next : prev
      })
    })

    torrent.on('error', (err: Error | string) => {
      setError(errorMessage(err))
    })

    torrent.on('warning', (err: Error | string) => {
      console.warn('[webtorrent warning]', err)
    })

    if (role === 'host') {
      const count = pieceTotal()
      setVerified(new Set(Array.from({ length: count }, (_, i) => i)))
      const owners = new Map<number, string>()
      for (let i = 0; i < count; i++) owners.set(i, 'local')
      setPieceOwners(owners)
    }
  }, [registerWire, resetTorrentState])

  const startHost = useCallback(async (file: File): Promise<boolean> => {
    const client = clientRef.current
    if (!client) {
      setError('O cliente torrent ainda não está pronto. Tente novamente em instantes.')
      return false
    }
    setBusy(true)
    setError(null)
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
      const response = await createRoom({
        name: defaultRoomName(file.name),
        fileName: file.name,
        size: file.size,
        infoHash: torrent.infoHash,
        pieceCount,
        pieceLength,
        hostName: 'Anfitrião',
        mimeType: file.type,
      })

      const nextSession: RoomSession = { role: 'host', room: response.room, token: response.token }
      attachTorrent(torrent, 'host', response.room)
      updateSession(nextSession)
      startHeartbeat(response.room, response.token)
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
  }, [attachTorrent, config, startHeartbeat, updateSession])

  const joinRoom = useCallback(async (room: Room): Promise<boolean> => {
    const client = clientRef.current
    if (!client) {
      setError('O cliente torrent ainda não está pronto. Tente novamente em instantes.')
      return false
    }
    setBusy(true)
    setError(null)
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
      )
      attachTorrent(torrent, 'peer', room)
      updateSession({ role: 'peer', room })
      setBusy(false)
      return true
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
      return false
    }
  }, [attachTorrent, config, updateSession])

  const closeSession = useCallback(async () => {
    stopHeartbeat()
    const current = sessionRef.current
    const torrent = torrentRef.current
    const client = clientRef.current

    updateSession(null)
    torrentRef.current = null
    setVerified(new Set())
    setSnapshot(emptySnapshot)
    resetTorrentState()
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
  }, [resetTorrentState, stopHeartbeat, updateSession])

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
    peers,
    pieceOwners,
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
