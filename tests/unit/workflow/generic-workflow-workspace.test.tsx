import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  GenericWorkflowHeroHeader,
  GenericWorkflowKpiStrip,
  GenericWorkflowActionCenter,
  GenericWorkflowWorkspace,
} from '@/shared/components/coalrr/workflow'
import { Layers, FileText, CheckCircle2, IndianRupee, Users } from 'lucide-react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}))

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (_key: string, fallback?: string | any) =>
    typeof fallback === 'string' ? fallback : fallback?.defaultValue || _key,
}))

vi.mock('@/core/authorization/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: '42', name: 'Alok Kumar', roles: ['LandOfficer'] },
  }),
}))

vi.mock('@/core/authorization/hooks/useRole', () => ({
  useRole: () => ({
    hasRole: (role: string) => role === 'LandOfficer',
    hasAnyRole: (roles: string[]) => roles.includes('LandOfficer'),
    hasAllRoles: (roles: string[]) => roles.length === 1 && roles[0] === 'LandOfficer',
  }),
}))

vi.mock('@/core/authorization/hooks/usePermission', () => ({
  usePermission: () => ({
    hasPermission: () => true,
    hasAnyPermission: () => true,
    hasAllPermissions: () => true,
  }),
}))

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

describe('Universal Workflow UI/UX Component Suite (GenericWorkflowWorkspace)', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/header-summary')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: {
              currentState: {
                stateCode: 'AreaVetting',
                label: 'Area Level Vetting',
                color: 'bg-amber-100 text-amber-800 border-amber-300',
              },
              holder: {
                desks: ['Area Land Office'],
                users: [{ id: 42, name: 'Alok Kumar', email: 'alok@coal.in' }],
                vacantCount: 0,
                sinceTs: Date.now() - 3600000,
              },
              sla: {
                isOverdue: false,
              },
            },
          }),
        })
      }

      if (url.includes('/spine/readiness')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: {
              isReady: true,
              gates: [
                { gate: 'landValuation', name: 'Land Valuation', passed: true },
                { gate: 'titleScrutiny', name: 'Title Scrutiny', passed: true },
              ],
            },
          }),
        })
      }

      if (url.includes('/spine/route')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: {
              routes: [
                { action: 'FORWARD', from: 'AreaVetting', to: 'HqSanction', allowed: true },
                { action: 'RETURN', from: 'AreaVetting', to: 'UnitSubmitted', allowed: true },
              ],
            },
          }),
        })
      }

      return Promise.resolve({ ok: true, json: async () => ({}) })
    })
  })

  describe('GenericWorkflowHeroHeader', () => {
    it('renders polymorphic breadcrumbs, title, code, state badge, desk chip, and action toolbar', async () => {
      const Wrapper = createWrapper()
      render(
        <GenericWorkflowHeroHeader
          entityType="form_i_claim"
          entityId="claim-uuid-99"
          entityCode="CLM-2026-001"
          title="Ramesh Soren Title Claim"
          subtitle="Plot 45, Mouza Topa"
          breadcrumbs={[
            { label: 'Claims Register', href: '/claims' },
            { label: 'CLM-2026-001' },
          ]}
        />,
        { wrapper: Wrapper }
      )

      expect(screen.getByText('Claims Register')).toBeDefined()
      expect(screen.getByText('Ramesh Soren Title Claim')).toBeDefined()
      expect(screen.getAllByText(/CLM-2026-001/).length).toBeGreaterThanOrEqual(1)
      expect(screen.getByText('Plot 45, Mouza Topa')).toBeDefined()

      await waitFor(() => {
        expect(screen.getByText('With:')).toBeDefined()
        expect(screen.getByText(/Area Land Office/)).toBeDefined()
        expect(screen.getByText('Alok Kumar')).toBeDefined()
      })

      expect(screen.getByText('Forward')).toBeDefined()
      expect(screen.getByLabelText('More Actions')).toBeDefined()
      expect(screen.getByText('File Repository')).toBeDefined()
    })

    it('deduplicates entityCode chip when title matches entityCode', async () => {
      const Wrapper = createWrapper()
      render(
        <GenericWorkflowHeroHeader
          entityType="acq_land_schedule"
          entityId="prop-uuid-1"
          entityCode="PROP-2026-001"
          title="PROP-2026-001"
        />,
        { wrapper: Wrapper }
      )

      // Title should be present
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('PROP-2026-001')
      // Code chip in parentheses "(PROP-2026-001)" should NOT be rendered
      expect(screen.queryByText('(PROP-2026-001)')).toBeNull()
    })
  })

  describe('GenericWorkflowKpiStrip', () => {
    it('renders standardized responsive stat tiles with custom labels, values, and icons', () => {
      render(
        <GenericWorkflowKpiStrip
          tiles={[
            { label: 'Claimed Land', value: '4.25 Ac', icon: Layers, accent: 'slate' },
            { label: 'Approved Share', value: '3.10 Ac', icon: CheckCircle2, accent: 'emerald' },
            { label: 'Award Est.', value: '₹ 12.50 Lakh', icon: IndianRupee, accent: 'amber' },
            { label: 'Family Members', value: 5, icon: Users, accent: 'slate' },
          ]}
        />
      )

      expect(screen.getByText('Claimed Land')).toBeDefined()
      expect(screen.getByText('4.25 Ac')).toBeDefined()
      expect(screen.getByText('Approved Share')).toBeDefined()
      expect(screen.getByText('3.10 Ac')).toBeDefined()
      expect(screen.getByText('Award Est.')).toBeDefined()
      expect(screen.getByText('₹ 12.50 Lakh')).toBeDefined()
    })
  })

  describe('GenericWorkflowActionCenter', () => {
    it('surfaces assigned desk, readiness gate status, and workflow transition triggers', async () => {
      const Wrapper = createWrapper()
      render(
        <GenericWorkflowActionCenter
          entityType="employment_application"
          entityId="app-uuid-12"
        />,
        { wrapper: Wrapper }
      )

      expect(screen.getByText('Workflow Action Center')).toBeDefined()

      await waitFor(() => {
        expect(screen.getByText(/Area Land Office/)).toBeDefined()
        expect(screen.getByText('Alok Kumar')).toBeDefined()
        expect(screen.getByText('Ready')).toBeDefined()
      })

      expect(screen.getByText('Forward to Next Stage')).toBeDefined()
      expect(screen.getByText('Return')).toBeDefined()
      expect(screen.queryByText('Review')).toBeNull()
    })

    it('renders Review button only when spine routes include REQUEST_REVIEW', async () => {
      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/header-summary')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              data: {
                currentState: {
                  stateCode: 'AreaVetting',
                  label: 'Area Level Vetting',
                  color: '',
                },
                holder: {
                  desks: ['Area Land Office'],
                  users: [{ id: 42, name: 'Alok Kumar', email: 'alok@coal.in' }],
                  vacantCount: 0,
                  sinceTs: Date.now() - 3600000,
                },
                sla: { isOverdue: false },
              },
            }),
          })
        }
        if (url.includes('/spine/readiness')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ data: { isReady: true, gates: [] } }),
          })
        }
        if (url.includes('/spine/route')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              data: {
                routes: [
                  { action: 'FORWARD', from: 'AreaVetting', to: 'HqSanction', allowed: true },
                  { action: 'RETURN', from: 'AreaVetting', to: 'UnitSubmitted', allowed: true },
                  { action: 'REQUEST_REVIEW', from: 'AreaVetting', to: 'AreaVetting', allowed: true },
                ],
              },
            }),
          })
        }
        return Promise.resolve({ ok: true, json: async () => ({}) })
      })

      const Wrapper = createWrapper()
      render(
        <GenericWorkflowActionCenter
          entityType="acq_land_schedule"
          entityId="prop-uuid-12"
        />,
        { wrapper: Wrapper }
      )

      await waitFor(() => {
        expect(screen.getByText('Review')).toBeDefined()
      })
    })
  })

  describe('GenericWorkflowWorkspace (Composite Shell)', () => {
    it('orchestrates header, kpi strip, tabs, and action center into a cohesive 2-column workspace', async () => {
      const Wrapper = createWrapper()
      render(
        <GenericWorkflowWorkspace
          entityType="form_i_claim"
          entityId="claim-uuid-99"
          entityCode="CLM-2026-001"
          title="Universal Plug-and-Play Showcase"
          kpiTiles={[
            { label: 'Total Plots', value: 12, icon: Layers, accent: 'slate' },
            { label: 'Compensation', value: '₹ 45.2L', icon: IndianRupee, accent: 'amber' },
          ]}
          tabs={[
            {
              id: 'dossier',
              label: 'Claimant Dossier',
              icon: Layers,
              content: <div>Claimant Details Content Tab</div>,
            },
            {
              id: 'checklist',
              label: 'Scrutiny Checklist',
              icon: FileText,
              content: <div>Scrutiny Checklist Content Tab</div>,
            },
          ]}
          sidebarSlot={<div>Custom Module Metadata Card Slot</div>}
        />,
        { wrapper: Wrapper }
      )

      // Header & KPIs
      expect(screen.getByText('Universal Plug-and-Play Showcase')).toBeDefined()
      expect(screen.getByText('Total Plots')).toBeDefined()
      expect(screen.getByText('12')).toBeDefined()

      // Tabs
      expect(screen.getByText('Claimant Dossier')).toBeDefined()
      expect(screen.getByText('Scrutiny Checklist')).toBeDefined()
      expect(screen.getByText('Claimant Details Content Tab')).toBeDefined()

      // Sidebar & Action Center
      expect(screen.getByText('Custom Module Metadata Card Slot')).toBeDefined()
      expect(screen.getByText('Workflow Action Center')).toBeDefined()

      // Tab triggers
      const dossierTabTrigger = screen.getByRole('tab', { name: /Claimant Dossier/i })
      const checklistTabTrigger = screen.getByRole('tab', { name: /Scrutiny Checklist/i })
      expect(dossierTabTrigger).toBeDefined()
      expect(checklistTabTrigger).toBeDefined()
    })
  })
})
