import type { AppConfig, CreateRoomInput, CreateRoomResponse, Room } from './types'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  if (!res.ok) {
    let message = `Erro ${res.status}`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) message = body.error
    } catch {
      // keep the status message
    }
    throw new Error(message)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export function getConfig(): Promise<AppConfig> {
  return request<AppConfig>('/api/config')
}

export function getRooms(): Promise<{ rooms: Room[] }> {
  return request<{ rooms: Room[] }>('/api/rooms')
}

export function createRoom(input: CreateRoomInput): Promise<CreateRoomResponse> {
  return request<CreateRoomResponse>('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function heartbeatRoom(id: string, token: string): Promise<void> {
  return request<void>(`/api/rooms/${encodeURIComponent(id)}/heartbeat`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function deleteRoom(id: string, token: string): Promise<void> {
  return request<void>(`/api/rooms/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
}
