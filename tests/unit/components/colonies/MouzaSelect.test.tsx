import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MouzaSelect } from '@/shared/components/coalrr/selects/MouzaSelect'

beforeEach(() => {
  vi.clearAllMocks()
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any
})

describe('MouzaSelect Search-Driven Lookup', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    })
  })

  it('does not load full mouza list up front and does not fire network requests when unsearched', () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ options: [] }),
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MouzaSelect placeholder="Search Mouza by name, JL No, or LGD..." />
      </QueryClientProvider>
    )

    // Verify placeholder prompts search
    expect(
      screen.getByText('Search Mouza by name, JL No, or LGD...')
    ).toBeDefined()

    // Without search term or values, enabled is false so fetch is not fired
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('resolves pre-selected value using values param', async () => {
    const mockSelectedMouza = {
      value: '340012',
      label: 'Kottadih (JL No. 12) | 340012',
      data: { mouza_lgd: 340012, mouza_en: 'Kottadih', jl_no: '12' },
    }

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('values=340012')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ options: [mockSelectedMouza] }),
        })
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ options: [] }),
      })
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MouzaSelect value="340012" />
      </QueryClientProvider>
    )

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('values=340012')
      )
    })

    await waitFor(() => {
      expect(screen.getByText('Kottadih (J.L. No. 12)')).toBeDefined()
    })
  })

  it('triggers debounced search with q parameter when user types search term', async () => {
    const mockSearchResults = [
      {
        value: '340012',
        label: 'Kottadih (JL No. 12) | 340012',
        data: { mouza_lgd: 340012, mouza_en: 'Kottadih', jl_no: '12' },
      },
    ]

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('q=Kot')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ options: mockSearchResults }),
        })
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ options: [] }),
      })
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MouzaSelect />
      </QueryClientProvider>
    )

    // Open combobox
    const trigger = screen.getByRole('combobox')
    fireEvent.click(trigger)

    // Search input has placeholder "Search…"
    const searchInput = screen.getByPlaceholderText('Search…')
    fireEvent.change(searchInput, { target: { value: 'Kot' } })

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('q=Kot')
      )
    }, { timeout: 2000 })
  })
})
