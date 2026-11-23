// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { EclRegistrationView } from '@/app/register/ecl/EclRegistrationView'

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}))

// Mock next-intl translations
vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, varsOrFallback?: any, fallback?: string) => {
    if (typeof varsOrFallback === 'string') return varsOrFallback
    if (varsOrFallback?.defaultValue) return varsOrFallback.defaultValue
    if (fallback) return fallback
    return key
  },
}))

// Mock Captcha component
vi.mock('@/modules/captcha/components/Captcha', () => ({
  Captcha: ({ onVerified }: any) => (
    <div data-testid="mock-captcha">
      <button
        type="button"
        onClick={() => onVerified?.('test-captcha-id', 'test-captcha-solution')}
      >
        Simulate Captcha Success
      </button>
    </div>
  ),
}))

// Mock fetch for master lookup
beforeEach(() => {
  vi.clearAllMocks()
  global.fetch = vi.fn().mockImplementation(async (url: string) => {
    if (url.includes('/api/master-data/lookup/area')) {
      return {
        ok: true,
        json: async () => ({
          options: [
            { value: '4101', label: 'Sripur Area' },
            { value: '4102', label: 'Sodepur Area' },
          ],
        }),
      }
    }
    if (url.includes('/api/master-data/lookup/mine')) {
      return {
        ok: true,
        json: async () => ({
          options: [
            { value: '4103', label: 'Bhanora West Colliery' },
            { value: '4104', label: 'Ningah Colliery' },
          ],
        }),
      }
    }
    return {
      ok: true,
      json: async () => ({ success: true }),
    }
  }) as any
})

describe('EclRegistrationView Component', () => {
  it('renders Step 1 (Identity & Scope) by default with required inputs', async () => {
    render(<EclRegistrationView />)

    await waitFor(() => {
      expect(screen.getByText('Official Identity & Designation')).toBeDefined()
      expect(screen.getByPlaceholderText('e.g. Ramesh Kumar')).toBeDefined()
      expect(screen.getByPlaceholderText('e.g. ECL10482')).toBeDefined()
      expect(screen.getByText('-- Select Official Designation --')).toBeDefined()
    })
  })

  it('renders live Scope Inference badge for UNIT designation', async () => {
    render(<EclRegistrationView />)

    const select = screen.getByRole('combobox')
    fireEvent.change(select, { target: { value: 'Surveyor' } })

    await waitFor(() => {
      expect(
        screen.getByText('Unit Level Scope (Mine / Colliery Operational Scope)')
      ).toBeDefined()
    })
  })

  it('renders live Scope Inference badge for AREA designation', async () => {
    render(<EclRegistrationView />)

    const select = screen.getByRole('combobox')
    fireEvent.change(select, { target: { value: 'Area Land Officer' } })

    await waitFor(() => {
      expect(
        screen.getByText('Area Level Scope (Area Office Scope)')
      ).toBeDefined()
    })
  })

  it('renders live Scope Inference badge and ADR DEC-56 alert for Corporate HQ designation', async () => {
    render(<EclRegistrationView />)

    const select = screen.getByRole('combobox')
    fireEvent.change(select, { target: { value: 'Land Officer (L&RE)' } })

    await waitFor(() => {
      expect(
        screen.getByText('Corporate HQ Scope (Land & Revenue Department Only - ADR DEC-56)')
      ).toBeDefined()
      expect(
        screen.getByText(/Corporate Headquarters \(L&RE Department, Sanctoria\)/)
      ).toBeDefined()
    })
  })

  it('cascading location selectors load areas and mines on selecting UNIT designation and area', async () => {
    render(<EclRegistrationView />)

    const designationSelect = screen.getByRole('combobox')
    fireEvent.change(designationSelect, { target: { value: 'Surveyor' } })

    await waitFor(() => {
      expect(screen.getByText('Sripur Area')).toBeDefined()
    })

    const areaSelect = screen.getAllByRole('combobox')[1]
    fireEvent.change(areaSelect, { target: { value: '4101' } })

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/master-data/lookup/mine?area_cd=4101')
      )
    })
  })
})
