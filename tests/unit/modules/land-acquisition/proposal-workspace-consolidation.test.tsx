import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ProposalHeaderBar } from '@/modules/land-acquisition/components/sections/ProposalHeaderBar'
import { ProposalPlotsTab } from '@/modules/land-acquisition/components/sections/ProposalPlotsTab'
import { SectionStatusCards } from '@/modules/land-acquisition/components/sections/SectionStatusCards'
import type { ScheduleDetail, ScheduleItem } from '@/modules/land-acquisition/types'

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
    user: { id: '99', name: 'Biswajit', roles: ['Surveyor'] },
  }),
}))

vi.mock('@/core/authorization/hooks/useRole', () => ({
  useRole: () => ({
    hasRole: (role: string) => role === 'Surveyor',
    hasAnyRole: (roles: string[]) => roles.includes('Surveyor'),
    hasAllRoles: (roles: string[]) => roles.length === 1 && roles[0] === 'Surveyor',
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

const mockSchedule: ScheduleDetail = {
  id: 'prop-consolidation-1',
  schedule_code: 'PROP-2026-M2',
  proposal_title: 'Central Jharia Land Acquisition Phase 2',
  description: 'Expansion of open-cast mining boundaries',
  state: 'UnitSubmitted',
  overall_status: 'UnitSubmitted',
  acq_mode_id: 1, // CBA 1957
  project_id: 'proj-1',
  projectName: 'Central Jharia Colliery',
  total_area_acres: 10.5,
  items: [
    {
      id: 'plot-1',
      plot_id: 'plot-1',
      plot_number: 'LR 101',
      mouza: 'Fatehpur',
      area_acres: 4.5,
      total_ror_area: 4.5,
      previously_purchased_area: 0,
      annexure_state: 'A',
      is_active: true,
      land_type: 'Tenancy',
    },
    {
      id: 'plot-2',
      plot_id: 'plot-2',
      plot_number: 'LR 102',
      mouza: 'Fatehpur',
      area_acres: 3.0,
      total_ror_area: 3.0,
      previously_purchased_area: 3.0,
      annexure_state: 'B',
      is_active: true,
      land_type: 'Government',
    },
    {
      id: 'plot-3',
      plot_id: 'plot-3',
      plot_number: 'LR 103',
      mouza: 'Fatehpur',
      area_acres: 3.0,
      total_ror_area: 3.0,
      previously_purchased_area: 1.0,
      annexure_state: 'C',
      is_active: true,
      land_type: 'Tenancy',
    },
  ],
} as unknown as ScheduleDetail

describe('M2 Land Acquisition Workspace UI/UX Deduplication & Consolidation', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/workflow-header') || url.includes('/header-summary')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: {
              currentState: {
                stateCode: 'UnitSubmitted',
                label: 'Unit Submitted',
                color: 'bg-amber-100 text-amber-800 border-amber-300',
              },
              holder: {
                desks: ['Unit Office'],
                users: [{ id: 99, name: 'Biswajit', email: 'biswajit@coal.in' }],
                vacantCount: 0,
                sinceTs: Date.now() - 7200000, // 2h ago
              },
              sla: {
                isOverdue: false,
              },
            },
          }),
        })
      }

      if (url.includes('/sections')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: {
              allowsEdit: true,
              allowsPlotEdit: true,
              plotsCount: 3,
              totalAcres: 10.5,
              sections: [
                {
                  key: 'PLOT_SCHEDULE',
                  label: 'Plot Schedule',
                  isComplete: true,
                  summary: '3 plots scheduled',
                  errors: [],
                  lastModifiedAt: Date.now(),
                  isEditable: true,
                },
                {
                  key: 'CALCULATION_SHEET',
                  label: 'Cost Calculation Sheet',
                  isComplete: false,
                  summary: 'Pending rate appraisal',
                  errors: ['Missing land valuation'],
                  lastModifiedAt: null,
                  isEditable: true,
                },
              ],
              gate: {
                canForward: false,
                incompleteSectionNames: ['Cost Calculation Sheet'],
              },
            },
          }),
        })
      }

      if (url.includes('/annexures')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: {
              a: { plots: [], total_acres: 4.5, plot_count: 1 },
              b: { plots: [], total_acres: 3.0, plot_count: 1 },
              c: { plots: [], total_acres: 2.0, plot_count: 1 },
              gross_ror_area: 10.5,
              invariant: {
                total_b: 3.0,
                total_c: 2.0,
                sum_b_c: 5.0,
                gross_ror: 10.5,
                discrepancy: 0,
                is_valid: true,
              },
            },
          }),
        })
      }

      if (url.includes('/cost-sheet')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ cost_sheet: null }),
        })
      }

      return Promise.resolve({ ok: true, json: async () => ({}) })
    })
  })

  describe('Tier 1: Consolidated Proposal Hero Header (ProposalHeaderBar)', () => {
    it('renders breadcrumb, title, reference ID, mode badge, single canonical state badge, single desk holder chip, and right action toolbar', async () => {
      const Wrapper = createWrapper()
      render(<ProposalHeaderBar schedule={mockSchedule} />, { wrapper: Wrapper })

      // 1. Breadcrumb & Titles
      expect(screen.getByText('Land Acquisition')).toBeDefined()
      expect(screen.getByText('PROP-2026-M2')).toBeDefined()
      expect(screen.getByText('Central Jharia Land Acquisition Phase 2')).toBeDefined()

      // 2. Acquisition Mode badge (CBA 1957)
      expect(screen.getByText(/CBA \(A&D\) Act, 1957/i)).toBeDefined()

      // 3. Single Desk Holder chip: With: Unit Office · Biswajit · ...
      await waitFor(() => {
        expect(screen.getByText('With:')).toBeDefined()
        expect(screen.getByText(/Unit Office/i)).toBeDefined()
        expect(screen.getByText('Biswajit')).toBeDefined()
      })

      // 4. Right-aligned Action Toolbar
      expect(screen.getByText('Forward Proposal')).toBeDefined()
      expect(screen.getByLabelText('More Actions')).toBeDefined()
      expect(screen.getByText('File Repository')).toBeDefined()
    })
  })

  describe('Tier 3: Streamlined 2-Column Workspace (ProposalPlotsTab & SectionStatusCards)', () => {
    it('renders compact filter pills [ All | Statement A | Statement B | Statement C ] and compact Golden Invariant pill', async () => {
      const Wrapper = createWrapper()
      render(
        <ProposalPlotsTab
          schedule={mockSchedule}
          onChanged={vi.fn()}
        />,
        { wrapper: Wrapper }
      )

      // 1. Golden Invariant Pill rendered
      expect(screen.getByText(/BR-9 Golden Invariant/i)).toBeDefined()

      // 2. Compact filter pills rendered with counts
      expect(screen.getByText('All')).toBeDefined()
      expect(screen.getByText('Statement A')).toBeDefined()
      expect(screen.getByText('Statement B')).toBeDefined()
      expect(screen.getByText('Statement C')).toBeDefined()

      // 3. DataTable renders plots
      expect(screen.getByText('LR 101')).toBeDefined()
      expect(screen.getByText('LR 102')).toBeDefined()
      expect(screen.getByText('LR 103')).toBeDefined()

      // 4. Click Statement A filter pill -> displays only plot LR 101
      const statementAPill = screen.getByRole('tab', { name: /Statement A/i })
      fireEvent.click(statementAPill)

      await waitFor(() => {
        expect(screen.getByText('LR 101')).toBeDefined()
        expect(screen.queryByText('LR 102')).toBeNull()
      })
    })

    it('SectionStatusCards renders as clean read-only progress indicators without duplicate Forward Gate Blocked alert', async () => {
      const Wrapper = createWrapper()
      render(
        <SectionStatusCards
          proposalId={mockSchedule.id}
          currentState="UnitSubmitted"
        />,
        { wrapper: Wrapper }
      )

      // Wait for sections to load
      await waitFor(() => {
        expect(screen.getByText('Plot Schedule')).toBeDefined()
        expect(screen.getByText('Cost Calculation Sheet')).toBeDefined()
      })

      // Ensure duplicate red banner is completely absent
      expect(screen.queryByText(/Stage Forward Gate Blocked/i)).toBeNull()
      expect(screen.queryByText(/Route Forward/i)).toBeNull()
    })
  })
})
