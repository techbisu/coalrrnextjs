import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fetchClaims,
  fetchProjects,
  fetchForm2Batches,
  fetchForm3Batches,
  type Claim,
} from '@/shared/components/coalrr/claims/ClaimTypes'

const {
  mockRouterPush,
  mockRouterRefresh,
  mockToastError,
  mockToastSuccess,
  mockUseAuth,
  mockUseRole,
  mockUsePermission,
  mockNomineeDashboardView,
  mockDocumentUploaderProps,
} = vi.hoisted(() => ({
  mockRouterPush: vi.fn(),
  mockRouterRefresh: vi.fn(),
  mockToastError: vi.fn(),
  mockToastSuccess: vi.fn(),
  mockUseAuth: vi.fn(),
  mockUseRole: vi.fn(),
  mockUsePermission: vi.fn(),
  mockNomineeDashboardView: vi.fn(),
  mockDocumentUploaderProps: { current: null as any },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockRouterPush,
    refresh: mockRouterRefresh,
  }),
}))

vi.mock('sonner', () => ({
  toast: {
    error: mockToastError,
    success: mockToastSuccess,
    info: vi.fn(),
  },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (_key: string, fallback?: string) => fallback || _key,
}))

vi.mock('@/core/authorization/providers/AuthProvider', () => ({
  useAuth: () => mockUseAuth(),
}))

vi.mock('@/core/authorization/hooks/useRole', () => ({
  useRole: () => mockUseRole(),
}))

vi.mock('@/core/authorization/hooks/usePermission', () => ({
  usePermission: () => mockUsePermission(),
}))

vi.mock('@/app/citizen/components/NomineeDashboardView', () => ({
  NomineeDashboardView: (props: any) => {
    mockNomineeDashboardView(props)
    return <div data-testid="nominee-dashboard-mock" data-citizen-id={props.citizen?.id} />
  },
}))

vi.mock('@/app/citizen/components/CitizenDocumentLockerCard', () => ({
  CitizenDocumentLockerCard: () => <div data-testid="doc-locker-mock" />,
}))

vi.mock('@/app/citizen/components/CitizenPossessionStatusCard', () => ({
  CitizenPossessionStatusCard: () => <div data-testid="possession-card-mock" />,
}))

vi.mock('@/app/citizen/components/CitizenPaymentProgressDialog', () => ({
  CitizenPaymentProgressDialog: () => null,
  PaymentStatusBadge: ({ status }: { status?: string }) => <span>{status || 'Pending'}</span>,
}))

vi.mock('@/app/citizen/components/PaymentStatusBadge', () => ({
  PaymentStatusBadge: ({ status }: { status?: string }) => <span>{status || 'Pending'}</span>,
}))

vi.mock('@/shared/components/coalrr/DataTable', () => ({
  DataTable: ({ data = [], columns = [] }: any) => (
    <div data-testid="mock-datatable">
      {data.map((row: any) => (
        <div key={row.id} data-testid={`claim-row-${row.id}`}>
          <span>{row.claim_code}</span>
          <span>{row.claimant_name}</span>
          {columns.map((col: any) => (
            <span key={col.key}>{col.render ? col.render(row) : null}</span>
          ))}
        </div>
      ))}
    </div>
  ),
}))

vi.mock('@/shared/components/coalrr', () => ({
  DataTable: ({ data = [], columns = [] }: any) => (
    <div data-testid="mock-datatable">
      {data.map((row: any) => (
        <div key={row.id} data-testid={`claim-row-${row.id}`}>
          <span>{row.claim_code}</span>
          <span>{row.claimant_name}</span>
          {columns.map((col: any) => (
            <span key={col.key}>{col.render ? col.render(row) : null}</span>
          ))}
        </div>
      ))}
    </div>
  ),
  SectionCard: ({ title, children }: any) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
  DocumentWorkspaceModal: () => null,
  DocumentUploader: (props: any) => {
    mockDocumentUploaderProps.current = props
    return (
      <button
        type="button"
        data-testid="mock-uploader-trigger"
        onClick={() => props.onChange?.([{ file_name: 'raw-local-name.pdf' }])}
      >
        Upload Mock
      </button>
    )
  },
}))

import { FormIWizardView } from '@/shared/components/coalrr/views/FormIWizardView'
import { CitizenDashboard } from '@/app/citizen/CitizenDashboard'
import { FormIUploadWorkspaceModal } from '@/shared/components/coalrr/claims/FormIUploadWorkspaceModal'
import { FormISubmissionSuccessDialog } from '@/shared/components/coalrr/claims/FormISubmissionSuccessDialog'

function renderWithQueryClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
  )
}

describe('Plan 15.04 Shared Portal Separation & Hardening', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockUseAuth.mockReturnValue({ user: null })
    mockUseRole.mockReturnValue({
      hasRole: () => false,
      hasAnyRole: () => false,
    })
    mockUsePermission.mockReturnValue({
      hasPermission: () => false,
    })
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  describe('ClaimTypes.ts fetch helpers', () => {
    it('routes fetchClaims(true) strictly to /api/citizen/claims and normalizes missing fields', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          {
            id: 'clm-cit-1',
            claim_code: 'CLM-2026-101',
            claimant_name: 'Asha Devi',
            pan_number_masked: '•••• 1234',
            state: 'SUBMITTED',
            submitted_at: '2026-11-01T00:00:00Z',
            plots: [{ id: 'p1', plot_no: '45', khatian_no: '12', own_share_acres: 1.25 }],
          },
        ],
      })
      global.fetch = fetchMock as any

      const claims = await fetchClaims(true)
      expect(fetchMock).toHaveBeenCalledWith('/api/citizen/claims')
      expect(claims).toHaveLength(1)
      expect(claims[0].own_share_acres).toBe(1.25)
      expect(claims[0].plot_count).toBe(1)
      expect(claims[0].plot_number).toBe('45')
    })

    it('routes default fetchClaims() to /api/claims and short-circuits disabled staff queries', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [],
      })
      global.fetch = fetchMock as any

      await fetchClaims()
      expect(fetchMock).toHaveBeenCalledWith('/api/claims')

      fetchMock.mockClear()
      expect(await fetchProjects({ enabled: false })).toEqual([])
      expect(await fetchForm2Batches({ enabled: false })).toEqual([])
      expect(await fetchForm3Batches({ enabled: false })).toEqual([])
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  describe('FormIWizardView portal separation & exact PAN matching', () => {
    it('queries /api/citizen/claims, disables staff-only queries, and rejects substring PAN hash matches', async () => {
      const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
        const s = String(url)
        if (s === '/api/citizen/claims') {
          return {
            ok: true,
            json: async () => [
              {
                id: 'c-exact',
                claim_code: 'CLM-EXACT',
                claimant_name: 'Exact Owner',
                citizen_id_hash: 'hash_prefix_extended',
                state: 'SUBMITTED',
                plots: [],
              },
              {
                id: 'c-substring',
                claim_code: 'CLM-SUBSTR',
                claimant_name: 'Substring Collision',
                citizen_id_hash: 'hash_prefix',
                state: 'SUBMITTED',
                plots: [],
              },
              {
                id: 'c-meta-leak',
                claim_code: 'CLM-META',
                claimant_name: 'Meta Substring Collision',
                citizen_id_hash: 'unrelated_hash',
                meta: { notes: 'hash_prefix_extended' },
                state: 'SUBMITTED',
                plots: [],
              },
              {
                id: 'c-masked-dto',
                claim_code: 'CLM-MASKED',
                claimant_name: 'Server Masked DTO',
                pan_number_masked: '•••• 1234',
                state: 'SUBMITTED',
                plots: [],
              },
            ],
          }
        }
        if (s === '/api/citizen/claims/form-iii-batch') {
          return { ok: true, json: async () => ({ notices: [] }) }
        }
        throw new Error(`Unexpected staff fetch in citizen mode: ${s}`)
      })
      global.fetch = fetchMock as any

      renderWithQueryClient(
        <FormIWizardView
          initialMode="list"
          allowApply={true}
          citizenProfile={{
            id: 'cit-100',
            pan_hash: 'hash_prefix_extended',
            pan_last4: '1234',
          }}
        />
      )

      await waitFor(() => {
        expect(screen.getByTestId('claim-row-c-exact')).toBeDefined()
      })
      expect(screen.getByTestId('claim-row-c-masked-dto')).toBeDefined()
      expect(screen.queryByTestId('claim-row-c-substring')).toBeNull()
      expect(screen.queryByTestId('claim-row-c-meta-leak')).toBeNull()

      const calledUrls = fetchMock.mock.calls.map(([u]) => String(u))
      expect(calledUrls).toContain('/api/citizen/claims')
      expect(calledUrls).not.toContain('/api/claims')
      expect(calledUrls).not.toContain('/api/projects')
      expect(calledUrls.some((u) => u.includes('/api/document-engine/instances'))).toBe(false)
    })

    it('keeps staff mode routed to /api/claims and staff queries when allowApply=false', async () => {
      mockUseAuth.mockReturnValue({
        user: { id: 'staff-1', tenant_id: 'ecl', roles: ['surveyor'], permissions: ['claim.view'] },
      })
      mockUseRole.mockReturnValue({
        hasRole: (r: string) => r === 'surveyor',
        hasAnyRole: () => false,
      })

      const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
        ok: true,
        json: async () => [],
      }))
      global.fetch = fetchMock as any

      renderWithQueryClient(<FormIWizardView initialMode="list" allowApply={false} />)

      await waitFor(() => {
        const urls = fetchMock.mock.calls.map(([u]) => String(u))
        expect(urls).toContain('/api/claims')
        expect(urls).toContain('/api/projects')
        expect(urls).toContain('/api/document-engine/instances?template_code=FORM_II')
        expect(urls).toContain('/api/document-engine/instances?template_code=FORM_III')
      })
      expect(screen.queryByText('New Form-I Claim')).toBeNull()
    })
  })

  describe('CitizenDashboard CTA redirect & NomineeDashboardView citizen.id', () => {
    it('routes unverified CTA to /citizen/profile and passes citizenProfile.id to NomineeDashboardView', async () => {
      const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
        const s = String(url)
        if (s === '/api/citizen/capabilities') {
          return {
            ok: true,
            json: async () => ({
              capabilities: {
                land_owner_id: null,
                kyc_status: 'UNVERIFIED',
                claims: [],
                share_register_entries: [],
                nominee_pools: [],
                employment_applications: [],
                already_employed: false,
                persona: 'UNLINKED',
              },
            }),
          }
        }
        return { ok: true, json: async () => [] }
      })
      global.fetch = fetchMock as any

      renderWithQueryClient(
        <CitizenDashboard
          fullName="Rameshwar Mahato"
          panLast4="1234"
          kycStatus="UNVERIFIED"
          citizenProfile={{ id: 'cit-uuid-999', pan_hash: 'panhash999' }}
        />
      )

      const ctaBtn = await screen.findByRole('button', { name: /Complete KYC to Apply/i })
      fireEvent.click(ctaBtn)
      expect(mockRouterPush).toHaveBeenCalledWith('/citizen/profile')

      const calledUrls = fetchMock.mock.calls.map(([u]) => String(u))
      expect(calledUrls).toContain('/api/citizen/claims')
      expect(calledUrls).not.toContain('/api/claims')
    })

    it('passes citizenProfile.id (never fullName) to NomineeDashboardView for PURE_NOMINEE', async () => {
      const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
        const s = String(url)
        if (s === '/api/citizen/capabilities') {
          return {
            ok: true,
            json: async () => ({
              capabilities: {
                land_owner_id: null,
                kyc_status: 'VERIFIED',
                claims: [],
                share_register_entries: [],
                nominee_pools: [{ pool_id: 'pool-1', pooled_acreage: 2.0 }],
                employment_applications: [],
                already_employed: false,
                persona: 'PURE_NOMINEE',
              },
            }),
          }
        }
        return { ok: true, json: async () => [] }
      })
      global.fetch = fetchMock as any

      renderWithQueryClient(
        <CitizenDashboard
          fullName="Rameshwar Mahato"
          panLast4="1234"
          kycStatus="VERIFIED"
          citizenProfile={{ id: 'cit-uuid-777', pan_hash: 'panhash777' }}
        />
      )

      const nomineeMock = await screen.findByTestId('nominee-dashboard-mock', {}, { timeout: 5000 })
      expect(nomineeMock.getAttribute('data-citizen-id')).toBe('cit-uuid-777')
      expect(mockNomineeDashboardView).toHaveBeenCalled()
      expect(mockNomineeDashboardView.mock.calls[0][0].citizen.id).toBe('cit-uuid-777')
    })
  })

  describe('FormIUploadWorkspaceModal & FormISubmissionSuccessDialog', () => {
    const sampleClaim: Claim = {
      id: 'claim/123?x=1',
      claim_code: 'CLM-2026-001',
      claimant_name: 'Rameshwar Mahato',
      plot_id: 'plot-1',
      plot_number: '101',
      mouza: 'Amritnagar',
      land_type: 'BAID',
      own_share_acres: 1.5,
      opted_monetary_in_lieu_of_employment: false,
      state: 'SUBMITTED',
      submitted_at: '2026-11-01T00:00:00Z',
      transparency_window_ends_at: null,
      daysRemaining: null,
      entry_ts: '2026-11-01T00:00:00Z',
    }

    it('rejects saving when signedDoc[0] has file_name without a persisted id', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: false }),
      })
      global.fetch = fetchMock as any

      renderWithQueryClient(
        <FormIUploadWorkspaceModal claim={sampleClaim} onClose={vi.fn()} />
      )

      fireEvent.click(screen.getByTestId('mock-uploader-trigger'))
      fireEvent.click(screen.getByRole('button', { name: /Submit Signed Document/i }))

      await waitFor(() => {
        expect(mockToastError).toHaveBeenCalledWith(
          expect.stringContaining('missing a persisted file ID')
        )
      })
      expect(
        fetchMock.mock.calls.some(([u]) => String(u).includes('/api/claims/'))
      ).toBe(false)
    })

    it('encodes claim.id safely and shows visible error toast on failed acknowledgment download', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ error: 'Forbidden' }),
      })
      global.fetch = fetchMock as any

      render(
        <FormISubmissionSuccessDialog
          claim={sampleClaim}
          isCitizenPortal={true}
          onClose={vi.fn()}
          onProceedToUpload={vi.fn()}
        />
      )

      expect(screen.getByText('Return to Citizen Dashboard (Upload Later)')).toBeDefined()

      fireEvent.click(screen.getByRole('button', { name: /Download Acknowledgment Receipt/i }))

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/claims/claim%2F123%3Fx%3D1/acknowledgment'
        )
        expect(mockToastError).toHaveBeenCalledWith('Forbidden')
      })
    })
  })
})
