import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { RolePermissionsDialog } from '@/app/(dashboard)/admin/roles/RolePermissionsDialog'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, defaultVal: string) => defaultVal || key,
}))

describe('RolePermissionsDialog — Unique Keys & ID Fallback', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.clearAllMocks()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    })
  })

  it('renders permissions under the audit module without duplicate audit-undefined keys', async () => {
    // Database returns permissions with permission_id (no 'id' property)
    const mockDbPermissions = [
      {
        permission_id: 'perm-audit-view-uuid',
        name: 'audit.view',
        display_name: 'View Audit Logs',
        module: 'audit',
        group: 'system',
        description: 'Can view audit records',
      },
      {
        permission_id: 'perm-audit-export-uuid',
        name: 'audit.export',
        display_name: 'Export Audit Logs',
        module: 'audit',
        group: 'system',
        description: 'Can export audit records',
      },
      {
        permission_id: 'perm-role-manage-uuid',
        name: 'role.manage',
        display_name: 'Manage Roles',
        module: 'roles',
        group: 'security',
        description: 'Can manage roles',
      },
    ]

    const mockRolePermissions = [
      {
        permission_id: 'perm-audit-view-uuid',
        name: 'audit.view',
      },
    ]

    // Track console.error to assert zero React duplicate key warnings
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    // Mock fetch responses
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/authorization/permissions')) {
        return {
          ok: true,
          json: async () => mockDbPermissions,
        } as Response
      }
      if (url.includes('/permissions')) {
        return {
          ok: true,
          json: async () => mockRolePermissions,
        } as Response
      }
      return { ok: true, json: async () => [] } as Response
    })

    render(
      <QueryClientProvider client={queryClient}>
        <RolePermissionsDialog
          roleId="role-123"
          roleName="Auditor"
        />
      </QueryClientProvider>
    )

    // Open the dialog by clicking the trigger button
    const triggerBtn = screen.getByRole('button', { name: /permissions/i })
    fireEvent.click(triggerBtn)

    // Both audit permissions should be rendered and visible
    expect(await screen.findByText('View Audit Logs')).toBeInTheDocument()
    expect(screen.getByText('Export Audit Logs')).toBeInTheDocument()
    expect(screen.getByText('Manage Roles')).toBeInTheDocument()

    // Assert that React NEVER logged a duplicate key warning (specifically audit-undefined)
    const duplicateKeyErrors = consoleErrorSpy.mock.calls.filter((call) =>
      call.some((arg) => typeof arg === 'string' && (arg.includes('duplicate key') || arg.includes('audit-undefined') || arg.includes('same key')))
    )
    expect(duplicateKeyErrors).toHaveLength(0)

    consoleErrorSpy.mockRestore()
  })
})
