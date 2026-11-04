import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ProcessActionCenter } from '@/shared/components/coalrr/ProcessActionCenter'

// Mock next-intl
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, options?: { defaultMessage?: string }) => options?.defaultMessage || key,
}))

describe('PAF ProcessActionCenter & Card Actions', () => {
  it('renders locked state and calls onAction("VIEW_CARD") when clicking the terminal action button', () => {
    const onAction = vi.fn()

    render(
      <ProcessActionCenter
        entityId="4101847293051640"
        entityCode="4101847293051640"
        entityTypeLabel="PAF Census Registration"
        currentStage="LOCKED"
        userRole="area_officer"
        availableTransitions={[]}
        onAction={onAction}
      />
    )

    // Should indicate locked & finalized rather than awaiting action
    expect(screen.getByText(/PAF Census Registration Locked & Finalized/i)).toBeInTheDocument()
    expect(screen.getByText(/All statutory requirements satisfied and record permanently locked/i)).toBeInTheDocument()

    // Action button should be View / Print Card
    const cardBtn = screen.getByRole('button', { name: /View \/ Print Card/i })
    expect(cardBtn).toBeInTheDocument()
    expect(cardBtn).not.toBeDisabled()

    // Clicking it triggers VIEW_CARD
    fireEvent.click(cardBtn)
    expect(onAction).toHaveBeenCalledWith('VIEW_CARD')
  })

  it('renders transition button when transitions are available in non-terminal stage', () => {
    const onAction = vi.fn()

    render(
      <ProcessActionCenter
        entityId="4101928374152635"
        entityCode="4101928374152635"
        entityTypeLabel="PAF Census Registration"
        currentStage="VERIFICATION"
        userRole="area_officer"
        availableTransitions={[
          {
            name: 'LOCK_CENSUS',
            label: 'Lock Census Register (Final)',
            role: 'area_officer',
          },
        ]}
        onAction={onAction}
      />
    )

    expect(screen.getByText(/Ready to Advance: Lock Census Register \(Final\)/i)).toBeInTheDocument()
    const actionBtns = screen.getAllByRole('button', { name: /Lock Census Register \(Final\)/i })
    expect(actionBtns.length).toBeGreaterThanOrEqual(1)
    fireEvent.click(actionBtns[0])
    expect(onAction).toHaveBeenCalledWith('LOCK_CENSUS')
  })
})
