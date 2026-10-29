import { describe, it, expect, vi, beforeEach } from 'vitest'
import { LandAcqWorkflowService } from '@/modules/land-acquisition/services/LandAcqWorkflowService'
import { UpdateProposalUseCase } from '@/application/use-cases/proposal/UpdateProposalUseCase'
import { WorkflowSnapshotQueryService } from '@/core/workflow/services/WorkflowSnapshotQueryService'
import { workflowRepairService } from '@/core/workflow/services/WorkflowRepairService'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { Ok } from '@/core'

// Mocks
vi.mock('@/core/workflow/TaskWorkflowEngine', () => ({
  taskWorkflowEngine: {
    completeTask: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: undefined }),
    spawnPhaseTasks: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: { spawned: 2 } }),
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/infrastructure/di/modules/core.di', () => ({
  auditQueue: {
    push: vi.fn(),
  },
}))

vi.mock('@/core/jobs/services/JobDispatcherService', () => ({
  jobDispatcher: {
    dispatch: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    process_instance: {
      findFirst: vi.fn(),
    },
    workflow_task: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    timeline_event: {
      findMany: vi.fn(),
    },
    process_step_group: {
      findMany: vi.fn(),
      // FSM state resolution (resolveCurrentFsmStateForInstance) — null →
      // callers fall back to currentPhase.
      findFirst: vi.fn(async () => null),
    },
    user: {
      findMany: vi.fn(),
    },
    workflow_states: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn(async () => null),
    },
  },
}))

import { db } from '@/lib/db'
import { taskWorkflowEngine } from '@/core/workflow/TaskWorkflowEngine'

describe('M2 Workflow Pending Stage Tasks Out-Of-Sync Fix', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. LandAcqWorkflowService.onAdjacentMinesSelected', () => {
    it('completes the pending adjacent mines task when active instance and task exist', async () => {
      const service = new LandAcqWorkflowService()

      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-123',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-123',
        status: 'ACTIVE',
        current_phase: 'PREPARATION',
      } as any)

      vi.mocked(db.workflow_task.findFirst).mockResolvedValue({
        workflow_task_id: 'task-adj-1',
        process_instance_id: 'inst-123',
        status: 'PENDING',
        task_label: 'Select Adjacent Mines',
        metadata_json: { action_code: 'ADJACENT_MINES_SELECTED' },
      } as any)

      const result = await service.onAdjacentMinesSelected('prop-123', 42)

      expect(result.isSuccess).toBe(true)
      expect(db.workflow_task.findFirst).toHaveBeenCalledWith({
        where: {
          process_instance_id: 'inst-123',
          status: 'PENDING',
          OR: [
            { metadata_json: { path: ['action_code'], equals: 'ADJACENT_MINES_SELECTED' } },
            { task_label: { contains: 'Adjacent Mines', mode: 'insensitive' } },
            { task_label: { contains: 'cross colliery', mode: 'insensitive' } },
          ],
        },
      })
      expect(taskWorkflowEngine.completeTask).toHaveBeenCalledWith(expect.objectContaining({
        taskId: 'task-adj-1',
        completedBy: 42,
        justification: expect.stringContaining('Adjacent mines'),
      }))
    })

    it('returns Ok when no active instance is found', async () => {
      const service = new LandAcqWorkflowService()
      vi.mocked(db.process_instance.findFirst).mockResolvedValue(null)

      const result = await service.onAdjacentMinesSelected('prop-123', 42)

      expect(result.isSuccess).toBe(true)
      expect(taskWorkflowEngine.completeTask).not.toHaveBeenCalled()
    })

    it('returns Ok when no pending adjacent mines task is found', async () => {
      const service = new LandAcqWorkflowService()
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-123',
        status: 'ACTIVE',
      } as any)
      vi.mocked(db.workflow_task.findFirst).mockResolvedValue(null)

      const result = await service.onAdjacentMinesSelected('prop-123', 42)

      expect(result.isSuccess).toBe(true)
      expect(taskWorkflowEngine.completeTask).not.toHaveBeenCalled()
    })
  })

  describe('2. LandAcqWorkflowService.onCostCalcSubmitted', () => {
    it('completes the pending cost calc task matching action_code or COST_CALC or label', async () => {
      const service = new LandAcqWorkflowService()

      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-123',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-123',
        status: 'ACTIVE',
      } as any)

      vi.mocked(db.workflow_task.findFirst).mockResolvedValue({
        workflow_task_id: 'task-cost-1',
        process_instance_id: 'inst-123',
        status: 'PENDING',
        task_type: 'COST_CALC',
      } as any)

      const result = await service.onCostCalcSubmitted('prop-123', 99)

      expect(result.isSuccess).toBe(true)
      expect(db.workflow_task.findFirst).toHaveBeenCalledWith({
        where: {
          process_instance_id: 'inst-123',
          status: 'PENDING',
          OR: [
            { metadata_json: { path: ['action_code'], equals: 'COST_CALC_SUBMITTED' } },
            { task_type: 'COST_CALC' },
            {
              task_type: 'DATA_ENTRY',
              OR: [
                { metadata_json: { path: ['action_code'], equals: 'COST_CALC_SUBMITTED' } },
                { task_label: { contains: 'Cost', mode: 'insensitive' } },
              ],
            },
            { task_label: { contains: 'Cost', mode: 'insensitive' } },
          ],
        },
      })
      expect(taskWorkflowEngine.completeTask).toHaveBeenCalledWith(expect.objectContaining({
        taskId: 'task-cost-1',
        completedBy: 99,
        justification: expect.stringContaining('Cost Calculation Sheet'),
      }))
    })
  })

  describe('3. UpdateProposalUseCase triggers onAdjacentMinesSelected', () => {
    it('triggers onAdjacentMinesSelected when adjacent_collieries is provided', async () => {
      const mockProposal = {
        id: 'prop-999',
        update: vi.fn().mockReturnValue({ isFailure: false, isSuccess: true }),
        clearDomainEvents: vi.fn().mockReturnValue([]),
      }
      const mockRepo = {
        findById: vi.fn().mockResolvedValue(mockProposal),
        save: vi.fn().mockResolvedValue(undefined),
      }
      const mockWorkflowService = {
        onAdjacentMinesSelected: vi.fn().mockResolvedValue(Ok(undefined)),
      } as unknown as LandAcqWorkflowService

      const useCase = new UpdateProposalUseCase(mockRepo as any, mockWorkflowService)

      const response = await useCase.execute({
        proposalId: 'prop-999',
        user_id: '15',
        adjacent_collieries: ['MINE_A', 'MINE_B'],
      })

      expect(response.isSuccess).toBe(true)
      expect(mockWorkflowService.onAdjacentMinesSelected).toHaveBeenCalledWith('prop-999', 15)
    })

    it('does not trigger onAdjacentMinesSelected when adjacent_collieries is undefined', async () => {
      const mockProposal = {
        id: 'prop-999',
        update: vi.fn().mockReturnValue({ isFailure: false, isSuccess: true }),
        clearDomainEvents: vi.fn().mockReturnValue([]),
      }
      const mockRepo = {
        findById: vi.fn().mockResolvedValue(mockProposal),
        save: vi.fn().mockResolvedValue(undefined),
      }
      const mockWorkflowService = {
        onAdjacentMinesSelected: vi.fn().mockResolvedValue(Ok(undefined)),
      } as unknown as LandAcqWorkflowService

      const useCase = new UpdateProposalUseCase(mockRepo as any, mockWorkflowService)

      const response = await useCase.execute({
        proposalId: 'prop-999',
        user_id: '15',
        proposalTitle: 'Updated Title Only',
      })

      expect(response.isSuccess).toBe(true)
      expect(mockWorkflowService.onAdjacentMinesSelected).not.toHaveBeenCalled()
    })
  })

  describe('4. Controlled Repair and Read-Only Snapshot GET', () => {
    it('keeps getSnapshot strictly read-only and does not mutate tasks during GET', async () => {
      const queryService = new WorkflowSnapshotQueryService()

      // Active instance
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-heal',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-heal',
        status: 'ACTIVE',
        current_phase: 'CBA_PREPARATION',
      } as any)

      vi.mocked(db.timeline_event.findMany).mockResolvedValue([])

      const initialTasks = [
        {
          workflow_task_id: 'task-heal-adj',
          process_instance_id: 'inst-heal',
          phase_code: 'CBA_PREPARATION',
          status: 'PENDING',
          task_label: 'Select Adjacent Mines / Collieries',
          metadata_json: { action_code: 'ADJACENT_MINES_SELECTED' },
        },
      ]

      vi.mocked(db.workflow_task.findMany).mockResolvedValue(initialTasks as any)
      vi.mocked(db.process_step_group.findMany).mockResolvedValue([])
      // Seed invariant (BR-21/M34): canonical machine resolution for prop-heal.
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-heal',
        workflow_code: 'LAND_SCHEDULE_CBA',
      } as any)

      const snapshot = await queryService.getSnapshot(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop-heal',
        { userId: 5 }
      )

      // Zero write mutations on read GET
      expect(taskWorkflowEngine.completeTask).not.toHaveBeenCalled()
      expect(snapshot.pendingActions.length).toBe(1)
    })

    it('WorkflowRepairService auto-completes pending adjacent mines and cost calc tasks when data exists', async () => {
      // Active instance
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-heal',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-heal',
        status: 'ACTIVE',
        current_phase: 'CBA_PREPARATION',
      } as any)

      const initialTasks = [
        {
          workflow_task_id: 'task-heal-adj',
          process_instance_id: 'inst-heal',
          phase_code: 'CBA_PREPARATION',
          status: 'PENDING',
          task_label: 'Select Adjacent Mines / Collieries',
          metadata_json: { action_code: 'ADJACENT_MINES_SELECTED' },
        },
        {
          workflow_task_id: 'task-heal-cost',
          process_instance_id: 'inst-heal',
          phase_code: 'CBA_PREPARATION',
          status: 'PENDING',
          task_type: 'COST_CALC',
          task_label: 'Cost Calculation Sheet',
          metadata_json: { action_code: 'COST_CALC_SUBMITTED' },
        },
      ]

      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-heal',
        // Seed invariant (BR-21/M34): canonical machine resolution.
        workflow_code: 'LAND_SCHEDULE_CBA',
        cross_colliery_cds: ['MINE_A'],
        grand_total_cost_est: '5000000',
        total_land_cost_est: '1000000',
      } as any)

      vi.mocked(db.workflow_task.findMany).mockResolvedValue(initialTasks as any)
      vi.mocked(db.workflow_task.findFirst)
        .mockResolvedValueOnce(initialTasks[0] as any)
        .mockResolvedValueOnce(initialTasks[1] as any)

      const result = await workflowRepairService.repairWorkflow({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-heal',
        userId: 5,
      })

      expect(result.isSuccess).toBe(true)
      expect(taskWorkflowEngine.completeTask).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: 'task-heal-adj' })
      )
      expect(taskWorkflowEngine.completeTask).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: 'task-heal-cost' })
      )
    })
  })
})

