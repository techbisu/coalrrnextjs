import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AcquisitionDetail } from '@/modules/land-acquisition/components/AcquisitionDetail'
import type { ScheduleDetail } from '@/modules/land-acquisition/types'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'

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
  useAppTranslation: () => (key: string, fallback?: string | any) => {
    const translations: Record<string, string> = {
      'kpi.gross_ror': 'Gross RoR Area',
      'kpi.net_acquisition': 'Net Annexure-C',
      'kpi.plot_count': 'Plot Count',
      'kpi.estimated_cost': 'Estimated Cost',
      'kpi.acres': 'Acres',
      'detail.crumb_acquisition': 'Land Acquisition',
      'detail.open_m3_claims': 'Open M3 Claims',
      'detail.limit_breached_title': 'Project Baseline Limits Breached',
      'detail.generate_xxii': 'Generate Form-XXII Deviation',
      'meta_card.title': 'Administrative Specifications & Breakdown',
      'tabs.plots': 'Plots',
      'tabs.checklist': 'Checklist',
      'tabs.forms': 'Forms',
      'tabs.rates': 'Rates',
      'tabs.milestones': 'Milestones',
    }
    if (translations[key]) return translations[key]
    return typeof fallback === 'string' ? fallback : fallback?.defaultValue || key
  },
}))

vi.mock('@/core/authorization/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: '42', name: 'Alok Kumar', roles: ['AreaLandOfficer'] },
  }),
}))

vi.mock('@/core/authorization/hooks/useRole', () => ({
  useRole: () => ({
    hasRole: (role: string) => role === 'AreaLandOfficer',
    hasAnyRole: (roles: string[]) => roles.includes('AreaLandOfficer'),
    hasAllRoles: (roles: string[]) => roles.length === 1 && roles[0] === 'AreaLandOfficer',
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
  id: 'prop-workspace-detail-1',
  schedule_code: 'PROP-2026-M2',
  proposal_title: 'Central Jharia Land Acquisition Phase 2',
  description: 'Expansion of open-cast mining boundaries',
  state: 'UnitSubmitted',
  overall_status: 'UnitSubmitted',
  acq_mode_id: 1, // CBA 1957
  project_id: 'proj-1',
  projectName: 'Central Jharia Colliery',
  area_office: 'Jharia Area',
  mine_cd: 'M01',
  total_area_acres: 10.5,
  rate_tenancy_with_emp: 1200000,
  rate_tenancy_no_emp: 1000000,
  rate_govt_land: 500000,
  rate_forest_land: 800000,
  projectEmploymentQuota: 15,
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

describe('AcquisitionDetail GenericWorkflowWorkspace Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/header-summary')) {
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
                { action: 'FORWARD', from: 'UnitSubmitted', to: 'AreaVetting', allowed: true },
                { action: 'RETURN', from: 'UnitSubmitted', to: 'Drafting', allowed: true },
              ],
            },
          }),
        })
      }

      if (url.includes('/workflow/states')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            states: [
              { state_code: 'Drafting', label: 'Drafting', step_order: 1, is_terminal: false },
              { state_code: 'UnitSubmitted', label: 'Unit Submitted', step_order: 2, is_terminal: false },
              { state_code: 'AreaVetting', label: 'Area Vetting', step_order: 3, is_terminal: false },
              { state_code: 'GazetteS9Published', label: 'Gazette S.9 Published', step_order: 10, is_terminal: true },
            ],
          }),
        })
      }

      if (url.includes('/form-xxii')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            exists: false,
            project_limits: null,
            file: null,
          }),
        })
      }

      if (url.includes('/limits')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            details: {
              land: { current: 10.5, limit: 50.0, is_breached: false },
              budget: { current: 12000000, ceiling: 50000000, is_breached: false },
              employment: { this_proposal_est_jobs: 5, project_quota: 15, is_breached: false },
            },
          }),
        })
      }

      if (url.includes('/cost-sheet')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            cost_sheet: {
              total_land_cost_est: 10000000,
              registration_cost_est: 500000,
              mutation_cost_est: 200000,
              total_rehab_cost_est: 1500000,
              total_employment_cost_est: 2500000,
              other_costs_est: 100000,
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

      if (url.includes('/mouza-abstract')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            land_types: [],
            mouza_abstracts: [],
            grand_totals: {
              total_mouzas: 1,
              total_plots: 3,
              total_area_acres: 10.5,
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
              ],
              gate: { canForward: true, incompleteSectionNames: [] },
            },
          }),
        })
      }

      if (url.includes('/milestones')) {
        return Promise.resolve({
          ok: true,
          json: async () => [],
        })
      }

      return Promise.resolve({ ok: true, json: async () => ({}) })
    })
  })

  it('renders GenericWorkflowWorkspace shell with hero header, kpiSlot, all 5 tabs, and right sidebar', async () => {
    const Wrapper = createWrapper()
    render(<AcquisitionDetail schedule={mockSchedule} />, { wrapper: Wrapper })

    // 1. Hero Header Elements
    expect(screen.getByText('Land Acquisition')).toBeDefined()
    expect(screen.getByText('Central Jharia Land Acquisition Phase 2')).toBeDefined()
    expect(screen.getAllByText(/PROP-2026-M2/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/CBA \(A&D\) Act, 1957/i)).toBeDefined()

    // 2. Universal KPI Slot (ProposalKpiStrip)
    expect(screen.getByText('Gross RoR Area')).toBeDefined()
    expect(screen.getByText('Net Annexure-C')).toBeDefined()
    expect(screen.getByText('Plot Count')).toBeDefined()
    expect(screen.getByText('Estimated Cost')).toBeDefined()

    // 3. Tab Triggers: All 5 tabs present
    expect(screen.getByRole('tab', { name: /Plots/i })).toBeDefined()
    expect(screen.getByRole('tab', { name: /Checklist/i })).toBeDefined()
    expect(screen.getByRole('tab', { name: /Forms/i })).toBeDefined()
    expect(screen.getByRole('tab', { name: /Rates/i })).toBeDefined()
    expect(screen.getByRole('tab', { name: /Milestones/i })).toBeDefined()

    // 4. Right Sidebar: Action Center & Metadata Breakdown Card
    expect(screen.getByText('Workflow Action Center')).toBeDefined()
    expect(screen.getByText('Administrative Specifications & Breakdown')).toBeDefined()
    await waitFor(() => {
      expect(screen.getByText('Stage Progress')).toBeDefined()
    })

    // 5. Switching tabs to Forms
    const formsTab = screen.getByRole('tab', { name: /Forms/i })
    fireEvent.click(formsTab)

    await waitFor(() => {
      expect(screen.getByText('Statutory Dossier Package')).toBeDefined()
      expect(screen.getByText('Board Deviation Approvals (Form-XXII)')).toBeDefined()
    })

    // 6. Switching tabs to Rates
    const ratesTab = screen.getByRole('tab', { name: /Rates/i })
    fireEvent.click(ratesTab)

    await waitFor(() => {
      expect(screen.getByText('Per-Acre Land Valuation & Compensation Rates')).toBeDefined()
      expect(screen.getByText('Update Valuation Rates')).toBeDefined()
    })
  })

  it('renders Form-XXII deviation warning alert when proposal state is LimitBreached', async () => {
    const breachedSchedule = {
      ...mockSchedule,
      state: 'LIMIT_BREACHED',
      overall_status: 'LIMIT_BREACHED',
    }

    const Wrapper = createWrapper()
    render(<AcquisitionDetail schedule={breachedSchedule} />, { wrapper: Wrapper })

    expect(screen.getByText('Project Baseline Limits Breached')).toBeDefined()
    expect(screen.getByText(/exceeds authorized project limits/i)).toBeDefined()
    expect(screen.getByText('Generate Form-XXII Deviation')).toBeDefined()
  })

  it('surfaces action buttons in hero header toolbar for statutorily vested proposals', async () => {
    const vestedSchedule = {
      ...mockSchedule,
      id: 'prop-vested-99',
      state: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
      overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
    }

    const Wrapper = createWrapper()
    render(<AcquisitionDetail schedule={vestedSchedule} />, { wrapper: Wrapper })

    // Verify Action Toolbar renders Forward button and More Actions menu trigger
    expect(screen.getByText('Forward Proposal')).toBeDefined()
    const moreActionsBtn = screen.getByLabelText('More Actions')
    expect(moreActionsBtn).toBeDefined()
  })
})
