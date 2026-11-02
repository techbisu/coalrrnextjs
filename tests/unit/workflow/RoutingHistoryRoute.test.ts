import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import * as RoutingHistoryRoute from '@/app/api/workflow/routing-history/route'
import * as HeaderSummaryRoute from '@/app/api/workflow/header-summary/route'
import { authService } from '@/infrastructure/di/Container'
import * as authModule from '@/lib/auth'
import { getWorkflowHistoryUseCase } from '@/infrastructure/di/modules/workflow.di'
import { workflowHeaderService } from '@/core/workflow/services/WorkflowHeaderService'

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}))

vi.mock('@/infrastructure/di/Container', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return {
    ...actual,
    authService: {
      canAny: vi.fn(),
    },
  }
})

vi.mock('@/infrastructure/di/modules/workflow.di', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return {
    ...actual,
    getWorkflowHistoryUseCase: {
      execute: vi.fn(),
    },
  }
})

vi.mock('@/core/workflow/services/WorkflowHeaderService', () => ({
  workflowHeaderService: {
    getHeaderSummary: vi.fn(),
  },
}))

describe('Workflow Route Authorization Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('GET /api/workflow/routing-history', () => {
    it('allows access when user has workflow.view permission', async () => {
      vi.mocked(authModule.getCurrentUser).mockResolvedValue({
        id: '101',
        name: 'Admin Officer',
        roles: ['Admin'],
        permissions: ['workflow.view'],
      } as any)

      vi.mocked(authService.canAny).mockImplementation(async (userId, perms) => {
        return perms.includes('workflow.view')
      })

      vi.mocked(getWorkflowHistoryUseCase.execute).mockResolvedValue({
        isSuccess: true,
        value: [{ id: 'action-1', action_type: 'FORWARD' }],
      } as any)

      const req = new NextRequest(
        'http://localhost:3030/api/workflow/routing-history?entityType=acq_land_schedule&entityId=9db04091-4a0a-4b04-8685-84f9d0357c20'
      )
      const res = await RoutingHistoryRoute.GET(req)
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.data).toHaveLength(1)
    })

    it('reproduction: allows access when regular proposal user holds proposal.view or acquisition.view', async () => {
      vi.mocked(authModule.getCurrentUser).mockResolvedValue({
        id: '202',
        name: 'Unit Surveyor',
        roles: ['Surveyor'],
        permissions: ['proposal.view', 'acquisition.view'],
      } as any)

      vi.mocked(authService.canAny).mockImplementation(async (userId, perms) => {
        const userPerms = ['proposal.view', 'acquisition.view']
        return perms.some((p) => userPerms.includes(p))
      })

      vi.mocked(getWorkflowHistoryUseCase.execute).mockResolvedValue({
        isSuccess: true,
        value: [{ id: 'action-1', action_type: 'FORWARD' }],
      } as any)

      const req = new NextRequest(
        'http://localhost:3030/api/workflow/routing-history?entityType=acq_land_schedule&entityId=9db04091-4a0a-4b04-8685-84f9d0357c20'
      )
      const res = await RoutingHistoryRoute.GET(req)
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.data).toHaveLength(1)
    })

    it('rejects access (403) when user has no workflow or domain view permissions', async () => {
      vi.mocked(authModule.getCurrentUser).mockResolvedValue({
        id: '303',
        name: 'Unrelated User',
        roles: ['Guest'],
        permissions: ['random.permission'],
      } as any)

      vi.mocked(authService.canAny).mockImplementation(async () => false)

      const req = new NextRequest(
        'http://localhost:3030/api/workflow/routing-history?entityType=acq_land_schedule&entityId=9db04091-4a0a-4b04-8685-84f9d0357c20'
      )
      const res = await RoutingHistoryRoute.GET(req)
      expect(res.status).toBe(403)
    })

    it('rejects access (401) when user is not authenticated', async () => {
      vi.mocked(authModule.getCurrentUser).mockResolvedValue(null)

      const req = new NextRequest(
        'http://localhost:3030/api/workflow/routing-history?entityType=acq_land_schedule&entityId=9db04091-4a0a-4b04-8685-84f9d0357c20'
      )
      const res = await RoutingHistoryRoute.GET(req)
      expect(res.status).toBe(401)
    })
  })

  describe('GET /api/workflow/header-summary', () => {
    it('allows access when user has proposal.view permission', async () => {
      vi.mocked(authModule.getCurrentUser).mockResolvedValue({
        id: '202',
        name: 'Unit Surveyor',
        roles: ['Surveyor'],
        permissions: ['proposal.view'],
      } as any)

      vi.mocked(authService.canAny).mockImplementation(async (userId, perms) => {
        return perms.includes('proposal.view')
      })

      vi.mocked(workflowHeaderService.getHeaderSummary).mockResolvedValue({
        title: 'Proposal Header',
        status: 'Active',
      } as any)

      const req = new NextRequest(
        'http://localhost:3030/api/workflow/header-summary?entityType=acq_land_schedule&entityId=9db04091-4a0a-4b04-8685-84f9d0357c20'
      )
      const res = await HeaderSummaryRoute.GET(req)
      expect(res.status).toBe(200)
    })
  })
})
