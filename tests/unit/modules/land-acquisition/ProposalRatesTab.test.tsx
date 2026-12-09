import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ProposalRatesTab } from '@/modules/land-acquisition/components/AcquisitionDetailTabs'
import type { ScheduleDetail } from '@/modules/land-acquisition/types'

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
  useAppTranslation: () => (key: string, fallback?: string | Record<string, unknown>) => {
    const dict: Record<string, string> = {
      'meta_card.valuation_title': 'Per-Acre Land Valuation & Compensation Rates',
      'rates.description': 'Normative valuation rates used to calculate compensation.',
      'rates.sub_desc': 'Normative rates are configured per colliery and acquisition mode.',
      'rates.edit_rates': 'Update Valuation Rates',
      'rates.tenancy_with_emp': 'Tenancy (with Employment):',
      'rates.tenancy_no_emp': 'Tenancy (no Employment):',
      'rates.govt': 'Govt Land Transfer Rate:',
      'rates.forest': 'Forest Land NPV / CA:',
      'rates.per_acre': '/ Acre',
      'rates.not_set': 'Not set',
    }
    if (dict[key]) return dict[key]
    return typeof fallback === 'string' ? fallback : key
  },
}))

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

const baseSchedule: ScheduleDetail = {
  id: 'prop-rates-1',
  schedule_code: 'PROP-2026-RATES',
  project_state_lgd: '19',
  projectMouzas: [],
  project_id: 'proj-1',
  projectName: 'Bankola OCP',
  projectBudgetCeiling: '50000000',
  projectLandLimit: '100',
  projectEmploymentQuota: '20',
  acq_mode_id: 1,
  state: 'DRAFTING',
  overall_status: 'DRAFTING',
  proposal_title: 'Bankola Proposal',
  description: 'Test',
  total_area_acres: '10.0',
  notification_date: null,
  mode_specific_checklist: '{"items":[]}',
  plots_locked: false,
  items: [],
  entry_ts: '2026-01-01T00:00:00.000Z',
  proposed_by: '1',
  proposed_by_role: 'Initiator',
  area_office: 'Bankola Area',
  mine_cd: 'M01',
  rate_tenancy_with_emp: '1500000',
  rate_tenancy_no_emp: '3000000',
  rate_govt_land: '500000',
  rate_forest_land: '1200000',
}

describe('ProposalRatesTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders all 4 valuation rates (Tenancy with Emp, Tenancy no Emp, Govt, Forest)', () => {
    const Wrapper = createWrapper()
    render(<ProposalRatesTab schedule={baseSchedule} />, { wrapper: Wrapper })

    expect(screen.getByText('Tenancy (with Employment):')).toBeDefined()
    expect(screen.getByText('Tenancy (no Employment):')).toBeDefined()
    expect(screen.getByText('Govt Land Transfer Rate:')).toBeDefined()
    expect(screen.getByText('Forest Land NPV / CA:')).toBeDefined()

    expect(screen.getByText(/^₹ 15,00,000/)).toBeDefined()
    expect(screen.getByText(/^₹ 30,00,000/)).toBeDefined()
    expect(screen.getByText(/^₹ 5,00,000/)).toBeDefined()
    expect(screen.getByText(/^₹ 12,00,000/)).toBeDefined()
  })

  it('renders all 4 rows even when some rates are zero (showing Not set)', () => {
    const Wrapper = createWrapper()
    render(
      <ProposalRatesTab
        schedule={{
          ...baseSchedule,
          rate_tenancy_with_emp: '1500000',
          rate_tenancy_no_emp: '0',
          rate_govt_land: '0',
          rate_forest_land: '800000',
        }}
      />,
      { wrapper: Wrapper }
    )

    expect(screen.getByText('Tenancy (with Employment):')).toBeDefined()
    expect(screen.getByText('Tenancy (no Employment):')).toBeDefined()
    expect(screen.getByText('Govt Land Transfer Rate:')).toBeDefined()
    expect(screen.getByText('Forest Land NPV / CA:')).toBeDefined()
    expect(screen.getAllByText('Not set')).toHaveLength(2)
  })

  it('opens UpdateRatesDialog with all 4 editable rate inputs', () => {
    const Wrapper = createWrapper()
    render(<ProposalRatesTab schedule={baseSchedule} />, { wrapper: Wrapper })

    fireEvent.click(screen.getByRole('button', { name: /Update Valuation Rates/i }))

    expect(screen.getByText('Tenancy Rate (With Employment)')).toBeDefined()
    expect(screen.getByText('Tenancy Rate (Monetary / No Emp)')).toBeDefined()
    expect(screen.getByText('Govt Land Rate (Transfer Fee)')).toBeDefined()
    expect(screen.getByText('Forest Land Rate (NPV & CA)')).toBeDefined()
  })
})
