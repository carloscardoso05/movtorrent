import { useEffect, useState } from 'react'
import type { Room } from './types'

interface RoomsState {
  rooms: Room[]
  connected: boolean
  loading: boolean
  error: string | null
}

/**
 * Keeps the lobby live with SSE. If the stream drops, EventSource reconnects
 * by itself and the browser gets the latest snapshot again.
 */
export function useRooms(): RoomsState {
  const [rooms, setRooms] = useState<Room[]>([])
  const [connected, setConnected] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true

    fetch('/api/rooms')
      .then(async (res) => {
        if (!res.ok) throw new Error(`Erro ${res.status}`)
        return (await res.json()) as { rooms: Room[] }
      })
      .then((data) => {
        if (!alive) return
        setRooms(data.rooms)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setError(err instanceof Error ? err.message : 'Não foi possível carregar as salas')
        setLoading(false)
      })

    const stream = new EventSource('/api/events')
    stream.addEventListener('rooms', (event) => {
      if (!alive) return
      try {
        const data = JSON.parse((event as MessageEvent<string>).data) as { rooms: Room[] }
        setRooms(data.rooms)
        setConnected(true)
        setLoading(false)
        setError(null)
      } catch {
        setError('Resposta inválida do servidor')
      }
    })
    stream.onopen = () => {
      if (alive) setConnected(true)
    }
    stream.onerror = () => {
      if (alive) setConnected(false)
    }

    return () => {
      alive = false
      stream.close()
    }
  }, [])

  return { rooms, connected, loading, error }
}
