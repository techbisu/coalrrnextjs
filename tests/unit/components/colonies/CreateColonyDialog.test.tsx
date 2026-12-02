import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CreateColonyDialog } from '@/shared/components/coalrr/colonies/CreateColonyDialog'
import { toast } from 'sonner'

// Mock next-intl translations
vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, varsOrFallback?: any, fallback?: string) => {
    if (typeof varsOrFallback === 'string') return varsOrFallback
    if (varsOrFallback?.defaultValue) return varsOrFallback.defaultValue
    if (fallback) return fallback
    return key
  },
}))

// Mock sonner
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

const mockProjectOptions: Record<string, { value: string; label: string; data: { mouza_lgds: string[] } }> = {
  'PRJ-001': { value: 'PRJ-001', label: 'Project 001', data: { mouza_lgds: ['340012', '340013'] } },
  'PRJ-002': { value: 'PRJ-002', label: 'Project 002', data: { mouza_lgds: ['340013'] } },
  'PRJ-EMPTY': { value: 'PRJ-EMPTY', label: 'Project Empty', data: { mouza_lgds: [] } },
}

// Mock ProjectSelect to isolate dialog form binding
vi.mock('@/shared/components/coalrr/selects/ProjectSelect', () => ({
  ProjectSelect: ({ value, onChange, disabled, id, 'aria-invalid': ariaInvalid }: any) => (
    <select
      data-testid="project-select"
      id={id}
      value={value || ''}
      disabled={disabled}
      aria-invalid={ariaInvalid}
      onChange={(e) => {
        const val = e.target.value
        onChange(val, mockProjectOptions[val])
      }}
    >
      <option value="">Select Project</option>
      <option value="PRJ-001">Project 001</option>
      <option value="PRJ-002">Project 002</option>
      <option value="PRJ-EMPTY">Project Empty</option>
    </select>
  ),
}))

// Mock MouzaSelect to isolate dialog form binding
vi.mock('@/shared/components/coalrr/selects/MouzaSelect', () => ({
  MouzaSelect: ({ value, onChange, disabled, projCd, id, 'aria-invalid': ariaInvalid }: any) => (
    <select
      data-testid="mouza-select"
      id={id}
      data-projcd={projCd || ''}
      value={value || ''}
      disabled={disabled}
      aria-invalid={ariaInvalid}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Select Mouza</option>
      <option value="340012">Mouza 340012</option>
      <option value="340013">Mouza 340013</option>
    </select>
  ),
}))

beforeEach(() => {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any
})

describe('CreateColonyDialog Integration', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.clearAllMocks()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
  })

  function renderDialog(props: Partial<React.ComponentProps<typeof CreateColonyDialog>> = {}) {
    const defaultProps = {
      open: true,
      onOpenChange: vi.fn(),
      onSuccess: vi.fn(),
      ...props,
    }

    return {
      ...render(
        <QueryClientProvider client={queryClient}>
          <CreateColonyDialog {...defaultProps} />
        </QueryClientProvider>
      ),
      props: defaultProps,
    }
  }

  it('renders dialog content with title, description, and default values', () => {
    renderDialog()

    expect(screen.getByText('Register Resettlement Colony')).toBeDefined()
    expect(
      screen.getByText(
        'Establish a new statutory township master site and batch-generate demarcated vacant parcels.'
      )
    ).toBeDefined()

    // Form inputs
    expect(screen.getByPlaceholderText('e.g. COL-SAL-01')).toBeDefined()
    expect(screen.getByPlaceholderText('e.g. Dalmiya Model Resettlement Township')).toBeDefined()
    expect(screen.getByTestId('project-select')).toBeDefined()
    expect(screen.getByTestId('mouza-select')).toBeDefined()

    // Default total plots is 50
    const totalPlotsInput = screen.getByDisplayValue('50') as HTMLInputElement
    expect(totalPlotsInput).toBeDefined()
    expect(totalPlotsInput.value).toBe('50')

    // Submit button
    expect(screen.getByText('Create Colony & Generate Plots')).toBeDefined()
  })

  it('MouzaSelect is disabled until a parent project is selected', () => {
    renderDialog()

    const projectSelect = screen.getByTestId('project-select') as HTMLSelectElement
    const mouzaSelect = screen.getByTestId('mouza-select') as HTMLSelectElement

    expect(mouzaSelect.disabled).toBe(true)

    // Select project
    fireEvent.change(projectSelect, { target: { value: 'PRJ-001' } })

    expect(mouzaSelect.disabled).toBe(false)
    expect(mouzaSelect.getAttribute('data-projcd')).toBe('PRJ-001')
  })

  it('auto-resets mouza_lgd when proj_cd changes', async () => {
    renderDialog()

    const projectSelect = screen.getByTestId('project-select') as HTMLSelectElement
    const mouzaSelect = screen.getByTestId('mouza-select') as HTMLSelectElement

    // 1. Select project 1
    fireEvent.change(projectSelect, { target: { value: 'PRJ-001' } })
    expect(mouzaSelect.disabled).toBe(false)

    // 2. Select mouza
    fireEvent.change(mouzaSelect, { target: { value: '340012' } })
    expect(mouzaSelect.value).toBe('340012')

    // 3. Change project to project 2
    fireEvent.change(projectSelect, { target: { value: 'PRJ-002' } })
    expect(mouzaSelect.getAttribute('data-projcd')).toBe('PRJ-002')

    // Mouza should be reset
    await waitFor(() => {
      expect(mouzaSelect.value).toBe('')
    })
  })

  it('submits valid payload to /api/rnr-payrolls/colonies and calls onSuccess', async () => {
    const mockCreatedColony = {
      colony_id: 'col-123',
      colony_code: 'COL-SAL-01',
      colony_name: 'Salboni Model Township',
      proj_cd: 'PRJ-001',
      mouza_lgd: 340012,
      total_plots: 75,
      is_urban: true,
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: mockCreatedColony }),
    })

    const { props } = renderDialog()

    // 1. Fill colony_code
    const codeInput = screen.getByPlaceholderText('e.g. COL-SAL-01')
    fireEvent.change(codeInput, { target: { value: 'col-sal-01' } })
    // Input should be auto-uppercased
    expect((codeInput as HTMLInputElement).value).toBe('COL-SAL-01')

    // 2. Fill colony_name
    const nameInput = screen.getByPlaceholderText('e.g. Dalmiya Model Resettlement Township')
    fireEvent.change(nameInput, { target: { value: 'Salboni Model Township' } })

    // 3. Select project
    const projectSelect = screen.getByTestId('project-select')
    fireEvent.change(projectSelect, { target: { value: 'PRJ-001' } })

    // 4. Select mouza
    const mouzaSelect = screen.getByTestId('mouza-select')
    fireEvent.change(mouzaSelect, { target: { value: '340012' } })

    // 5. Update total_plots
    const plotsInput = screen.getByDisplayValue('50')
    fireEvent.change(plotsInput, { target: { value: '75' } })

    // 6. Toggle urban switch
    const urbanSwitch = screen.getByRole('switch')
    fireEvent.click(urbanSwitch)

    // 7. Click submit
    const submitBtn = screen.getByText('Create Colony & Generate Plots')
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/rnr-payrolls/colonies',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            colony_code: 'COL-SAL-01',
            colony_name: 'Salboni Model Township',
            proj_cd: 'PRJ-001',
            mouza_lgd: 340012,
            total_plots: 75,
            is_urban: true,
          }),
        })
      )
    })

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        'Resettlement Colony Created',
        expect.objectContaining({
          description: expect.stringContaining('COL-SAL-01'),
        })
      )
      expect(props.onSuccess).toHaveBeenCalledWith(mockCreatedColony)
      expect(props.onOpenChange).toHaveBeenCalledWith(false)
    })
  })

  it('displays error toast when API creation fails', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Colony code already exists' }),
    })

    const { props } = renderDialog()

    // Fill valid data
    fireEvent.change(screen.getByPlaceholderText('e.g. COL-SAL-01'), {
      target: { value: 'COL-DUP-01' },
    })
    fireEvent.change(
      screen.getByPlaceholderText('e.g. Dalmiya Model Resettlement Township'),
      { target: { value: 'Duplicate Colony Site' } }
    )
    fireEvent.change(screen.getByTestId('project-select'), {
      target: { value: 'PRJ-001' },
    })
    fireEvent.change(screen.getByTestId('mouza-select'), {
      target: { value: '340012' },
    })

    const submitBtn = screen.getByText('Create Colony & Generate Plots')
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Colony Creation Failed', {
        description: 'Colony code already exists',
      })
    })

    // Dialog should not close on error
    expect(props.onOpenChange).not.toHaveBeenCalledWith(false)
  })

  it('cancels and resets the dialog on Cancel button click', () => {
    const { props } = renderDialog()

    const cancelBtn = screen.getByText('Cancel')
    fireEvent.click(cancelBtn)

    expect(props.onOpenChange).toHaveBeenCalledWith(false)
  })

  it('shows warning hint when selected project has 0 mapped mouza_lgds and clears it when switching to a mapped project', () => {
    renderDialog()

    const projectSelect = screen.getByTestId('project-select') as HTMLSelectElement

    // Select project with 0 mapped mouzas
    fireEvent.change(projectSelect, { target: { value: 'PRJ-EMPTY' } })

    expect(
      screen.getByText(
        'This project has no mouzas mapped or baseline-approved. Map mouzas in Project Master before registering a colony.'
      )
    ).toBeDefined()

    // Switch to project with mapped mouzas
    fireEvent.change(projectSelect, { target: { value: 'PRJ-001' } })

    expect(
      screen.queryByText(
        'This project has no mouzas mapped or baseline-approved. Map mouzas in Project Master before registering a colony.'
      )
    ).toBeNull()
  })
})
