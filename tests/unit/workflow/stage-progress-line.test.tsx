import { describe, it, expect, vi } from 'vitest'
import * as React from 'react'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StageProgressLine } from '@/shared/components/coalrr/workflow/StageProgressLine'

// Mock next-intl translations
vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, varsOrFallback?: any, fallback?: string) => {
    if (typeof varsOrFallback === 'string') return varsOrFallback
    if (varsOrFallback?.defaultValue) return varsOrFallback.defaultValue
    if (fallback) return fallback
    return key
  },
}))

describe('StageProgressLine (Canonical Workflow Stepper)', () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  const mockStates = [
    { state_code: 'Drafting', label: 'Draft R&R Package', step_order: 1, is_terminal: false },
    { state_code: 'UnitSubmitted', label: 'Unit Verified', step_order: 2, is_terminal: false },
    { state_code: 'AreaVetting', label: 'Area Vetting', step_order: 3, is_terminal: false },
    { state_code: 'HqVetting', label: 'HQ Vetting', step_order: 4, is_terminal: false },
    { state_code: 'RnRAwardApproved', label: 'Award Approved', step_order: 5, is_terminal: true },
    { state_code: 'Rejected', label: 'Rejected', step_order: 6, is_terminal: true },
  ]

  it('renders progress bar and stage badge correctly for active state', () => {
    render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={mockStates}
          currentStateCode="AreaVetting"
        />
      </QueryClientProvider>
    )

    // Stage Progress title exists
    expect(screen.getByText('Stage Progress')).toBeDefined()

    // Stage badge displays 3 of 5 (excluding non-matching terminal Rejected)
    expect(screen.getByText('Stage 3 of 5: Area Vetting')).toBeDefined()
  })

  it('renders terminal active state if currentState is Rejected', () => {
    render(
      <QueryClientProvider client={queryClient}>
        <StageProgressLine
          states={mockStates}
          currentStateCode="Rejected"
        />
      </QueryClientProvider>
    )

    expect(screen.getByText('Stage 6 of 6: Rejected')).toBeDefined()
  })
})
