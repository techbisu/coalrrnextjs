import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { NomineeApplicationWizardView } from '@/app/citizen/components/NomineeApplicationWizardView'
import { NomineeDashboardView } from '@/app/citizen/components/NomineeDashboardView'

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, defaultVal?: string) => defaultVal || key,
}))

beforeEach(() => {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any
})

describe('NomineeApplicationWizardView (Full-Page Stepper)', { timeout: 15000 }, () => {
  const mockCitizen = {
    id: 'cit-1',
    full_name: 'Rahul Soren',
    pan_number: 'ABCDE1234F',
    pan_last4: '1234',
    kyc_status: 'VERIFIED',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/citizen/employment/apply')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              prefill_data: {
                pool_id: 'pool-123',
                project_name: 'Kottadih OCP',
                pooled_acreage: '2.5000',
                is_paf: false,
                form_v: {
                  nominee_name: 'Rahul Soren',
                  nominee_pan: 'ABCDE1234F',
                },
                form_vi: {
                  relationship_with_landloser: 'Son/Daughter of Landowner',
                },
              },
            }),
        })
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true }),
      })
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders full-page wizard header without modal dialog wrapping', async () => {
    const handleBack = vi.fn()
    render(
      <NomineeApplicationWizardView
        poolId="pool-123"
        citizen={mockCitizen}
        onBack={handleBack}
      />
    )

    // Heading and badges
    expect(screen.getByText('Land Loser Employment Application Wizard')).toBeDefined()
    expect(screen.getByText('Form-V & VI')).toBeDefined()

    // Step content appears after prefill
    await waitFor(() => {
      expect(screen.getAllByText('Candidate Bio-Data (Form-V)').length).toBeGreaterThan(0)
    })

    // Cancel & Return button calls onBack
    const cancelBtn = screen.getByText('Cancel & Return')
    fireEvent.click(cancelBtn)
    expect(handleBack).toHaveBeenCalledTimes(1)
  })

  it('populates candidate verified identity when prefill data loads', async () => {
    render(
      <NomineeApplicationWizardView
        poolId="pool-123"
        citizen={mockCitizen}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Kottadih OCP')).toBeDefined()
      expect(screen.getByText('Pooled: 2.5000 Acres')).toBeDefined()
    })
  })
})

describe('NomineeDashboardView Full-Page Wizard Integration', { timeout: 15000 }, () => {
  const mockCitizen = {
    id: 'cit-1',
    full_name: 'Rahul Soren',
    pan_number: 'ABCDE1234F',
    pan_last4: '1234',
    kyc_status: 'VERIFIED',
  }

  const mockPool = {
    pool_id: 'pool-123',
    role_in_pool: 'NOMINEE',
    nominee_name: 'Rahul Soren',
    nominee_pan_last4: '1234',
    pooled_acreage: 2.5,
    threshold_met: true,
    signed_form_a_doc_id: 'doc-form-a-signed-123',
    has_application: false,
    applications: [],
  }

  beforeEach(() => {
    vi.clearAllMocks()
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/citizen/employment/apply')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              prefill_data: {
                pool_id: 'pool-123',
                project_name: 'Kottadih OCP',
                pooled_acreage: '2.5000',
                is_paf: false,
                form_v: { nominee_name: 'Rahul Soren' },
              },
            }),
        })
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true }),
      })
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders full-page wizard with back button when Start Application is clicked', async () => {
    render(
      <NomineeDashboardView
        citizen={mockCitizen}
        nomineePools={[mockPool]}
        employmentApplications={[]}
      />
    )

    // Initially on Nominee Dashboard
    const startBtn = screen.getByText('Start Application (Form-V & VI)')
    expect(startBtn).toBeDefined()

    // Click to start application
    fireEvent.click(startBtn)

    // Full-page wizard is loaded
    await waitFor(() => {
      expect(screen.getByText('Back to Nominee Dashboard')).toBeDefined()
      expect(screen.getByText('Form-V & VI Employment Wizard')).toBeDefined()
      expect(screen.getByText('Land Loser Employment Application Wizard')).toBeDefined()
    })

    // Click Back to Nominee Dashboard
    const backBtn = screen.getByText('Back to Nominee Dashboard')
    fireEvent.click(backBtn)

    // Returns to Nominee Dashboard view
    await waitFor(() => {
      expect(screen.getByText('Start Application (Form-V & VI)')).toBeDefined()
    })
  })
})
