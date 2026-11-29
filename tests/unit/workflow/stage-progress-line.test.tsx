import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StageProgressLine, type WorkflowStateItem } from '@/shared/components/coalrr/workflow/StageProgressLine'
import { UnifiedWorkflowTimeline } from '@/shared/components/coalrr/workflow/UnifiedWorkflowTimeline'
import { possessionFlow, POSSESSION_STATES } from '@/core/workflow/flows/possession.flow'

vi.mock('@/shared/hooks/useWorkflowSnapshot', () => ({
  useWorkflowSnapshot: () => ({ data: null }),
}))

// Mock next-intl translations
vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, varsOrFallback?: any, fallback?: string) => {
    if (typeof varsOrFallback === 'string') return varsOrFallback
    if (varsOrFallback?.defaultValue) return varsOrFallback.defaultValue
    if (fallback) return fallback
    return key
  },
}))

function buildPossessionStates(): WorkflowStateItem[] {
  return Object.values(possessionFlow.states).map((s, idx) => ({
    state_code: s.code,
    label: s.label,
    step_order: idx + 1,
    is_terminal: Boolean(s.isTerminal),
  }))
}

describe('StageProgressLine (Canonical Workflow Stepper)', () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  const mockStates = [
    { state_code: 'Drafting', label: 'Draft R&R Package', step_order: 1, is_terminal: false },
    { state_code: 'UnitSubmitted', label: 'Unit Verified', step_order: 2, is_terminal: false },
    { state_code: 'AreaVetting', label: 'Area Vetting', step_order: 3, is_terminal: false },
    { state_code: 'HqVetting', label: 'HQ Vetting', step_order: 4, is_terminal: false },
    { state_code: 'RnRAwardApproved', label: 'Award Approved', step_order: 5, is_terminal: true },
    { state_code: 'Rejected', label: 'Rejected', step_order: 6, is_terminal: true },
  ]

  it('renders progress bar and stage badge correctly for active state', () => {
    render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={mockStates}
          currentStateCode="AreaVetting"
        />
      </QueryClientProvider>
    )

    // Stage Progress title exists
    expect(screen.getByText('Stage Progress')).toBeDefined()

    // Stage badge displays 3 of 5 (excluding non-matching terminal Rejected)
    expect(screen.getByText('Stage 3 of 5: Area Vetting')).toBeDefined()
  })

  it('renders terminal active state if currentState is Rejected', () => {
    render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={mockStates}
          currentStateCode="Rejected"
        />
      </QueryClientProvider>
    )

    expect(screen.getByText('Stage 6 of 6: Rejected')).toBeDefined()
  })

  it('renders 5 sequential possession progress stages cleanly for live POSSESSION states', () => {
    const possStates = buildPossessionStates()

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={possStates}
          workflowCode="POSSESSION"
          currentStateCode={POSSESSION_STATES.AWAITING_DISPATCH}
        />
      </QueryClientProvider>
    )
    expect(screen.getByText('Stage 1 of 5: Awaiting Field Team Dispatch')).toBeDefined()

    rerender(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={possStates}
          workflowCode="POSSESSION"
          currentStateCode={POSSESSION_STATES.CAPTURED}
        />
      </QueryClientProvider>
    )
    expect(screen.getByText('Stage 3 of 5: Field Inspection Captured')).toBeDefined()

    rerender(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={possStates}
          workflowCode="POSSESSION"
          currentStateCode={POSSESSION_STATES.SIGNED_LOCKED}
        />
      </QueryClientProvider>
    )
    expect(screen.getByText('Stage 5 of 5: Possession Sealed & Locked')).toBeDefined()
  })

  it('renders contextual branch pills (and never null or 100%) for POSSESSION INCOMPLETE and REJECTED states', () => {
    const possStates = buildPossessionStates()

    const { rerender, container } = render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={possStates}
          workflowCode="POSSESSION"
          currentStateCode={POSSESSION_STATES.INCOMPLETE}
        />
      </QueryClientProvider>
    )

    expect(screen.getByText('Incomplete — Obstruction Pending')).toBeDefined()
    const indicatorIncomplete = container.querySelector('[data-slot="progress-indicator"]') as HTMLElement | null
    expect(indicatorIncomplete?.style.transform).toBe('translateX(-50%)')

    rerender(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={possStates}
          workflowCode="POSSESSION"
          currentStateCode={POSSESSION_STATES.REJECTED}
        />
      </QueryClientProvider>
    )

    expect(screen.getByText('Rejected — Re-survey Required')).toBeDefined()
    const indicatorRejected = container.querySelector('[data-slot="progress-indicator"]') as HTMLElement | null
    expect(indicatorRejected?.style.transform).toBe('translateX(-50%)')
  })

  it('safely handles states passed as an object dictionary without throwing', () => {
    const objectStates = {
      STATE_A: { state_code: 'STATE_A', label: 'Initial Review', step_order: 1, is_terminal: false },
      STATE_B: { state_code: 'STATE_B', label: 'Field Verification', step_order: 2, is_terminal: false },
      STATE_C: { state_code: 'STATE_C', label: 'Final Approval', step_order: 3, is_terminal: true },
    }

    render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={objectStates as any}
          currentStateCode="STATE_B"
        />
      </QueryClientProvider>
    )

    expect(screen.getByText('Stage 2 of 3: Field Verification')).toBeDefined()
  })

  it('safely handles states passed inside a response object wrapper { states: [...] }', () => {
    const responsePayload = {
      workflowCode: 'CUSTOM_FLOW',
      states: mockStates,
    }

    render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={responsePayload as any}
          currentStateCode="AreaVetting"
        />
      </QueryClientProvider>
    )

    expect(screen.getByText('Stage 3 of 5: Area Vetting')).toBeDefined()
  })

  it('safely handles null, undefined, or empty object states without throwing', () => {
    const { container: c1 } = render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={null}
          currentStateCode="DRAFT"
        />
      </QueryClientProvider>
    )
    expect(c1.firstChild).toBeNull()

    const { container: c2 } = render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={undefined}
          currentStateCode="DRAFT"
        />
      </QueryClientProvider>
    )
    expect(c2.firstChild).toBeNull()

    const { container: c3 } = render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={{} as any}
          currentStateCode="DRAFT"
        />
      </QueryClientProvider>
    )
    expect(c3.firstChild).toBeNull()
  })
})

describe('UnifiedWorkflowTimeline (POSSESSION 7-State Consumption)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders 5 linear possession steps and exception header without marking SIGNED_LOCKED done when INCOMPLETE, and classifies RE_CAPTURE_FROM_REJECTED cleanly', async () => {
    const possStates = buildPossessionStates()
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    global.fetch = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url)
      if (s.includes('/api/workflow/header-summary')) {
        return {
          ok: true,
          json: async () => ({
            data: {
              processId: 'proc-poss-1',
              flowCode: 'POSSESSION',
              currentState: {
                stateCode: POSSESSION_STATES.INCOMPLETE,
                label: 'Possession Incomplete (Structure / Landowner)',
              },
            },
          }),
        } as any
      }
      if (s.includes('/api/workflow/states')) {
        return {
          ok: true,
          json: async () => ({ workflowCode: 'POSSESSION', states: possStates }),
        } as any
      }
      if (s.includes('/api/workflow/spine/history')) {
        return {
          ok: true,
          json: async () => ({
            history: [
              {
                id: 'act-1',
                action: 'FLAG_INCOMPLETE',
                fromState: POSSESSION_STATES.CAPTURED,
                toState: POSSESSION_STATES.INCOMPLETE,
                actorId: 10,
                actorName: 'Field Officer',
                justification: 'Dwelling structure standing on parcel; awaiting relocation clearance.',
                createdAt: '2026-11-26T10:00:00.000Z',
              },
              {
                id: 'act-2',
                action: 'RE_CAPTURE_FROM_REJECTED',
                fromState: POSSESSION_STATES.REJECTED,
                toState: POSSESSION_STATES.CAPTURED,
                actorId: 10,
                actorName: 'Field Officer',
                justification: 'Re-surveyed perimeter closure within 0.50m tolerance and uploaded GPS trace.',
                createdAt: '2026-11-25T10:00:00.000Z',
              },
            ],
          }),
        } as any
      }
      return { ok: false, json: async () => ({}) } as any
    })

    render(
      <QueryClientProvider client={qc}>
        <UnifiedWorkflowTimeline
          moduleCode="POSSESSION"
          entityType="possession_record"
          entityId="POSS-TL-01"
          showStepper={true}
          defaultOpen={true}
        />
      </QueryClientProvider>
    )

    await waitFor(() => {
      expect(screen.getAllByText('Possession Incomplete (Structure / Landowner)').length).toBeGreaterThanOrEqual(1)
    })

    // Flagged Incomplete badge rendered for both active branch and FLAG_INCOMPLETE audit entry
    expect(screen.getAllByText('Flagged Incomplete').length).toBeGreaterThanOrEqual(2)
    // RE_CAPTURE_FROM_REJECTED must NOT be misclassified as Stage Rejected
    expect(screen.getByText('RE CAPTURE FROM REJECTED')).toBeDefined()
    expect(screen.queryByText('Stage Rejected')).toBeNull()
    // Stepper keeps all 5 linear steps (Awaiting Dispatch .. Signed & Locked)
    expect(screen.getByText('Possession Sealed & Locked')).toBeDefined()
  })
})
