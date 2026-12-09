// @vitest-environment jsdom
/**
 * Unit Tests — AllotmentDocketView (Wave 4 / Step 5 Screen 2)
 *
 * Covers:
 * - Header badges (status + civic amenities), PAF & Colony/Plot summary, 10-state stepper, and audit history timeline
 * - React Hook Form + AdvanceRnrAllotmentSchema validation (justification < 20 chars onTouched/onChange)
 * - Conditional deed_reg_no enforcement when advancing POSSESSION_GIVEN -> CLOSED
 * - Valid submission calling POST /api/rnr-payrolls/colony-allotment/[allotmentId]/advance
 */

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AllotmentDocketView } from '@/shared/components/coalrr/colonies/AllotmentDocketView'
import { RNR_ALLOTMENT_STATES } from '@/core/workflow/flows/rnr.flow'

const toastSuccessMock = vi.fn()
const toastErrorMock = vi.fn()

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccessMock(...args),
    error: (...args: unknown[]) => toastErrorMock(...args),
  },
}))

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode
    href: string
    [k: string]: unknown
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, fallbackOrParams?: string | Record<string, unknown>) =>
    typeof fallbackOrParams === 'string'
      ? fallbackOrParams
      : typeof fallbackOrParams?.defaultValue === 'string'
        ? fallbackOrParams.defaultValue
        : key,
}))

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverMock

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

function buildDocketFetchMock(options: {
  status: string
  civicAmenitiesCertified: boolean
  availableTransitions: Array<{
    action: string
    to: string
    allowed: boolean
    blockedReason?: string
    metadata?: { label?: string }
  }>
  claim?: {
    isClaimed: boolean
    claimedBy: number | null
    isClaimedByMe: boolean
  } | null
  onAdvance?: (body: Record<string, unknown>) => void
  onClaim?: (body: Record<string, unknown>) => void
}) {
  const states = Object.values(RNR_ALLOTMENT_STATES).map((code, idx) => ({
    state_code: code,
    label: code,
    order_seq: idx + 1,
    is_terminal: code === 'CLOSED' || code === 'CANCELLED',
  }))

  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = (init?.method || 'GET').toUpperCase()

    if (url === '/api/rnr-payrolls/colony-allotment/allot-uuid-100' && method === 'GET') {
      return new Response(
        JSON.stringify({
          data: {
            docket: {
              allotment_id: 'allot-uuid-100',
              allotment_ref: 'ALOT-COL-RC-01-100',
              paf_id: 'PAF-002',
              colony_code: 'COL-RC-01',
              plot_no: 'P-002',
              status: options.status,
              possession_status: options.status === 'POSSESSION_GIVEN' ? 'HANDED_OVER' : 'PENDING',
              possession_date: options.status === 'POSSESSION_GIVEN' ? '2026-11-20' : null,
              deed_reg_no: null,
              deed_reg_date: null,
              allotment_date: '2026-11-10',
              created_at: '2026-11-10T10:00:00.000Z',
              updated_at: '2026-11-15T12:00:00.000Z',
            },
            paf_family: {
              paf_id: 'PAF-002',
              family_head_name: 'Ramesh Prasad',
              category: 'DISPLACED_PAF',
              resettlement_option: 'PLOT',
              proj_cd: 'SBP',
            },
            colony: {
              colony_id: 'col-uuid-001',
              colony_code: 'COL-RC-01',
              colony_name: 'Sonepur Bazari R&R Colony Phase 1',
              status: 'ACTIVE',
              civic_amenities_certified: options.civicAmenitiesCertified,
              civic_amenities_certified_at: options.civicAmenitiesCertified
                ? '2026-11-12T09:00:00.000Z'
                : null,
            },
            plot: {
              id: 'plot-2',
              colony_code: 'COL-RC-01',
              plot_no: 'P-002',
              area_sqm: 100,
              status: 'RESERVED',
              possession_status: 'PENDING',
            },
            available_plots: [
              { id: 'plot-1', plot_no: 'P-001', area_sqm: 100, status: 'VACANT' },
              { id: 'plot-2', plot_no: 'P-002', area_sqm: 100, status: 'RESERVED' },
            ],
            civic_amenities_certified: options.civicAmenitiesCertified,
            workflow: {
              process: { id: 'proc-allot-100', current_state: options.status },
              states,
              availableTransitions: options.availableTransitions,
              claim:
                options.claim !== undefined
                  ? options.claim
                  : { isClaimed: true, claimedBy: null, isClaimedByMe: false },
            },
            history: [
              {
                id: 'hist-1',
                action: 'VERIFY_ELIGIBILITY',
                from_state: 'DRAFT',
                to_state: 'PAF_ELIGIBILITY_VERIFIED',
                actor_name: 'Unit Nodal Officer',
                actor_role: 'UNIT_RNR_OFFICER',
                justification: 'Confirmed displaced PAF eligibility and zero prior plot allotment.',
                created_at: '2026-11-11T08:30:00.000Z',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    if (
      url === '/api/rnr-payrolls/colony-allotment/allot-uuid-100/advance' &&
      method === 'POST'
    ) {
      const body = JSON.parse(String(init?.body || '{}'))
      options.onAdvance?.(body)
      return new Response(
        JSON.stringify({
          data: {
            allotment_id: 'allot-uuid-100',
            fromState: options.status,
            toState: body.toState,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    if (url === '/api/workflow/spine/claim' && method === 'POST') {
      const body = JSON.parse(String(init?.body || '{}'))
      options.onClaim?.(body)
      return new Response(
        JSON.stringify({
          ok: true,
          data: { id: body.processId, claimedBy: body.action === 'CLAIM' ? 101 : null },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    return new Response(JSON.stringify({ error: `Unhandled ${method} ${url}` }), { status: 404 })
  })
}

describe('AllotmentDocketView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders 10-state stepper, history timeline, validates >=20-char justification, and advances docket', async () => {
    const onAdvance = vi.fn()
    vi.stubGlobal(
      'fetch',
      buildDocketFetchMock({
        status: 'PAF_ELIGIBILITY_VERIFIED',
        civicAmenitiesCertified: false,
        availableTransitions: [
          {
            action: 'CONFIRM_DISPLACED',
            to: 'DISPLACED_STATUS_CONFIRMED',
            allowed: true,
            metadata: { label: 'Confirm Displaced Status' },
          },
          {
            action: 'RETURN',
            to: 'DRAFT',
            allowed: true,
            metadata: { label: 'Return to Draft' },
          },
        ],
        onAdvance,
      })
    )

    renderWithClient(<AllotmentDocketView allotmentId="allot-uuid-100" />)

    await waitFor(() => {
      expect(screen.getByTestId('docket-status-badge').textContent).toBe(
        'PAF_ELIGIBILITY_VERIFIED'
      )
      expect(screen.getByTestId('allotment-10state-stepper')).toBeTruthy()
      expect(screen.getByTestId('docket-history-timeline')).toBeTruthy()
    })

    // PAF details and history item visible
    expect(screen.getByText('Ramesh Prasad')).toBeTruthy()
    expect(
      screen.getByText('Confirmed displaced PAF eligibility and zero prior plot allotment.')
    ).toBeTruthy()

    // Trigger short justification -> validation error renders with role="alert"
    const justificationBox = screen.getByPlaceholderText(/Enter verification findings/i)
    fireEvent.change(justificationBox, { target: { value: 'short reason' } })
    fireEvent.blur(justificationBox)
    fireEvent.click(screen.getByRole('button', { name: /Confirm Displaced Status/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy()
    })
    expect(onAdvance).not.toHaveBeenCalled()

    // Enter valid >=20-char justification and submit
    fireEvent.change(justificationBox, {
      target: { value: 'Physical relocation verification completed by Unit surveyor.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Confirm Displaced Status/i }))

    await waitFor(() => {
      expect(onAdvance).toHaveBeenCalledTimes(1)
    })
    expect(onAdvance.mock.calls[0][0]).toMatchObject({
      action: 'CONFIRM_DISPLACED',
      toState: 'DISPLACED_STATUS_CONFIRMED',
      justification: 'Physical relocation verification completed by Unit surveyor.',
    })
    expect(toastSuccessMock).toHaveBeenCalled()
  })

  it('requires deed_reg_no when transitioning POSSESSION_GIVEN -> CLOSED', async () => {
    const onAdvance = vi.fn()
    vi.stubGlobal(
      'fetch',
      buildDocketFetchMock({
        status: 'POSSESSION_GIVEN',
        civicAmenitiesCertified: true,
        availableTransitions: [
          {
            action: 'CLOSE_DEED',
            to: 'CLOSED',
            allowed: true,
            metadata: { label: 'Register Deed & Close' },
          },
        ],
        onAdvance,
      })
    )

    renderWithClient(<AllotmentDocketView allotmentId="allot-uuid-100" />)

    await waitFor(() => {
      expect(screen.getByTestId('docket-status-badge').textContent).toBe('POSSESSION_GIVEN')
      expect(screen.getByPlaceholderText('e.g. DEED/ECL/2026/0042')).toBeTruthy()
    })

    const justificationBox = screen.getByPlaceholderText(/Enter verification findings/i)
    fireEvent.change(justificationBox, {
      target: { value: 'Title deed registered at Sub-Registrar office and verified.' },
    })

    // Click Close without deed_reg_no -> schema rejects with deed_reg_no error
    fireEvent.click(screen.getByRole('button', { name: /Register Deed & Close/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy()
    })
    expect(onAdvance).not.toHaveBeenCalled()

    // Enter deed_reg_no and submit -> POST succeeds
    const deedInput = screen.getByPlaceholderText('e.g. DEED/ECL/2026/0042')
    fireEvent.change(deedInput, { target: { value: 'DEED/ECL/2026/0091' } })
    fireEvent.click(screen.getByRole('button', { name: /Register Deed & Close/i }))

    await waitFor(() => {
      expect(onAdvance).toHaveBeenCalledTimes(1)
    })
    expect(onAdvance.mock.calls[0][0]).toMatchObject({
      action: 'CLOSE_DEED',
      toState: 'CLOSED',
      deed_reg_no: 'DEED/ECL/2026/0091',
    })
  })

  it('renders Claim to My Desk when unclaimed and posts CLAIM to /api/workflow/spine/claim', async () => {
    const onClaim = vi.fn()
    vi.stubGlobal(
      'fetch',
      buildDocketFetchMock({
        status: 'PAF_ELIGIBILITY_VERIFIED',
        civicAmenitiesCertified: false,
        availableTransitions: [
          {
            action: 'CONFIRM_DISPLACED',
            to: 'DISPLACED_STATUS_CONFIRMED',
            allowed: true,
            metadata: { label: 'Confirm Displaced Status' },
          },
        ],
        claim: { isClaimed: false, claimedBy: null, isClaimedByMe: false },
        onClaim,
      })
    )

    renderWithClient(<AllotmentDocketView allotmentId="allot-uuid-100" />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Claim to My Desk/i })).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: /Claim to My Desk/i }))

    await waitFor(() => {
      expect(onClaim).toHaveBeenCalledWith({
        processId: 'proc-allot-100',
        action: 'CLAIM',
      })
    })
    expect(toastSuccessMock).toHaveBeenCalled()
  })

  it('renders Claimed by You badge and Release button when claimed by current user', async () => {
    const onClaim = vi.fn()
    vi.stubGlobal(
      'fetch',
      buildDocketFetchMock({
        status: 'PAF_ELIGIBILITY_VERIFIED',
        civicAmenitiesCertified: false,
        availableTransitions: [
          {
            action: 'CONFIRM_DISPLACED',
            to: 'DISPLACED_STATUS_CONFIRMED',
            allowed: true,
            metadata: { label: 'Confirm Displaced Status' },
          },
        ],
        claim: { isClaimed: true, claimedBy: 101, isClaimedByMe: true },
        onClaim,
      })
    )

    renderWithClient(<AllotmentDocketView allotmentId="allot-uuid-100" />)

    await waitFor(() => {
      expect(screen.getByTestId('docket-claimed-badge').textContent).toContain('Claimed by You')
      expect(screen.getByRole('button', { name: /Release \/ Unclaim Desk/i })).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: /Release \/ Unclaim Desk/i }))

    await waitFor(() => {
      expect(onClaim).toHaveBeenCalledWith({
        processId: 'proc-allot-100',
        action: 'RELEASE',
      })
    })
  })
})
