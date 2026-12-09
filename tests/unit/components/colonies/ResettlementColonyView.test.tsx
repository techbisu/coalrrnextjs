// @vitest-environment jsdom
/**
 * Unit Tests — ResettlementColonyView (Wave 4 / Step 5 Screen 1)
 *
 * Covers:
 * - Approval banner & workflow status badge + disabled allotment lock until ACTIVE
 * - Justification validation (< 20 chars) + colony workflow /advance POST
 * - HQ_VETTING rendering offline ManualMilestonePanel
 * - ACTIVE + uncertified civic amenities rendering "Certify Civic Amenities" -> /certify-amenities POST
 * - Clicking VACANT plot when ACTIVE opens pairing modal -> creates DRAFT docket via POST /api/rnr-payrolls/colony-allotment
 * - Allotment Dockets table rendering dockets and /resettlement-colony/dockets/[allotmentId] Open Docket links
 */

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ResettlementColonyView } from '@/shared/components/coalrr/views/ResettlementColonyView'

const toastSuccessMock = vi.fn()
const toastErrorMock = vi.fn()
const searchParamsGetMock = vi.fn<(key: string) => string | null>(() => null)

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => ({
    get: (key: string) => searchParamsGetMock(key),
  }),
  usePathname: () => '/resettlement-colony',
}))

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

vi.mock('@/core/authorization/hooks', () => ({
  usePermission: () => ({
    hasPermission: () => true,
    hasAnyPermission: () => true,
    hasAllPermissions: () => true,
    permissions: ['*'],
  }),
  useRole: () => ({
    hasRole: () => true,
    hasAnyRole: () => true,
    hasAllRoles: () => true,
    roles: ['AREA_NODAL_OFFICER', 'HQ_LRE_OFFICER'],
  }),
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, fallbackOrParams?: string | Record<string, unknown>) =>
    typeof fallbackOrParams === 'string'
      ? fallbackOrParams
      : typeof fallbackOrParams?.defaultValue === 'string'
        ? fallbackOrParams.defaultValue
        : key,
}))

vi.mock('@/shared/components/coalrr/colonies/CreateColonyDialog', () => ({
  CreateColonyDialog: () => <div data-testid="create-colony-dialog-stub" />,
}))

vi.mock('@/shared/components/coalrr/ManualMilestonePanel', () => ({
  ManualMilestonePanel: ({
    entityType,
    entityId,
  }: {
    entityType: string
    entityId: string
  }) => (
    <div data-testid="manual-milestone-panel-stub">
      Milestones:{entityType}:{entityId}
    </div>
  ),
}))

vi.mock('@/core/checklist/components/GenericChecklistWorkspace', () => ({
  GenericChecklistWorkspace: ({
    moduleCode,
    checkableType,
    checkableId,
    onChanged,
  }: {
    moduleCode?: string
    checkableType?: string
    checkableId: string
    onChanged?: () => void
  }) => (
    <div data-testid="generic-checklist-workspace-stub">
      Checklist:{moduleCode}:{checkableType}:{checkableId}
      {onChanged && (
        <button type="button" onClick={onChanged}>
          Trigger Checklist Change
        </button>
      )}
    </div>
  ),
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

function buildFetchMock(options: {
  status: string
  civicAmenitiesCertified?: boolean
  availableTransitions?: Array<{
    action: string
    to: string
    allowed: boolean
    blockedReason?: string
    metadata?: { label?: string }
  }>
  onAdvance?: (url: string, body: Record<string, unknown>) => void
  onCertify?: (url: string) => void
  onAllot?: (url: string, body: Record<string, unknown>) => void
}) {
  const colonyId = 'col-uuid-001'
  const colonyCode = 'COL-RC-01'
  const summary = {
    colony_id: colonyId,
    colony_code: colonyCode,
    colony_name: 'Sonepur Bazari R&R Colony Phase 1',
    proj_cd: 'SBP',
    status: options.status,
    civic_amenities_certified: Boolean(options.civicAmenitiesCertified),
    civic_amenities_certified_at: null,
    total_plots: 4,
    counts: {
      total: 4,
      vacant: 1,
      reserved: 1,
      allotted: 1,
      handed_over: 1,
    },
  }

  const plots = [
    {
      id: 'plot-1',
      colony_code: colonyCode,
      plot_no: 'P-001',
      area_sqm: 100,
      status: 'VACANT',
      allotment: null,
    },
    {
      id: 'plot-2',
      colony_code: colonyCode,
      plot_no: 'P-002',
      area_sqm: 100,
      status: 'RESERVED',
      allotment: {
        allotment_id: 'allot-2',
        paf_id: 'PAF-002',
        allotment_ref: 'ALOT-COL-002',
        paf_head_name: 'Ramesh Prasad',
        allotment_date: '2026-11-01',
        possession_status: 'PENDING',
      },
    },
    {
      id: 'plot-3',
      colony_code: colonyCode,
      plot_no: 'P-003',
      area_sqm: 100,
      status: 'ALLOTTED',
      allotment: {
        allotment_id: 'allot-3',
        paf_id: 'PAF-003',
        allotment_ref: 'ALOT-COL-003',
        paf_head_name: 'Suresh Majhi',
        allotment_date: '2026-10-15',
        possession_status: 'PENDING',
      },
    },
    {
      id: 'plot-4',
      colony_code: colonyCode,
      plot_no: 'P-004',
      area_sqm: 100,
      status: 'HANDED_OVER',
      allotment: {
        allotment_id: 'allot-4',
        paf_id: 'PAF-004',
        allotment_ref: 'ALOT-COL-004',
        paf_head_name: 'Kalyani Devi',
        allotment_date: '2026-10-01',
        possession_status: 'HANDED_OVER',
      },
    },
  ]

  const dockets = [
    {
      allotment_id: 'allot-uuid-100',
      allotment_ref: 'ALOT-COL-RC-01-100',
      paf_id: 'PAF-002',
      paf_head_name: 'Ramesh Prasad',
      plot_no: 'P-002',
      status: 'PLOT_SELECTED',
      possession_status: 'PENDING',
      deed_reg_no: null,
      created_at: '2026-11-10T10:00:00.000Z',
    },
  ]

  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = (init?.method || 'GET').toUpperCase()

    if (url === '/api/rnr-payrolls/colonies' && method === 'GET') {
      return new Response(JSON.stringify({ data: [summary] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    if (url === `/api/rnr-payrolls/colonies/${colonyCode}` && method === 'GET') {
      return new Response(
        JSON.stringify({
          data: {
            ...summary,
            plots,
            allotment_dockets: dockets,
            workflow: {
              process: { id: 'proc-col-1', current_state: options.status },
              availableTransitions: options.availableTransitions ?? [],
              claim: { isClaimed: true },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    if (url.startsWith('/api/milestones/') && method === 'GET') {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    if (url === `/api/rnr-payrolls/colonies/${colonyCode}/eligible-pafs` && method === 'GET') {
      return new Response(
        JSON.stringify({
          data: [
            {
              paf_id: 'PAF-ELIG-01',
              family_head_name: 'Mahendra Mandal',
              category: 'DISPLACED_PAF',
              members_count: 5,
              proj_cd: 'SBP',
              resettlement_option: 'PLOT',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    if (url === `/api/rnr-payrolls/colonies/${colonyCode}/advance` && method === 'POST') {
      const body = JSON.parse(String(init?.body || '{}'))
      options.onAdvance?.(url, body)
      return new Response(
        JSON.stringify({
          data: { fromState: options.status, toState: body.toState || 'UNIT_SUBMITTED' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    if (url === `/api/rnr-payrolls/colonies/${colonyCode}/certify-amenities` && method === 'POST') {
      options.onCertify?.(url)
      return new Response(
        JSON.stringify({ data: { colony_code: colonyCode, civic_amenities_certified: true } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    if (url === '/api/rnr-payrolls/colony-allotment' && method === 'POST') {
      const body = JSON.parse(String(init?.body || '{}'))
      options.onAllot?.(url, body)
      return new Response(
        JSON.stringify({
          data: {
            allotment_id: 'allot-draft-999',
            allotment_ref: 'ALOT-COL-RC-01-P-001',
            paf_id: body.paf_id,
            colony_code: colonyCode,
            plot_no: body.plot_no,
            status: 'DRAFT',
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    }

    return new Response(JSON.stringify({ error: `Unhandled ${method} ${url}` }), { status: 404 })
  })
}

describe('ResettlementColonyView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    searchParamsGetMock.mockReturnValue(null)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('displays approval banner, locks plot allotment when PENDING_APPROVAL, enforces >=20-char justification and advances colony', async () => {
    const onAdvance = vi.fn()
    vi.stubGlobal(
      'fetch',
      buildFetchMock({
        status: 'PENDING_APPROVAL',
        availableTransitions: [
          {
            action: 'SUBMIT',
            to: 'UNIT_SUBMITTED',
            allowed: true,
            metadata: { label: 'Submit to Area Office' },
          },
        ],
        onAdvance,
      })
    )

    renderWithClient(<ResettlementColonyView />)

    await waitFor(() => {
      expect(screen.getByTestId('colony-approval-banner')).toBeTruthy()
      expect(screen.getByTestId('colony-status-badge').textContent).toBe('PENDING_APPROVAL')
    })

    // Allotment lock notice + vacant plot locked
    expect(screen.getByText('Plot Allotment Disabled Until Colony is ACTIVE')).toBeTruthy()
    expect(screen.getByText('Awaiting Colony Activation')).toBeTruthy()

    // Click Submit to Area Office -> dialog opens
    fireEvent.click(screen.getByRole('button', { name: /Submit to Area Office/i }))
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Record site inspection, vetting observations/i)).toBeTruthy()
    })

    // Try submitting with < 20 chars justification -> blocked by Zod validation
    const textarea = screen.getByPlaceholderText(/Record site inspection, vetting observations/i)
    fireEvent.change(textarea, { target: { value: 'Too short' } })
    fireEvent.blur(textarea)
    fireEvent.click(screen.getByRole('button', { name: /Submit Transition/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy()
    })
    expect(onAdvance).not.toHaveBeenCalled()

    // Provide >= 20 chars -> posts to /advance
    fireEvent.change(textarea, {
      target: { value: 'Colony layout demarcation verified at Unit level for Area vetting.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Submit Transition/i }))

    await waitFor(() => {
      expect(onAdvance).toHaveBeenCalledTimes(1)
    })
    expect(onAdvance.mock.calls[0][1]).toMatchObject({
      action: 'SUBMIT',
      toState: 'UNIT_SUBMITTED',
    })
  })

  it('renders offline ManualMilestonePanel when colony is in HQ_VETTING', async () => {
    vi.stubGlobal(
      'fetch',
      buildFetchMock({
        status: 'HQ_VETTING',
        availableTransitions: [
          {
            action: 'APPROVE',
            to: 'ACTIVE',
            allowed: false,
            blockedReason: 'RNR_CMD_SANCTION milestone required',
            metadata: { label: 'Activate Colony' },
          },
        ],
      })
    )

    renderWithClient(<ResettlementColonyView />)

    await waitFor(() => {
      expect(screen.getByTestId('manual-milestone-panel-stub')).toBeTruthy()
    })
    expect(screen.getByTestId('manual-milestone-panel-stub').textContent).toContain(
      'rnr_colony:col-uuid-001'
    )
  })

  it('allows certifying civic amenities and initiating a DRAFT allotment docket when colony is ACTIVE', async () => {
    const onCertify = vi.fn()
    const onAllot = vi.fn()
    vi.stubGlobal(
      'fetch',
      buildFetchMock({
        status: 'ACTIVE',
        civicAmenitiesCertified: false,
        onCertify,
        onAllot,
      })
    )

    renderWithClient(<ResettlementColonyView />)

    // Banner shows ACTIVE + Amenities Pending + Certify button + Dockets table link
    await waitFor(() => {
      expect(screen.getByTestId('colony-status-badge').textContent).toBe('ACTIVE')
      expect(screen.getByRole('button', { name: /Certify Civic Amenities/i })).toBeTruthy()
    })

    // Dockets table shows existing docket and link to /resettlement-colony/dockets/allot-uuid-100
    const existingOpenLinks = screen.getAllByRole('link', { name: /Open Docket/i })
    expect(existingOpenLinks[0].getAttribute('href')).toBe(
      '/resettlement-colony/dockets/allot-uuid-100'
    )

    // Certify civic amenities triggers POST /certify-amenities
    fireEvent.click(screen.getByRole('button', { name: /Certify Civic Amenities/i }))
    await waitFor(() => {
      expect(onCertify).toHaveBeenCalledWith(
        '/api/rnr-payrolls/colonies/COL-RC-01/certify-amenities'
      )
    })

    // Click VACANT plot P-001 -> opens pairing modal -> creates DRAFT docket
    const vacantCta = screen.getByText('Initiate Allotment Docket')
    fireEvent.click(vacantCta)

    await waitFor(() => {
      expect(screen.getByText('Mahendra Mandal')).toBeTruthy()
    })

    fireEvent.click(screen.getByText('Mahendra Mandal'))
    fireEvent.click(screen.getByRole('button', { name: /Initiate DRAFT Docket/i }))

    await waitFor(() => {
      expect(onAllot).toHaveBeenCalledTimes(1)
    })
    expect(onAllot.mock.calls[0][1]).toMatchObject({
      paf_id: 'PAF-ELIG-01',
      colony_code: 'COL-RC-01',
      plot_no: 'P-001',
    })

    // Created DRAFT docket banner renders direct navigation link to the Docket screen
    await waitFor(() => {
      const docketLinks = screen.getAllByRole('link', { name: /Open Docket/i })
      const hrefs = docketLinks.map((a) => a.getAttribute('href'))
      expect(hrefs).toContain('/resettlement-colony/dockets/allot-draft-999')
    })
  })

  it('wires GenericChecklistWorkspace for RNR_COLONY with activeColony.colony_id and selects colony from ?colony= query param', async () => {
    searchParamsGetMock.mockImplementation((key: string) =>
      key === 'colony' ? 'COL-RC-02' : null
    )

    const colony1 = {
      colony_id: 'col-uuid-001',
      colony_code: 'COL-RC-01',
      colony_name: 'Sonepur Bazari R&R Colony Phase 1',
      proj_cd: 'SBP',
      status: 'PENDING_APPROVAL',
      civic_amenities_certified: false,
      total_plots: 1,
      counts: { total: 1, vacant: 1, reserved: 0, allotted: 0, handed_over: 0 },
    }
    const colony2 = {
      colony_id: 'col-uuid-002',
      colony_code: 'COL-RC-02',
      colony_name: 'Bankola Model R&R Colony',
      proj_cd: 'BNK',
      status: 'UNIT_SUBMITTED',
      civic_amenities_certified: false,
      total_plots: 1,
      counts: { total: 1, vacant: 1, reserved: 0, allotted: 0, handed_over: 0 },
    }

    let detailFetchesForColony2 = 0
    const onClaim = vi.fn()

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = (init?.method || 'GET').toUpperCase()

        if (url === '/api/rnr-payrolls/colonies' && method === 'GET') {
          return new Response(JSON.stringify({ data: [colony1, colony2] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        if (url === '/api/rnr-payrolls/colonies/COL-RC-02' && method === 'GET') {
          detailFetchesForColony2 += 1
          return new Response(
            JSON.stringify({
              data: {
                ...colony2,
                plots: [],
                allotment_dockets: [],
                workflow: {
                  process: { id: 'proc-col-2', state: 'UNIT_SUBMITTED', claimedBy: null },
                  availableTransitions: [],
                  claim: { isClaimed: false, claimedBy: null, isClaimedByMe: false },
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        }

        if (url === '/api/workflow/spine/claim' && method === 'POST') {
          const body = JSON.parse(String(init?.body || '{}'))
          onClaim(body)
          return new Response(JSON.stringify({ ok: true, data: { id: body.processId } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        return new Response(JSON.stringify({ error: `Unhandled ${method} ${url}` }), { status: 404 })
      })
    )

    renderWithClient(<ResettlementColonyView />)

    await waitFor(() => {
      expect(screen.getByTestId('colony-status-badge').textContent).toBe('UNIT_SUBMITTED')
      expect(screen.getByTestId('generic-checklist-workspace-stub').textContent).toContain(
        'Checklist:RNR_COLONY:rnr_colony:col-uuid-002'
      )
    })

    // Clicking Checklist onChanged invalidates colony-detail and triggers refetch
    const fetchesBefore = detailFetchesForColony2
    fireEvent.click(screen.getByRole('button', { name: /Trigger Checklist Change/i }))
    await waitFor(() => {
      expect(detailFetchesForColony2).toBeGreaterThan(fetchesBefore)
    })

    // Unclaimed colony renders Claim to My Desk and posts uppercase CLAIM
    fireEvent.click(screen.getByRole('button', { name: /Claim to My Desk/i }))
    await waitFor(() => {
      expect(onClaim).toHaveBeenCalledWith({
        processId: 'proc-col-2',
        action: 'CLAIM',
      })
    })
  })
})
