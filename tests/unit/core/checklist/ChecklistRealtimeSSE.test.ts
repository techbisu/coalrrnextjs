import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { MODULE_CODES, ACQ_LAND_SCHEDULE } from '@/core/config/module-codes.config'

// Mock translations
vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string) => key,
}))

// Mock action
vi.mock('@/app/actions/checklist.actions', () => ({
  updateChecklistSubmission: vi.fn().mockResolvedValue({ success: true }),
}))

// Mock fetch for REST status query
const mockFetch = vi.fn().mockResolvedValue({
  ok: true,
  json: async () => ({
    items: [],
    stages: [],
    currentStage: null,
  }),
})
global.fetch = mockFetch

// Mock EventSource
class MockEventSource {
  static instances: MockEventSource[] = []
  url: string
  listeners: Record<string, ((event: any) => void)[]> = {}
  closed = false

  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }

  addEventListener(event: string, handler: (event: any) => void) {
    if (!this.listeners[event]) {
      this.listeners[event] = []
    }
    this.listeners[event].push(handler)
  }

  removeEventListener(event: string, handler: (event: any) => void) {
    if (this.listeners[event]) {
      this.listeners[event] = this.listeners[event].filter(h => h !== handler)
    }
  }

  emit(event: string, data: any) {
    const handlers = this.listeners[event] || []
    for (const h of handlers) {
      h({ data: JSON.stringify(data) })
    }
  }

  close() {
    this.closed = true
    this.listeners = {}
  }
}

describe('Real-Time SSE Streaming and Cache Invalidation for Checklist Workspaces (N3)', () => {
  let originalEventSource: any
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    MockEventSource.instances = []
    originalEventSource = (globalThis as any).EventSource
    ;(globalThis as any).EventSource = MockEventSource as any
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    ;(globalThis as any).EventSource = originalEventSource
  })

  it('subscribes to SSE stream with correct entity parameters and invalidates React Query cache on CHECKLIST_UPDATED', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    const onChangedMock = vi.fn()

    const { unmount } = render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(GenericChecklistWorkspace, {
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          checkableType: ACQ_LAND_SCHEDULE,
          checkableId: 'prop_colliery_123',
          onChanged: onChangedMock,
        })
      )
    )

    // Verify EventSource connection URL
    expect(MockEventSource.instances.length).toBe(1)
    const es = MockEventSource.instances[0]
    expect(es.url).toContain('/api/workflow/realtime/stream')
    expect(es.url).toContain(`entityType=${ACQ_LAND_SCHEDULE}`)
    expect(es.url).toContain('entityId=prop_colliery_123')

    // Simulate receiving CHECKLIST_UPDATED event
    act(() => {
      es.emit('CHECKLIST_UPDATED', {
        checkable_id: 'prop_colliery_123',
        module_code: MODULE_CODES.LAND_SCHEDULE,
        timestamp: Date.now(),
      })
    })

    // Verify cache invalidation target
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['checklist', MODULE_CODES.LAND_SCHEDULE, ACQ_LAND_SCHEDULE, 'prop_colliery_123'],
    })
    expect(onChangedMock).toHaveBeenCalledTimes(1)

    // Unmount and verify cleanup
    unmount()
    act(() => {
      vi.advanceTimersByTime(2500)
    })
    expect(es.closed).toBe(true)
    expect(es.listeners['CHECKLIST_UPDATED']?.length || 0).toBe(0)
  })

  it('invalidates query cache on CHECKLIST_STAGE_SATISFIED event without requiring full page reload', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

    const { unmount } = render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(GenericChecklistWorkspace, {
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          checkableType: ACQ_LAND_SCHEDULE,
          checkableId: 'prop_stage_satisfaction_456',
        })
      )
    )

    const es = MockEventSource.instances[0]

    // Simulate receiving CHECKLIST_STAGE_SATISFIED event
    act(() => {
      es.emit('CHECKLIST_STAGE_SATISFIED', {
        stage_code: 'INITIATION',
        checkable_id: 'prop_stage_satisfaction_456',
      })
    })

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['checklist', MODULE_CODES.LAND_SCHEDULE, ACQ_LAND_SCHEDULE, 'prop_stage_satisfaction_456'],
    })

    unmount()
    act(() => {
      vi.advanceTimersByTime(2500)
    })
    expect(es.closed).toBe(true)
  })

  it('invalidates query cache on WORKFLOW_UPDATED event', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

    const { unmount } = render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(GenericChecklistWorkspace, {
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          checkableType: ACQ_LAND_SCHEDULE,
          checkableId: 'prop_workflow_sync_789',
        })
      )
    )

    const es = MockEventSource.instances[0]

    // Simulate receiving WORKFLOW_UPDATED batch event
    act(() => {
      es.emit('WORKFLOW_UPDATED', {
        events: [{ eventName: 'CHECKLIST_UPDATED' }],
      })
    })

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['checklist', MODULE_CODES.LAND_SCHEDULE, ACQ_LAND_SCHEDULE, 'prop_workflow_sync_789'],
    })

    unmount()
    act(() => {
      vi.advanceTimersByTime(2500)
    })
    expect(es.closed).toBe(true)
  })
})

