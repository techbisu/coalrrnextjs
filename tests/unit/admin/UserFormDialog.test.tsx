import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { UserFormDialog } from '@/app/(dashboard)/admin/users/UserFormDialog'
import { UserManagementView } from '@/app/(dashboard)/admin/users/UserManagementView'
import * as userActions from '@/modules/admin/users/presentation/actions'

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/admin/users',
}))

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

vi.mock('@/modules/admin/users/presentation/actions', () => ({
  fetchTenantsAction: vi.fn(),
  createUserAction: vi.fn(),
  updateUserAction: vi.fn(),
  deleteUserAction: vi.fn(),
  toggleUserStatusAction: vi.fn(),
  approveUserRegistrationAction: vi.fn(),
  rejectUserRegistrationAction: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(userActions.fetchTenantsAction).mockResolvedValue({
    data: [
      { tenantId: 'tenant-1', tenantName: 'Coal India HQ' },
      { tenantId: 'tenant-2', tenantName: 'ECL Area' },
    ],
  })
  vi.mocked(userActions.createUserAction).mockResolvedValue({ data: { id: 'u-new' } })
  vi.mocked(userActions.updateUserAction).mockResolvedValue({ data: { id: 'u-1' } })

  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any
})

describe('UserFormDialog', () => {
  it('renders and opens in create mode without Radix Slot errors', async () => {
    render(<UserFormDialog mode="create" onSuccess={vi.fn()} />)

    const triggerButton = screen.getByRole('button', { name: /create user/i })
    expect(() => fireEvent.click(triggerButton)).not.toThrow()

    expect(await screen.findByText('Create New User')).toBeInTheDocument()
    expect(screen.getByLabelText('Full Name')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Mobile Number')).toBeInTheDocument()
    expect(screen.getByLabelText('Designation')).toBeInTheDocument()

    // Select triggers should receive FormControl accessibility attributes directly
    const tenantTrigger = screen.getByRole('combobox', { name: /tenant \/ organization/i })
    const roleTrigger = screen.getByRole('combobox', { name: /role/i })
    expect(tenantTrigger).toHaveAttribute('aria-invalid', 'false')
    expect(roleTrigger).toHaveAttribute('aria-invalid', 'false')
    expect(roleTrigger).toHaveAttribute('aria-describedby')
    expect(roleTrigger).toHaveTextContent('Viewer')

    await waitFor(() => {
      expect(userActions.fetchTenantsAction).toHaveBeenCalled()
    })
  })

  it('renders and opens in edit mode with initialData without Radix Slot errors', async () => {
    const initialData = {
      id: 'user-123',
      name: 'Jane Officer',
      email: 'jane@coal.in',
      mobile: '+919876543210',
      tenant_id: 'tenant-2',
      role: 'AREA_LAND_OFFICER',
      designation: 'Area Land Officer',
    }

    render(
      <UserFormDialog
        mode="edit"
        initialData={initialData}
        onSuccess={vi.fn()}
        trigger={<button type="button">Edit User Trigger</button>}
      />
    )

    const triggerButton = screen.getByRole('button', { name: 'Edit User Trigger' })
    expect(() => fireEvent.click(triggerButton)).not.toThrow()

    expect(await screen.findByText('Edit User')).toBeInTheDocument()
    expect(screen.getByLabelText('Full Name')).toHaveValue('Jane Officer')
    expect(screen.getByLabelText('Email')).toHaveValue('jane@coal.in')
    expect(screen.getByLabelText('Mobile Number')).toHaveValue('+919876543210')
    expect(screen.getByLabelText('Designation')).toHaveValue('Area Land Officer')

    const roleTrigger = screen.getByRole('combobox', { name: /role/i })
    expect(roleTrigger).toHaveAttribute('aria-invalid', 'false')
    expect(roleTrigger).toHaveTextContent('Area Land Officer')
  })

  it('submits updated user values in edit mode', async () => {
    const onSuccess = vi.fn()
    const initialData = {
      id: 'user-123',
      name: 'Jane Officer',
      email: 'jane@coal.in',
      mobile: '+919876543210',
      tenant_id: 'tenant-1',
      role: 'HQ_OFFICE',
      designation: 'GM LRE',
    }

    render(
      <UserFormDialog
        mode="edit"
        initialData={initialData}
        onSuccess={onSuccess}
        trigger={<button type="button">Edit User Trigger</button>}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Edit User Trigger' }))
    await screen.findByText('Edit User')

    fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Jane Updated' } })
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))

    await waitFor(() => {
      expect(userActions.updateUserAction).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({
          name: 'Jane Updated',
          role: 'HQ_OFFICE',
          tenant_id: 'tenant-1',
        })
      )
      expect(onSuccess).toHaveBeenCalled()
    })
  })

  it('renders UserFormDialog inside UserManagementView for create and edit rows without throwing', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })

    const sampleUsers = [
      {
        id: 'user-1',
        name: 'Alice Admin',
        employee_id: 'EIS-001',
        username: 'alice',
        email: 'alice@coal.in',
        mobile: '9999999999',
        role: 'ADMIN',
        designation: 'System Admin',
        tenant_id: 'tenant-1',
        tenant_name: 'Coal India HQ',
        is_active: true,
        verified_at: '2026-01-01T00:00:00.000Z',
      },
    ]

    render(
      <QueryClientProvider client={queryClient}>
        <UserManagementView
          initialData={sampleUsers}
          totalRecords={1}
          unverifiedCount={0}
          currentPage={1}
          activeTab="verified"
        />
      </QueryClientProvider>
    )

    expect(screen.getByText('Alice Admin')).toBeInTheDocument()

    // Open Create User dialog from UserManagementView toolbar
    const createBtn = screen.getByRole('button', { name: /create user/i })
    expect(() => fireEvent.click(createBtn)).not.toThrow()
    expect(await screen.findByText('Create New User')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: /role/i })).toBeInTheDocument()
  })
})
