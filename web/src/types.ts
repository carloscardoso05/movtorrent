export interface Room {
  id: string
  name: string
  fileName: string
  size: number
  infoHash: string
  pieceCount: number
  pieceLength: number
  hostName: string
  mimeType?: string
  createdAt: string
  updatedAt: string
}

export interface AppConfig {
  lanURL: string
  trackers: string[]
  iceServers: RTCIceServer[]
  version: string
  turnEnabled: boolean
}

export interface CreateRoomInput {
  name: string
  fileName: string
  size: number
  infoHash: string
  pieceCount: number
  pieceLength: number
  hostName: string
  mimeType: string
}

export interface CreateRoomResponse {
  room: Room
  token: string
}

export type Role = 'host' | 'peer'

export interface RoomSession {
  role: Role
  room: Room
  token?: string
}

export interface TorrentSnapshot {
  ready: boolean
  done: boolean
  progress: number
  downloaded: number
  uploaded: number
  downloadSpeed: number
  uploadSpeed: number
  numPeers: number
  length: number
  pieceCount: number
  pieceLength: number
  timeRemaining: number
  ratio: number
  fileName: string
}

/** A known peer in the room. The label is stable for the whole session. */
export interface PeerTraffic {
  id: string
  label: string
}
