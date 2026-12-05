import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const {
  mockPathname,
  mockRouterPush,
  mockRouterRefresh,
  mockSetTheme,
  mockResolvedTheme,
} = vi.hoisted(() => ({
  mockPathname: { current: '/citizen' },
  mockRouterPush: vi.fn(),
  mockRouterRefresh: vi.fn(),
  mockSetTheme: vi.fn(),
  mockResolvedTheme: { current: 'light' as 'light' | 'dark' },
}))

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname.current,
  useRouter: () => ({
    push: mockRouterPush,
    refresh: mockRouterRefresh,
  }),
}))

vi.mock('next-themes', () => ({
  useTheme: () => ({
    resolvedTheme: mockResolvedTheme.current,
    setTheme: mockSetTheme,
  }),
}))

vi.mock('@/localization/components/LanguageSwitcher', () => ({
  LanguageSwitcher: ({ compact }: { compact?: boolean }) => (
    <div data-testid="language-switcher-mock" data-compact={String(Boolean(compact))} />
  ),
}))

vi.mock('next/image', () => ({
  default: ({ priority: _p, unoptimized: _u, ...props }: any) => <img {...props} alt={props.alt || ''} />,
}))

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (_key: string, fallback?: string) => fallback || _key,
}))

vi.mock('@/app/citizen/components/NomineeDashboardView', () => ({
  NomineeDashboardView: (props: any) => (
    <div data-testid="nominee-dashboard-mock" data-citizen-id={props.citizen?.id} />
  ),
}))

vi.mock('@/app/citizen/components/CitizenDocumentLockerCard', () => ({
  CitizenDocumentLockerCard: () => <div data-testid="doc-locker-mock" />,
}))

vi.mock('@/app/citizen/components/CitizenPaymentProgressDialog', () => ({
  CitizenPaymentProgressDialog: () => <div data-testid="payment-dialog-mock" />,
}))

vi.mock('@/shared/components/coalrr/DataTable', () => ({
  DataTable: ({ data = [] }: any) => (
    <div data-testid="mock-datatable">{data.length} rows</div>
  ),
}))

import { AuthProvider, useAuth } from '@/core/authorization/providers/AuthProvider'
import { CitizenDashboard } from '@/app/citizen/CitizenDashboard'
import { CitizenPossessionStatusCard } from '@/app/citizen/components/CitizenPossessionStatusCard'
import { CitizenHeader } from '@/app/citizen/components/CitizenHeader'
import CitizenNotificationsPage from '@/app/citizen/notifications/page'
import { PrismaClaimRepository } from '@/infrastructure/persistence/repositories/PrismaClaimRepository'
import { CitizenCapabilitiesService } from '@/application/services/citizen/CitizenCapabilitiesService'
import { db } from '@/lib/db'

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

function AuthProbe() {
  const { user, isLoading } = useAuth()
  return (
    <div>
      <span data-testid="auth-loading">{String(isLoading)}</span>
      <span data-testid="auth-user">{user ? user.id : 'null'}</span>
    </div>
  )
}

describe('Citizen Portal Optimization (Waves 1–3)', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockPathname.current = '/citizen'
    mockResolvedTheme.current = 'light'
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  describe('Wave 1: PrismaClaimRepository.findByCitizen photo_doc_id verification', () => {
    it('nulls out dangling photo_doc_id (e.g. DOC-PHOTO-001) missing in file_record while preserving valid IDs', async () => {
      vi.spyOn(db.form_i_claim, 'findMany').mockResolvedValueOnce([
        {
          id: 'claim-dangling',
          claim_code: 'CLM-1',
          photo_doc_id: 'DOC-PHOTO-001',
          form_i_claim_plot: [],
        } as any,
        {
          id: 'claim-valid',
          claim_code: 'CLM-2',
          photo_doc_id: null,
          form_i_claim_plot: [],
        } as any,
      ])

      vi.spyOn(db.file_attachment, 'findMany').mockResolvedValueOnce([
        { entity_id: 'claim-valid', file_id: 'file-real-uuid-1', module: 'LAND_LOSER_PHOTO' } as any,
      ])

      const fileRecordSpy = vi.spyOn(db.file_record, 'findMany').mockResolvedValueOnce([
        { file_id: 'file-real-uuid-1' } as any,
      ])

      const repo = new PrismaClaimRepository()
      const results = await repo.findByCitizen({ citizen_id: 'cit-1' })

      expect(fileRecordSpy).toHaveBeenCalledWith({
        where: {
          file_id: { in: ['DOC-PHOTO-001', 'file-real-uuid-1'] },
          is_active: true,
        },
        select: { file_id: true },
      })
      expect(results[0].photo_doc_id).toBeNull()
      expect(results[1].photo_doc_id).toBe('file-real-uuid-1')
    })
  })

  describe('Wave 1: AuthProvider route gating', () => {
    it('skips /api/auth/me on /citizen and /citizen/* routes', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ user: { id: 'staff-1' } }),
      })
      global.fetch = fetchMock as any

      mockPathname.current = '/citizen'
      const { rerender } = renderWithQueryClient(
        <AuthProvider>
          <AuthProbe />
        </AuthProvider>
      )

      expect(screen.getByTestId('auth-loading').textContent).toBe('false')
      expect(screen.getByTestId('auth-user').textContent).toBe('null')
      expect(fetchMock).not.toHaveBeenCalled()

      mockPathname.current = '/citizen/notifications'
      rerender(
        <QueryClientProvider client={new QueryClient()}>
          <AuthProvider>
            <AuthProbe />
          </AuthProvider>
        </QueryClientProvider>
      )
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('fetches /api/auth/me on enterprise dashboard routes', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ user: { id: 'staff-42' } }),
      })
      global.fetch = fetchMock as any
      mockPathname.current = '/'

      renderWithQueryClient(
        <AuthProvider>
          <AuthProbe />
        </AuthProvider>
      )

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith('/api/auth/me')
        expect(screen.getByTestId('auth-user').textContent).toBe('staff-42')
      })
    })
  })

  describe('Wave 1: CitizenHeader SSR unreadCount hydration & UI controls', () => {
    it('renders initialUnreadCount badge immediately without fetching notifications on mount', () => {
      const fetchMock = vi.fn()
      global.fetch = fetchMock as any

      renderWithQueryClient(
        <CitizenHeader
          citizen={{ id: 'cit-1', full_name: 'Asha Devi', pan_last4: '1234', kyc_status: 'VERIFIED' }}
          initialUnreadCount={4}
        />
      )

      expect(screen.getByText('4')).toBeDefined()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('renders language switcher & theme toggle (invoking setTheme) and removes User Manual link', () => {
      const { rerender } = renderWithQueryClient(
        <CitizenHeader
          citizen={{ id: 'cit-1', full_name: 'Asha Devi', pan_last4: '1234', kyc_status: 'VERIFIED' }}
          initialUnreadCount={0}
        />
      )

      expect(screen.getByTestId('language-switcher-mock').getAttribute('data-compact')).toBe('true')
      const themeBtn = screen.getByRole('button', { name: /Toggle dark mode/i })
      expect(themeBtn).toBeDefined()
      fireEvent.click(themeBtn)
      expect(mockSetTheme).toHaveBeenCalledWith('dark')

      expect(screen.queryByText(/User Manual/i)).toBeNull()
      expect(document.querySelector('a[href="/citizen/manual"]')).toBeNull()

      // Public visitor view also includes language switcher & theme toggle without User Manual
      mockResolvedTheme.current = 'dark'
      rerender(
        <QueryClientProvider client={new QueryClient()}>
          <CitizenHeader citizen={null} />
        </QueryClientProvider>
      )
      expect(screen.getByTestId('language-switcher-mock')).toBeDefined()
      fireEvent.click(screen.getByRole('button', { name: /Toggle dark mode/i }))
      expect(mockSetTheme).toHaveBeenCalledWith('light')
      expect(document.querySelector('a[href="/citizen/manual"]')).toBeNull()
    })
  })

  describe('Wave 2: CitizenCapabilitiesService PII minimization', () => {
    it('strips raw pan_number and mobile from returned citizen profile', async () => {
      const service = new CitizenCapabilitiesService(
        {
          findNomineePoolsForCitizen: vi.fn().mockResolvedValue([]),
          findEmploymentApplicationsByPanHash: vi.fn().mockResolvedValue([]),
          findSignedFormAAttachmentsByPoolIds: vi.fn().mockResolvedValue([]),
        } as any,
        { findByCitizen: vi.fn().mockResolvedValue([]) },
        { findByOwnerId: vi.fn().mockResolvedValue([]) },
        { findByCitizen: vi.fn().mockResolvedValue([]) }
      )

      const res = await service.getCapabilities({
        id: 'cit-1',
        name: 'Asha Devi',
        full_name: 'Asha Devi',
        pan_hash: 'hash-1',
        pan_last4: '1234',
        pan_number: 'ABCDE1234F',
        mobile: '9876543210',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      expect((res.citizen as any).pan_number).toBeUndefined()
      expect((res.citizen as any).mobile).toBeUndefined()
      expect(res.citizen.pan_number_masked).toBe('•••• 1234')
      expect(res.capabilities.persona).toBe('UNLINKED')
    })
  })

  describe('Wave 2: CitizenDashboard SSR hydration & payment-status gating', () => {
    it('renders immediately without spinner and fires zero mount APIs for PURE_NOMINEE with initialCapabilities & initialClaims', async () => {
      const fetchMock = vi.fn()
      global.fetch = fetchMock as any

      renderWithQueryClient(
        <CitizenDashboard
          fullName="Asha Devi"
          panLast4="1234"
          kycStatus="VERIFIED"
          initialClaims={[]}
          initialCapabilities={{
            land_owner_id: null,
            kyc_status: 'VERIFIED',
            claims: [],
            share_register_entries: [],
            nominee_pools: [{ pool_id: 'pool-1', pooled_acreage: 2.0 }],
            employment_applications: [],
            already_employed: false,
            persona: 'PURE_NOMINEE',
          }}
          citizenProfile={{ id: 'cit-1', pan_hash: 'hash-1' }}
        />
      )

      expect(screen.queryByText(/Loading your entitlements/i)).toBeNull()
      const nomineeMock = await screen.findByTestId('nominee-dashboard-mock')
      expect(nomineeMock.getAttribute('data-citizen-id')).toBe('cit-1')

      const calledUrls = fetchMock.mock.calls.map(([u]) => String(u))
      expect(calledUrls).not.toContain('/api/citizen/capabilities')
      expect(calledUrls).not.toContain('/api/citizen/claims')
      expect(calledUrls).not.toContain('/api/citizen/payment-status')
    })

    it('skips /api/citizen/payment-status for PAF_MEMBER and 0-claim PURE_LANDOWNER', () => {
      const fetchMock = vi.fn()
      global.fetch = fetchMock as any

      const { unmount } = renderWithQueryClient(
        <CitizenDashboard
          fullName="PAF Member"
          panLast4="5678"
          kycStatus="VERIFIED"
          initialClaims={[]}
          initialCapabilities={{
            land_owner_id: null,
            kyc_status: 'VERIFIED',
            claims: [],
            share_register_entries: [],
            paf_families: [{ paf_id: 'PAF-1', family_head_name: 'Head', members: [] }],
            already_employed: false,
            persona: 'PAF_MEMBER',
          }}
          citizenProfile={{ id: 'cit-paf', pan_hash: 'hash-paf' }}
        />
      )

      expect(screen.queryByText(/Loading your entitlements/i)).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
      unmount()

      renderWithQueryClient(
        <CitizenDashboard
          fullName="Zero Claim Owner"
          panLast4="9999"
          kycStatus="VERIFIED"
          initialClaims={[]}
          initialCapabilities={{
            land_owner_id: 'own-1',
            kyc_status: 'VERIFIED',
            claims: [],
            share_register_entries: [],
            already_employed: false,
            persona: 'PURE_LANDOWNER',
          }}
          citizenProfile={{ id: 'cit-zero', pan_hash: 'hash-zero' }}
        />
      )

      expect(screen.queryByText(/Loading your entitlements/i)).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  describe('Wave 2: CitizenPossessionStatusCard deferred fetch', () => {
    it('does not fetch /api/citizen/claims/[id]/possession until expanded', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          survey_status: 'COMPLETED',
          demarcation_status: 'DEMARCATED',
          encroachment_status: 'CLEAR',
          mutation_readiness: 'READY_FOR_S11_MUTATION',
          possession_status: 'SIGNED_LOCKED',
        }),
      })
      global.fetch = fetchMock as any

      renderWithQueryClient(
        <CitizenPossessionStatusCard claimId="claim-123" claimCode="CLM-123" />
      )

      expect(fetchMock).not.toHaveBeenCalled()

      const expandBtn = screen.getByRole('button', { name: /View Status/i })
      fireEvent.click(expandBtn)

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith('/api/citizen/claims/claim-123/possession')
        expect(screen.getByText('SIGNED_LOCKED')).toBeDefined()
        expect(screen.getByText('DEMARCATED')).toBeDefined()
      })
    })
  })

  describe('CitizenNotificationsPage consistent layout & mark-read actions', () => {
    it('renders max-w-7xl container, breadcrumb to /citizen, hero header banner, and handles mark read', async () => {
      const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        const s = String(url)
        if (s === '/api/citizen/notifications' && (!init || !init.method || init.method === 'GET')) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              unread_count: 1,
              notifications: [
                {
                  id: 'notif-1',
                  channel: 'IN_APP',
                  title: 'Form-III Notice Published',
                  message: 'Your Form-I claim has entered the 21-day publication window.',
                  status: 'SENT',
                  priority: 'HIGH',
                  created_at: '2026-12-01T10:00:00.000Z',
                  read_at: null,
                },
              ],
            }),
          }
        }
        if (s === '/api/citizen/notifications' && init?.method === 'PATCH') {
          return { ok: true, json: async () => ({ success: true }) }
        }
        throw new Error(`Unexpected fetch: ${s}`)
      })
      global.fetch = fetchMock as any

      const { container } = renderWithQueryClient(<CitizenNotificationsPage />)

      const outerContainer = container.firstElementChild as HTMLElement
      expect(outerContainer.className).toContain('max-w-7xl')

      const breadcrumb = screen.getByRole('navigation', { name: /Breadcrumb/i })
      const homeLink = breadcrumb.querySelector('a[href="/citizen"]')
      expect(homeLink).not.toBeNull()

      expect(screen.getByText('Citizen Alerts')).toBeDefined()
      expect(screen.getByRole('heading', { name: /Notification Center/i })).toBeDefined()

      const notifTitle = await screen.findByText('Form-III Notice Published')
      expect(notifTitle).toBeDefined()
      expect(screen.getByText('IN_APP')).toBeDefined()
      expect(screen.getByText('HIGH')).toBeDefined()

      const markAllBtn = screen.getByRole('button', { name: /Mark All Read/i })
      expect(markAllBtn).toBeDefined()

      const markReadBtn = screen.getByRole('button', { name: /^Mark Read$/i })
      fireEvent.click(markReadBtn)

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/citizen/notifications',
          expect.objectContaining({
            method: 'PATCH',
            body: JSON.stringify({ id: 'notif-1', action: 'mark_read' }),
          })
        )
      })
    })
  })
})
