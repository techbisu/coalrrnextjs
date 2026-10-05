import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen } from '@testing-library/react'
import { Can } from '@/core/authorization/components/Can'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { NAV_ITEMS } from '@/lib/constants/navigation'
import { hasPermission } from '@/core/authorization/utils/auth-user-guards'

vi.mock('@/core/authorization/providers/AuthProvider', () => ({
  useAuth: vi.fn(),
}))

describe('Administration Access Guard & <Can> Permissions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. NAV_ITEMS Admin Section Configuration', () => {
    it('requires wildcard (*) permission on all admin navigation items', () => {
      const adminItems = NAV_ITEMS.filter((item) => item.section === 'admin')
      expect(adminItems.length).toBeGreaterThan(0)

      for (const item of adminItems) {
        expect(item.requiredPermission).toBe('*')
      }
    })

    it('filters out all admin items for standard operational roles (e.g. Unit Surveyor)', () => {
      const surveyorUser = {
        id: '5',
        name: 'Unit Surveyor',
        tenant_id: 'ecl',
        roles: ['Surveyor', 'Unit Surveyor'],
        permissions: ['project.view', 'proposal.view', 'dashboard.view'],
      }

      const visibleAdminItems = NAV_ITEMS.filter((item) => {
        if (!(item.portals as readonly string[]).includes(surveyorUser.tenant_id ?? 'public')) return false
        if (item.requiredPermission && !hasPermission(surveyorUser, item.requiredPermission)) return false
        return true
      }).filter((item) => item.section === 'admin')

      expect(visibleAdminItems).toHaveLength(0)
    })

    it('allows all admin items for Super Administrator holding wildcard (*)', () => {
      const superAdminUser = {
        id: '1',
        name: 'Super Admin',
        tenant_id: 'ecl',
        roles: ['Super Administrator'],
        permissions: ['*'],
      }

      const visibleAdminItems = NAV_ITEMS.filter((item) => {
        if (!(item.portals as readonly string[]).includes(superAdminUser.tenant_id ?? 'public')) return false
        if (item.requiredPermission && !hasPermission(superAdminUser, item.requiredPermission)) return false
        return true
      }).filter((item) => item.section === 'admin')

      expect(visibleAdminItems.length).toBe(6)
    })
  })

  describe('2. Declarative <Can permission="*"> Component', () => {
    it('renders admin content when user has wildcard privilege', () => {
      vi.mocked(useAuth).mockReturnValue({
        user: {
          id: '1',
          name: 'Super Admin',
          tenant_id: 'ecl',
          roles: ['Super Administrator'],
          permissions: ['*'],
        },
        isLoading: false,
      } as any)

      render(
        <Can permission="*">
          <div data-testid="admin-panel">Sensitive Settings</div>
        </Can>
      )

      expect(screen.getByTestId('admin-panel')).toBeInTheDocument()
      expect(screen.getByText('Sensitive Settings')).toBeInTheDocument()
    })

    it('hides admin content when user is an operational user without wildcard privilege', () => {
      vi.mocked(useAuth).mockReturnValue({
        user: {
          id: '5',
          name: 'Unit Surveyor',
          tenant_id: 'ecl',
          roles: ['Surveyor'],
          permissions: ['project.view', 'proposal.view', 'dashboard.view'],
        },
        isLoading: false,
      } as any)

      render(
        <Can permission="*" fallback={<div data-testid="fallback">Access Denied</div>}>
          <div data-testid="admin-panel">Sensitive Settings</div>
        </Can>
      )

      expect(screen.queryByTestId('admin-panel')).not.toBeInTheDocument()
      expect(screen.getByTestId('fallback')).toBeInTheDocument()
    })
  })
})
