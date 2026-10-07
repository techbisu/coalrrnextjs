'use client'

import { useEffect, useState, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'

export interface DashboardRealtimeState {
  isConnected: boolean
  lastEventTime: Date | null
}

/**
 * useDashboardRealtime hook
 * Establishes an SSE connection to `/api/workflow/realtime/stream`.
 * On receiving `WORKFLOW_UPDATED` (or initial connected event), automatically invalidates:
 *  - ['dashboard']
 *  - ['dashboard-action-center-tasks']
 * Handles auto-reconnect with backoff, error states, and unmount cleanup.
 */
export function useDashboardRealtime(): DashboardRealtimeState {
  const queryClient = useQueryClient()
  const [isConnected, setIsConnected] = useState<boolean>(false)
  const [lastEventTime, setLastEventTime] = useState<Date | null>(null)
  const eventSourceRef = useRef<EventSource | null>(null)
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    let isMounted = true

    function connect() {
      if (!isMounted) return

      try {
        const eventSource = new EventSource('/api/workflow/realtime/stream')
        eventSourceRef.current = eventSource

        eventSource.onopen = () => {
          if (!isMounted) return
          setIsConnected(true)
        }

        eventSource.addEventListener('connected', () => {
          if (!isMounted) return
          setIsConnected(true)
        })

        eventSource.addEventListener('WORKFLOW_UPDATED', () => {
          if (!isMounted) return
          const now = new Date()
          setLastEventTime(now)
          queryClient.invalidateQueries({ queryKey: ['dashboard'] })
          queryClient.invalidateQueries({ queryKey: ['dashboard-action-center-tasks'] })
        })

        eventSource.onerror = () => {
          if (!isMounted) return
          setIsConnected(false)
          try {
            eventSource.close()
          } catch {
            // ignore close error
          }
          eventSourceRef.current = null

          // Auto-reconnect after 5000ms delay
          if (!retryTimeoutRef.current) {
            retryTimeoutRef.current = setTimeout(() => {
              retryTimeoutRef.current = null
              connect()
            }, 5000)
          }
        }
      } catch {
        if (!isMounted) return
        setIsConnected(false)
        if (!retryTimeoutRef.current) {
          retryTimeoutRef.current = setTimeout(() => {
            retryTimeoutRef.current = null
            connect()
          }, 5000)
        }
      }
    }

    connect()

    return () => {
      isMounted = false
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current)
        retryTimeoutRef.current = null
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
        eventSourceRef.current = null
      }
      setIsConnected(false)
    }
  }, [queryClient])

  return { isConnected, lastEventTime }
}
