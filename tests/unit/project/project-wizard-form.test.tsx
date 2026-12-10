import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ProjectWizardForm } from '@/modules/project/components/ProjectWizardForm'

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, varsOrFallback?: any, fallback?: string) => {
    if (typeof varsOrFallback === 'string') return varsOrFallback
    if (varsOrFallback?.defaultValue) return varsOrFallback.defaultValue
    if (fallback) return fallback
    return key
  },
}))

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('@/shared/hooks/useMasterLookup', () => ({
  useMasterLookup: () => ({
    data: {
      options: [
        { value: '4101', label: 'Bankola Area', data: { short_nm: '4101', state_lgd: 19 } },
      ],
    },
  }),
}))

vi.mock('@/shared/components/coalrr/selects', () => ({
  AreaSelect: ({ value, onChange }: any) => (
    <select
      aria-label="Area Master Dropdown"
      data-testid="area-select"
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Select Area</option>
      <option value="4101">Bankola Area</option>
    </select>
  ),
  MineSelect: ({ value, onChange, disabled }: any) => (
    <select
      aria-label="Mine Master Dropdown"
      data-testid="mine-select"
      value={value || ''}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Select Mine</option>
      <option value="4103">Bankola OCP</option>
    </select>
  ),
  DistrictSelect: () => <div data-testid="district-select" />,
  BlockSelect: () => <div data-testid="block-select" />,
  MouzaSelect: () => <div data-testid="mouza-select" />,
}))

describe('ProjectWizardForm Reference Code Preview & Submit Behavior', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.clearAllMocks()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  it('displays server-previewed incrementing ecl_proj_cd in create mode and omits proj_cd/ecl_proj_cd on POST', async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url) === '/api/projects/generate-ref') {
        return new Response(
          JSON.stringify({
            proj_cd: '19410141030002',
            ecl_proj_cd: 'ECL/4101/4103/0002',
            state_lgd: 19,
            serial: '0002',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      if (String(url) === '/api/projects' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ success: true, data: { id: '19410141030002', name: 'Bankola Phase II' } }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response('{}', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    render(
      <QueryClientProvider client={queryClient}>
        <ProjectWizardForm mode="create" />
      </QueryClientProvider>
    )

    const readonlyInput = screen.getByLabelText('ECL Project Reference Code (Readonly)') as HTMLInputElement
    expect(readonlyInput.value).toBe('ECL/AREA/MINE/----')

    fireEvent.change(screen.getByTestId('area-select'), { target: { value: '4101' } })
    fireEvent.change(screen.getByTestId('mine-select'), { target: { value: '4103' } })

    await waitFor(() => {
      expect(readonlyInput.value).toBe('ECL/4101/4103/0002')
    })

    // Fill project name and advance through steps 1 -> 2 -> 3 -> 4 -> submit
    fireEvent.change(screen.getByPlaceholderText(/Bhubaneswari OCP/i), {
      target: { value: 'Bankola Phase II' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Next/i }))

    await waitFor(() => {
      expect(screen.getByText(/Table 6: Type-Wise Approved PR Land Baseline/i)).toBeInTheDocument()
    })

    // Enter Tenancy area > 0 so step 2 validation passes
    const numberInputsStep2 = document.querySelectorAll('input[type="number"]')
    fireEvent.change(numberInputsStep2[0], { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: /Next/i }))

    await waitFor(() => {
      expect(screen.getByText(/Table 7: Use-Wise Approved PR Land Baseline/i)).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: /Next/i }))

    await waitFor(() => {
      expect(screen.getByText(/Financial & Employment Sanctioned Limits/i)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /Register Project Baseline/i }))

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        ([url, init]) => String(url) === '/api/projects' && init?.method === 'POST'
      )
      expect(postCall).toBeDefined()
      const postedBody = JSON.parse(String(postCall![1]!.body))
      expect(postedBody.proj_cd).toBeUndefined()
      expect(postedBody.ecl_proj_cd).toBeUndefined()
      expect(postedBody.proj_nm).toBe('Bankola Phase II')
    })

    vi.unstubAllGlobals()
  })

  it('preserves existing ecl_proj_cd in edit mode without calling /api/projects/generate-ref', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    render(
      <QueryClientProvider client={queryClient}>
        <ProjectWizardForm
          mode="edit"
          projectId="19410141030001"
          initialValues={{
            proj_cd: '19410141030001',
            ecl_proj_cd: 'ECL/4101/4103/0001',
            proj_nm: 'Bankola CoalMine OCP Phase-I',
            area_cd: '4101',
            mine_cd: '4103',
            state_lgd: '19',
          }}
        />
      </QueryClientProvider>
    )

    const readonlyInput = screen.getByLabelText('ECL Project Reference Code (Readonly)') as HTMLInputElement
    expect(readonlyInput.value).toBe('ECL/4101/4103/0001')
    expect(fetchMock).not.toHaveBeenCalled()

    vi.unstubAllGlobals()
  })
})
