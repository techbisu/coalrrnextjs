import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { StatutoryDeclarationDialog } from '@/shared/components/coalrr/proposals/StatutoryDeclarationDialog'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { toast } from 'sonner'

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (_key: string, fallback?: string) => fallback || _key,
}))

describe('StatutoryDeclarationDialog', () => {
  const defaultProps = {
    proposalId: 'prop-uuid-1',
    proposalCode: 'PROP-2026-001',
    modeId: ACQ_MODE_ID.CBA,
    currentState: 'GazetteS9Published',
    open: true,
    onOpenChange: vi.fn(),
    onSuccess: vi.fn(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders loading state initially while fetching preview', async () => {
    // Hang the fetch promise to inspect loading state
    global.fetch = vi.fn().mockImplementation(() => new Promise(() => {}))

    render(<StatutoryDeclarationDialog {...defaultProps} />)

    expect(screen.getByText('Statutory Land Vesting & M3 Claims Trigger')).toBeDefined()
    expect(screen.getByText('PROP-2026-001')).toBeDefined()
    expect(screen.getByText('Evaluating Contract C3 & BR-9 plot schedules...')).toBeDefined()
  })

  it('renders plot tally and allows confirmation when proposal is statutorily vested', async () => {
    const previewData = {
      proposal_id: 'prop-uuid-1',
      proposal_no: 'PROP-2026-001',
      proposal_title: 'Sonepur Bazari Extension',
      mode_id: ACQ_MODE_ID.CBA,
      overall_status: 'GazetteS9Published',
      required_state: 'GazetteS9Published',
      statutory_vested: true,
      total_plots: 5,
      eligible_plots_count: 3,
      dropped_plots_count: 1,
      annexure_b_plots_count: 1,
      zero_area_plots_count: 0,
      eligible_area_acres: 12.45,
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: previewData }),
    })

    render(<StatutoryDeclarationDialog {...defaultProps} />)

    // Wait for data to render
    await waitFor(() => {
      expect(screen.getByText('12.4500 Acres')).toBeDefined()
    })

    expect(screen.getByText('5')).toBeDefined() // Total plots
    expect(screen.getByText('3')).toBeDefined() // Eligible plots

    const ctaButton = screen.getByText('Confirm & Open M3 Claims Intake')
    // Should be disabled because checkbox is not yet certified
    expect(ctaButton.closest('button')?.disabled).toBe(true)

    // Check certification checkbox
    const checkbox = screen.getByRole('checkbox')
    fireEvent.click(checkbox)

    // CTA button is now enabled
    expect(ctaButton.closest('button')?.disabled).toBe(false)

    // Mock POST trigger
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { status: 'PUBLISHED' } }),
    })

    fireEvent.click(ctaButton)

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/land-acquisition/proposals/prop-uuid-1/trigger-m3',
        expect.objectContaining({
          method: 'POST',
        })
      )
      expect(toast.success).toHaveBeenCalled()
      expect(defaultProps.onSuccess).toHaveBeenCalled()
      expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false)
    })
  })

  it('warns and blocks confirmation if proposal is not statutorily vested', async () => {
    const previewData = {
      proposal_id: 'prop-uuid-1',
      proposal_no: 'PROP-2026-001',
      proposal_title: 'Sonepur Bazari Extension',
      mode_id: ACQ_MODE_ID.CBA,
      overall_status: 'Sec7Preparation',
      required_state: 'GazetteS9Published',
      statutory_vested: false,
      total_plots: 5,
      eligible_plots_count: 3,
      dropped_plots_count: 1,
      annexure_b_plots_count: 1,
      zero_area_plots_count: 0,
      eligible_area_acres: 12.45,
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: previewData }),
    })

    render(<StatutoryDeclarationDialog {...defaultProps} currentState="Sec7Preparation" />)

    await waitFor(() => {
      expect(screen.getByText('Statutory Vesting Incomplete')).toBeDefined()
    })

    // Checkbox should NOT be rendered when statutory vesting is incomplete
    expect(screen.queryByRole('checkbox')).toBeNull()

    // CTA button must be disabled
    const ctaButton = screen.getByText('Confirm & Open M3 Claims Intake')
    expect(ctaButton.closest('button')?.disabled).toBe(true)
  })
})
