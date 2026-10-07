import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  WorkflowInboxQuerySchema,
  CompleteWorkflowTaskSchema,
} from '@/shared/schemas/workflow-inbox.schema'
import { GetWorkflowInboxUseCase } from '@/application/use-cases/workflow/GetWorkflowInboxUseCase'
import { IWorkflowTaskRepository } from '@/domain/repositories/IWorkflowTaskRepository'
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/workflow/inbox/route'
import { POST as completeTaskPost } from '@/app/api/workflow/tasks/complete/route'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import * as Container from '@/infrastructure/di/Container'
import { GetSystemDashboardUseCase } from '@/application/use-cases/dashboard/GetSystemDashboardUseCase'
import { IDashboardRepository } from '@/domain/repositories/IDashboardRepository'
import Decimal from 'decimal.js'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    workflow_task: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    process_instance: {
      findUnique: vi.fn(),
    },
    timeline_event: {
      create: vi.fn().mockResolvedValue({}),
    },
    outbox_events: {
      create: vi.fn().mockResolvedValue({}),
    },
  },
}))

vi.mock('@/infrastructure/di/Container', () => ({
  getWorkflowInboxUseCase: {
    execute: vi.fn(),
  },
  workflowTaskRepository: {
    findTasks: vi.fn(),
    getInboxStats: vi.fn(),
    findById: vi.fn(),
    getDistinctRolesForPhase: vi.fn(),
  },
  jobDispatcher: {
    dispatch: vi.fn().mockResolvedValue({}),
  },
  Container: {
    jobDispatcher: {
      dispatch: vi.fn().mockResolvedValue({}),
    },
  },
}))

describe('Workflow Inbox & Dashboard Overhaul (Phase 1 & 2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('WorkflowInboxQuerySchema', () => {
    it('validates default query parameters correctly', () => {
      const parsed = WorkflowInboxQuerySchema.safeParse({})
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.status).toBe('PENDING')
        expect(parsed.data.page).toBe(1)
        expect(parsed.data.pageSize).toBe(10)
        expect(parsed.data.sortBy).toBe('entry_ts')
        expect(parsed.data.sortOrder).toBe('desc')
        expect(parsed.data.scope).toBe('my')
      }
    })

    it('parses custom filters and normalizes field names', () => {
      const parsed = WorkflowInboxQuerySchema.safeParse({
        status: 'COMPLETED',
        task_type: 'SIGNATURE',
        page: '2',
        page_size: '25',
        search: 'LAP-001',
        sort_by: 'due_at',
        sort_order: 'asc',
        scope: 'all',
      })
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.status).toBe('COMPLETED')
        expect(parsed.data.taskType).toBe('SIGNATURE')
        expect(parsed.data.page).toBe(2)
        expect(parsed.data.pageSize).toBe(25)
        expect(parsed.data.search).toBe('LAP-001')
        expect(parsed.data.sortBy).toBe('due_at')
        expect(parsed.data.sortOrder).toBe('asc')
        expect(parsed.data.scope).toBe('all')
      }
    })

    it('rejects invalid page number or limit', () => {
      const invalidPage = WorkflowInboxQuerySchema.safeParse({ page: '0' })
      expect(invalidPage.success).toBe(false)

      const invalidLimit = WorkflowInboxQuerySchema.safeParse({ page_size: '200' })
      expect(invalidLimit.success).toBe(false)
    })
  })

  describe('GetWorkflowInboxUseCase', () => {
    it('calls repository findTasks and getInboxStats in parallel', async () => {
      const mockRepo: IWorkflowTaskRepository = {
        findTasks: vi.fn().mockResolvedValue({
          items: [
            {
              id: 'task-1',
              workflow_task_id: 'task-1',
              process_instance_id: 'inst-1',
              task_type: 'REVIEW',
              assigned_user_id: 10,
              assigned_role: 'Surveyor',
              assignment_scope: {},
              status: 'PENDING',
              due_at: null,
              started_at: null,
              completed_at: null,
              completed_by: null,
              phase_code: 'SURVEY',
              task_label: 'Verify Plot Survey',
              is_blocking: true,
              metadata_json: null,
              justification: null,
              entry_ts: '2026-03-30T10:00:00.000Z',
              updt_ts: '2026-03-30T10:00:00.000Z',
              process_instance: null,
              proposal: null,
            },
          ],
          total: 1,
          page: 1,
          pageSize: 10,
          totalPages: 1,
        }),
        getInboxStats: vi.fn().mockResolvedValue({
          totalPending: 1,
          totalCompleted: 0,
          byType: { REVIEW: 1 },
          byStatus: { PENDING: 1 },
        }),
        findById: vi.fn(),
        getDistinctRolesForPhase: vi.fn(),
      }

      const useCase = new GetWorkflowInboxUseCase(mockRepo)
      const res = await useCase.execute({
        filter: {
          userId: 10,
          roles: ['Surveyor'],
          status: 'PENDING',
          page: 1,
          pageSize: 10,
        },
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value?.items).toHaveLength(1)
      expect(res.value?.total).toBe(1)
      expect(res.value?.stats.totalPending).toBe(1)
      expect(mockRepo.findTasks).toHaveBeenCalledTimes(1)
      expect(mockRepo.getInboxStats).toHaveBeenCalledTimes(1)
    })
  })

  describe('GET /api/workflow/inbox', () => {
    it('returns 403 Forbidden when user lacks workflow.view permission', async () => {
      const forbiddenResponse = new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      })

      vi.mocked(authorizeApi).mockResolvedValue({
        success: false,
        response: forbiddenResponse as any,
      })

      const req = new NextRequest('http://localhost:3000/api/workflow/inbox')
      const res = await GET(req)

      expect(authorizeApi).toHaveBeenCalledWith('workflow.view')
      expect(res.status).toBe(403)
    })

    it('returns 200 OK with inbox data when authorized', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: {
          id: '10',
          name: 'Nodal Officer',
          roles: ['Nodal Officer'],
          permissions: ['workflow.view'],
        } as any,
      })

      vi.mocked(Container.getWorkflowInboxUseCase.execute).mockResolvedValue({
        isSuccess: true,
        isFailure: false,
        value: {
          items: [],
          total: 0,
          page: 1,
          pageSize: 10,
          totalPages: 1,
          stats: {
            totalPending: 0,
            totalCompleted: 0,
            byType: {},
            byStatus: {},
          },
        },
        error: null,
      } as any)

      const req = new NextRequest('http://localhost:3000/api/workflow/inbox?status=PENDING&page=1')
      const res = await GET(req)

      expect(authorizeApi).toHaveBeenCalledWith('workflow.view')
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.ok).toBe(true)
      expect(json.data.page).toBe(1)
    })
  })

  describe('GetSystemDashboardUseCase (Decimal.js & Aggregations)', () => {
    it('calculates financial totals and acreage with Decimal.js precision', async () => {
      const mockDashboardRepo: IDashboardRepository = {
        getSystemDashboardStats: vi.fn().mockResolvedValue({
          counts: {
            projectCount: 2,
            plotCount: 10,
            claimCount: 5,
            payrollCount: 3,
            ledgerEntryCount: 4,
            nomineePoolCount: 1,
            employmentAppCount: 1,
            openGrievanceCount: 0,
            pendingReviewCount: 2,
          },
          aggregates: {
            totalBudget: new Decimal('1500000.50'),
            totalSpent: new Decimal('750000.25'),
            totalAcreage: new Decimal('125.4321'),
            totalAwardPending: new Decimal('320000.00'),
          },
          distributions: {
            stateDistribution: { Submitted: 3, Approved: 2 },
            landTypeDistribution: { Agricultural: 6, Homestead: 4 },
          },
          projects: [
            {
              projCd: 'P1',
              projNm: 'Project Alpha',
              eclProjCd: 'ECL-01',
              totalApprovedArea: '50.0000',
              landBudget: '1000000.00',
              rrBudget: '500000.50',
              totalEmpSanctioned: 20,
              lockedAt: null,
              _count: { land_schedule: 5, compensation_payroll: 2 },
            },
          ],
          plots: [],
          claims: [],
          payrolls: [],
          ledger_entries: [],
          nomineePools: [],
          employmentApps: [],
          grievances: [],
          reviewTasks: [
            {
              workflow_task_id: 'task-wt-1',
              task_label: 'Approve Section 9 Gazette',
              task_type: 'APPROVAL',
              assigned_role: 'Competent Authority',
              status: 'pending',
              entry_ts: new Date('2026-03-30T10:00:00.000Z'),
            },
          ],
        }),
      }

      const useCase = new GetSystemDashboardUseCase(mockDashboardRepo)
      const res = await useCase.execute()

      expect(res.isSuccess).toBe(true)
      const data = res.value!

      // Check stats from DB aggregations
      expect(data.stats.projectCount).toBe(2)
      expect(data.stats.totalBudget).toBe('1500000.50')
      expect(data.stats.totalSpent).toBe('750000.25')
      expect(data.stats.budgetUtilization).toBe('50.0')
      expect(data.stats.totalAcreage).toBe('125.4321')
      expect(data.stats.totalAwardPending).toBe('320000.00')

      // Check notification generated from workflow_task
      expect(data.notifications).toHaveLength(1)
      expect(data.notifications[0].title).toBe('Approve Section 9 Gazette (Competent Authority)')
    })
  })

  describe('CompleteWorkflowTaskSchema (Phase 2)', () => {
    it('validates a correct task completion payload', () => {
      const parsed = CompleteWorkflowTaskSchema.safeParse({
        taskId: 'task-123',
        decision: 'APPROVED',
        remarks: 'All documents verified and cleared',
        metadata: { score: 100 },
      })
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.taskId).toBe('task-123')
        expect(parsed.data.decision).toBe('APPROVED')
        expect(parsed.data.remarks).toBe('All documents verified and cleared')
        expect(parsed.data.metadata).toEqual({ score: 100 })
      }
    })

    it('rejects payload missing taskId', () => {
      const parsed = CompleteWorkflowTaskSchema.safeParse({
        decision: 'APPROVED',
      })
      expect(parsed.success).toBe(false)
    })

    it('rejects overly long remarks', () => {
      const parsed = CompleteWorkflowTaskSchema.safeParse({
        taskId: 'task-123',
        remarks: 'x'.repeat(2001),
      })
      expect(parsed.success).toBe(false)
    })

    it('accepts valid decisions (APPROVED, REJECTED, QUERY_RAISED, SIGNED, COMPLETED)', () => {
      for (const dec of ['APPROVED', 'REJECTED', 'QUERY_RAISED', 'SIGNED', 'COMPLETED'] as const) {
        const parsed = CompleteWorkflowTaskSchema.safeParse({
          taskId: 'task-123',
          decision: dec,
        })
        expect(parsed.success).toBe(true)
      }
    })
  })

  describe('POST /api/workflow/tasks/complete (Phase 2)', () => {
    it('returns 401 when user is not authenticated', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null)
      const req = new NextRequest('http://localhost:3000/api/workflow/tasks/complete', {
        method: 'POST',
        body: JSON.stringify({ taskId: 'task-1' }),
      })
      const res = await completeTaskPost(req)
      expect(res.status).toBe(401)
      const json = await res.json()
      expect(json.ok).toBe(false)
    })

    it('returns 400 when input validation fails', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: '10',
        name: 'Officer',
        email: 'officer@coalrr.test',
        roles: ['Surveyor'],
        permissions: [],
      } as any)

      const req = new NextRequest('http://localhost:3000/api/workflow/tasks/complete', {
        method: 'POST',
        body: JSON.stringify({}), // missing taskId
      })
      const res = await completeTaskPost(req)
      expect(res.status).toBe(400)
    })

    it('returns 404 when task does not exist', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: '10',
        name: 'Officer',
        email: 'officer@coalrr.test',
        roles: ['Surveyor'],
        permissions: [],
      } as any)

      vi.mocked(db.workflow_task.findUnique).mockResolvedValue(null)
      vi.mocked(Container.workflowTaskRepository.findById).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/workflow/tasks/complete', {
        method: 'POST',
        body: JSON.stringify({ taskId: 'non-existent' }),
      })
      const res = await completeTaskPost(req)
      expect(res.status).toBe(404)
    })

    it('returns 409 when task is already COMPLETED', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: '10',
        name: 'Officer',
        email: 'officer@coalrr.test',
        roles: ['Surveyor'],
        permissions: [],
      } as any)

      const completedTask = {
        id: 'task-1',
        workflow_task_id: 'task-1',
        process_instance_id: 'inst-1',
        status: 'COMPLETED',
        task_type: 'REVIEW',
        task_label: 'Review Task',
        phase_code: 'SURVEY',
        assigned_user_id: 10,
        assigned_role: 'Surveyor',
        assignment_scope: {},
        due_at: null,
        started_at: null,
        completed_at: null,
        completed_by: null,
        is_blocking: true,
        metadata_json: null,
        justification: null,
        entry_ts: new Date().toISOString(),
        updt_ts: new Date().toISOString(),
      } as any

      vi.mocked(db.workflow_task.findUnique).mockResolvedValue(completedTask)
      vi.mocked(Container.workflowTaskRepository.findById).mockResolvedValue(completedTask)

      const req = new NextRequest('http://localhost:3000/api/workflow/tasks/complete', {
        method: 'POST',
        body: JSON.stringify({ taskId: 'task-1' }),
      })
      const res = await completeTaskPost(req)
      expect(res.status).toBe(409)
    })

    it('returns 403 when user is not authorized for task', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: '99',
        name: 'Unrelated User',
        email: 'unrelated@coalrr.test',
        roles: ['Citizen'],
        permissions: [],
      } as any)

      const pendingTask = {
        id: 'task-1',
        workflow_task_id: 'task-1',
        process_instance_id: 'inst-1',
        status: 'PENDING',
        task_type: 'REVIEW',
        task_label: 'Review Task',
        phase_code: 'SURVEY',
        assigned_user_id: 10,
        assigned_role: 'Surveyor',
        assignment_scope: {},
        due_at: null,
        started_at: null,
        completed_at: null,
        completed_by: null,
        is_blocking: true,
        metadata_json: null,
        justification: null,
        entry_ts: new Date().toISOString(),
        updt_ts: new Date().toISOString(),
      } as any

      vi.mocked(db.workflow_task.findUnique).mockResolvedValue(pendingTask)
      vi.mocked(Container.workflowTaskRepository.findById).mockResolvedValue(pendingTask)

      const req = new NextRequest('http://localhost:3000/api/workflow/tasks/complete', {
        method: 'POST',
        body: JSON.stringify({ taskId: 'task-1' }),
      })
      const res = await completeTaskPost(req)
      expect(res.status).toBe(403)
    })

    it('completes task successfully when direct assignee submits', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: '10',
        name: 'Assigned Officer',
        email: 'officer@coalrr.test',
        roles: ['Surveyor'],
        permissions: [],
      } as any)

      const pendingTask = {
        id: 'task-1',
        workflow_task_id: 'task-1',
        process_instance_id: 'inst-1',
        status: 'PENDING',
        task_type: 'REVIEW',
        task_label: 'Review Task',
        phase_code: 'SURVEY',
        assigned_user_id: 10,
        assigned_role: 'Surveyor',
        assignment_scope: {},
        due_at: null,
        started_at: null,
        completed_at: null,
        completed_by: null,
        is_blocking: true,
        metadata_json: null,
        justification: null,
        entry_ts: new Date().toISOString(),
        updt_ts: new Date().toISOString(),
      } as any

      vi.mocked(db.workflow_task.findUnique).mockResolvedValue(pendingTask)
      vi.mocked(Container.workflowTaskRepository.findById).mockResolvedValue(pendingTask)

      vi.mocked(db.workflow_task.updateMany).mockResolvedValue({ count: 1 } as any)
      vi.mocked(db.process_instance.findUnique).mockResolvedValue({ id: 'inst-1', entity_id: 'prop-1' } as any)

      const req = new NextRequest('http://localhost:3000/api/workflow/tasks/complete', {
        method: 'POST',
        body: JSON.stringify({
          taskId: 'task-1',
          decision: 'APPROVED',
          remarks: 'All good',
          metadata: { checked: true },
        }),
      })

      const res = await completeTaskPost(req)
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.ok).toBe(true)
      expect(json.taskId).toBe('task-1')
    })
  })
})

