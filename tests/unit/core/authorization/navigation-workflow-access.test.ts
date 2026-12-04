import { describe, it, expect } from 'vitest'
import { NAV_ITEMS } from '@/lib/constants/navigation'
import { hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import {
  baseViewPerms,
  unitOperatorPerms,
  areaReviewerPerms,
  hqApproverPerms,
  roleDefinitions,
} from '../../../../prisma/seed/role.seed'

describe('Workflow Inbox Navigation & RBAC Authorization Guard', () => {
  const filterVisibleNav = (user: { tenant_id?: string; permissions?: string[]; roles?: string[] }) => {
    return NAV_ITEMS.filter((item) => {
      if (!(item.portals as readonly string[]).includes(user.tenant_id ?? 'public')) return false
      if (item.requiredPermission && !hasPermission(user, item.requiredPermission)) return false
      return true
    })
  }

  it('configures workflow-inbox with canonical requiredPermission allowing workflow.view and tier.unit_office', () => {
    const workflowItem = NAV_ITEMS.find((item) => item.key === 'workflow-inbox')
    expect(workflowItem).toBeDefined()
    expect(workflowItem?.module).toBe('Core')
    expect(workflowItem?.section).toBe('overview')
    expect(workflowItem?.portals).toContain('ecl')
    expect(workflowItem?.requiredPermission).toBeDefined()
    if (Array.isArray(workflowItem?.requiredPermission)) {
      expect(workflowItem?.requiredPermission).toContain('workflow.view')
      expect(workflowItem?.requiredPermission).toContain('tier.unit_office')
    } else {
      expect(workflowItem?.requiredPermission).toBe('workflow.view')
    }
  })

  it('verifies seed bundles contain workflow.view', () => {
    expect(baseViewPerms).toContain('workflow.view')
    expect(unitOperatorPerms).toContain('workflow.view')
    expect(areaReviewerPerms).toContain('workflow.view')
    expect(hqApproverPerms).toContain('workflow.view')
  })

  it('allows UNIT_SURVEYOR role with seeded permissions to see Workflow Inbox in sidebar', () => {
    const user = {
      tenant_id: 'ecl',
      roles: [ROLE_NAMES.UNIT_SURVEYOR],
      permissions: roleDefinitions[ROLE_NAMES.UNIT_SURVEYOR].permissions,
    }

    const visible = filterVisibleNav(user)
    const workflowItem = visible.find((item) => item.key === 'workflow-inbox')
    expect(workflowItem).toBeDefined()
    expect(workflowItem?.key).toBe('workflow-inbox')
  })

  it('allows all operational unit-level roles (UNIT_SURVEYOR, LAND_CLERK, COLLIERY_MANAGER, PROJECT_AGENT) to see Workflow Inbox', () => {
    const unitRoles = [
      ROLE_NAMES.UNIT_SURVEYOR,
      ROLE_NAMES.LAND_CLERK,
      ROLE_NAMES.COLLIERY_MANAGER,
      ROLE_NAMES.PROJECT_AGENT,
    ]

    for (const role of unitRoles) {
      const user = {
        tenant_id: 'ecl',
        roles: [role],
        permissions: roleDefinitions[role].permissions,
      }

      const visible = filterVisibleNav(user)
      const workflowItem = visible.find((item) => item.key === 'workflow-inbox')
      expect(workflowItem, `Workflow item should be visible for ${role}`).toBeDefined()
    }
  })

  it('allows unit-level user holding tier.unit_office to see Workflow Inbox even if session lacks workflow.view', () => {
    const unitUser = {
      tenant_id: 'ecl',
      roles: [ROLE_NAMES.UNIT_SURVEYOR],
      permissions: ['tier.unit_office', 'project.view'],
    }

    const visible = filterVisibleNav(unitUser)
    const workflowItem = visible.find((item) => item.key === 'workflow-inbox')
    expect(workflowItem).toBeDefined()
  })

  it('allows Area-level roles (AREA_LAND_OFFICER, AREA_GENERAL_MANAGER, AREA_FINANCE_MANAGER, AREA_LAND_CELL_MEMBER) to see Workflow Inbox', () => {
    const areaRoles = [
      ROLE_NAMES.AREA_LAND_OFFICER,
      ROLE_NAMES.AREA_GENERAL_MANAGER,
      ROLE_NAMES.AREA_FINANCE_MANAGER,
      ROLE_NAMES.AREA_LAND_CELL_MEMBER,
    ]

    for (const role of areaRoles) {
      const user = {
        tenant_id: 'ecl',
        roles: [role],
        permissions: roleDefinitions[role].permissions,
      }

      const visible = filterVisibleNav(user)
      const workflowItem = visible.find((item) => item.key === 'workflow-inbox')
      expect(workflowItem, `Workflow item should be visible for ${role}`).toBeDefined()
    }
  })

  it('allows HQ L&RE roles (LAND_OFFICER_LRE, GM_LRE) to see Workflow Inbox', () => {
    const hqRoles = [ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE]

    for (const role of hqRoles) {
      const user = {
        tenant_id: 'ecl',
        roles: [role],
        permissions: roleDefinitions[role].permissions,
      }

      const visible = filterVisibleNav(user)
      const workflowItem = visible.find((item) => item.key === 'workflow-inbox')
      expect(workflowItem, `Workflow item should be visible for ${role}`).toBeDefined()
    }
  })

  it('allows Super Administrator holding wildcard "*" to see Workflow Inbox', () => {
    const adminUser = {
      tenant_id: 'ecl',
      roles: ['Super Administrator'],
      permissions: ['*'],
    }

    const visible = filterVisibleNav(adminUser)
    const workflowItem = visible.find((item) => item.key === 'workflow-inbox')
    expect(workflowItem).toBeDefined()
  })

  it('hides Workflow Inbox from public Citizen users', () => {
    const citizenUser = {
      tenant_id: 'public',
      roles: ['Citizen'],
      permissions: ['pool.view.own', 'citizen.formA.submit'],
    }

    const visible = filterVisibleNav(citizenUser)
    const workflowItem = visible.find((item) => item.key === 'workflow-inbox')
    expect(workflowItem).toBeUndefined()
  })
})
