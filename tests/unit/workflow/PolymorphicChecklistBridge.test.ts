import { describe, it, expect, vi, beforeEach } from 'vitest'
import { db } from '@/lib/db'
import { TaskWorkflowEngine } from '@/core/workflow/TaskWorkflowEngine'
import { processDomainEventHandler } from '@/core/jobs/handlers/processDomainEvent.job'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

vi.mock('@/core/jobs/handlers/processNotificationEvent.job', () => ({
  processNotificationEvent: vi.fn(async () => ({})),
}))

vi.mock('@/core/workflow/services/TimelineService', () => ({
  timelineService: {
    recordEvent: vi.fn(async () => ({})),
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(async () => ({})),
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn(async () => ({})),
  },
}))

vi.mock('@/core/workflow/guards/EdxOutcomeGuard', () => ({
  edxOutcomeGuard: {
    checkPhaseEdxRequirement: vi.fn(async () => ({ isSuccess: true })),
  },
}))

vi.mock('@/core/workflow/guards/ChecklistFullySatisfiedGuard', () => ({
  checklistFullySatisfiedGuard: {
    checkPhaseChecklistRequirement: vi.fn(async () => ({ isSuccess: true })),
  },
}))

describe('Polymorphic Checklist Bridge', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  describe('TaskWorkflowEngine.completeChecklistTask', () => {
    it('finds and completes pending checklist task for non-proposal entity (COMPENSATION_PAYROLL)', async () => {
      const engine = new TaskWorkflowEngine()

      const mockInstance = {
        id: 'pi-payroll-1',
        entity_type: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        entity_id: 'payroll-uuid-999',
        current_phase: 'Drafting',
        status: 'ACTIVE',
        process_definition: { module_code: MODULE_CODES.COMPENSATION_PAYROLL },
      }

      vi.spyOn(db.process_instance, 'findFirst').mockResolvedValue(mockInstance as any)
      vi.spyOn(db.process_step_definition, 'findMany').mockResolvedValue([
        {
          id: 'step-def-chk-1',
          step_key: 'PAYROLL_CHECKLIST',
          task_type: 'CHECKLIST',
          metadata_json: { checklist_code: 'COMP_PAYROLL_CHK' },
        } as any,
      ])

      const mockTask = {
        workflow_task_id: 'task-comp-payroll-1',
        process_instance_id: 'pi-payroll-1',
        phase_code: 'Drafting',
        task_type: 'CHECKLIST',
        task_label: 'Compensation Payroll Review Checklist',
        status: 'PENDING',
        assigned_user_id: 42,
        assigned_role: 'Finance Officer',
        metadata_json: { checklist_code: 'COMP_PAYROLL_CHK' },
      }

      vi.spyOn(db.workflow_task, 'findMany').mockResolvedValue([mockTask as any])
      vi.spyOn(db.workflow_task, 'findUnique').mockResolvedValue(mockTask as any)
      const updateManySpy = vi.spyOn(db.workflow_task, 'updateMany').mockResolvedValue({
        count: 1,
      } as any)
      vi.spyOn(db.process_instance, 'findUnique').mockResolvedValue(mockInstance as any)

      const result = await engine.completeChecklistTask({
        entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        entityId: 'payroll-uuid-999',
        stageCode: 'Drafting',
        completedBy: 'usr-finance-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value).toEqual({
        completed: true,
        taskId: 'task-comp-payroll-1',
      })

      expect(updateManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { workflow_task_id: 'task-comp-payroll-1', status: 'PENDING' },
          data: expect.objectContaining({
            status: 'COMPLETED',
          }),
        })
      )
    })

    it('finds and completes pending checklist task for EMPLOYMENT_APPLICATION entity', async () => {
      const engine = new TaskWorkflowEngine()

      const mockInstance = {
        id: 'pi-emp-1',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: 'emp-app-555',
        current_phase: 'Verification',
        status: 'ACTIVE',
        process_definition: { module_code: MODULE_CODES.EMPLOYMENT_APP },
      }

      vi.spyOn(db.process_instance, 'findFirst').mockResolvedValue(mockInstance as any)
      vi.spyOn(db.process_step_definition, 'findMany').mockResolvedValue([])

      const mockTask = {
        workflow_task_id: 'task-emp-chk-555',
        process_instance_id: 'pi-emp-1',
        phase_code: 'Verification',
        task_type: 'CHECKLIST',
        task_label: 'Employment Verification Checklist',
        status: 'PENDING',
        assigned_user_id: 10,
        metadata_json: {},
      }

      vi.spyOn(db.workflow_task, 'findMany').mockResolvedValue([mockTask as any])
      vi.spyOn(db.workflow_task, 'findUnique').mockResolvedValue(mockTask as any)
      const updateManySpy = vi.spyOn(db.workflow_task, 'updateMany').mockResolvedValue({
        count: 1,
      } as any)
      vi.spyOn(db.process_instance, 'findUnique').mockResolvedValue(mockInstance as any)

      const result = await engine.completeChecklistTask({
        entityType: 'EMPLOYMENT_APP',
        entityId: 'emp-app-555',
        stageCode: 'Verification',
        completedBy: 'hr-officer-9',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value).toEqual({
        completed: true,
        taskId: 'task-emp-chk-555',
      })
      expect(updateManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { workflow_task_id: 'task-emp-chk-555', status: 'PENDING' },
        })
      )
    })

    it('returns completed: false when no active process instance exists', async () => {
      const engine = new TaskWorkflowEngine()

      vi.spyOn(db.process_instance, 'findFirst').mockResolvedValue(null)

      const result = await engine.completeChecklistTask({
        entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        entityId: 'non-existent-payroll',
        stageCode: 'Drafting',
        completedBy: 'usr-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value).toEqual({ completed: false })
    })
  })

  describe('CHECKLIST_STAGE_SATISFIED Event Reaction', () => {
    it('dispatches CHECKLIST_STAGE_SATISFIED event and auto-completes pending workflow task polymorphically without LandAcqWorkflowService', async () => {
      const mockInstance = {
        id: 'pi-payroll-event',
        entity_type: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        entity_id: 'payroll-uuid-777',
        current_phase: 'Drafting',
        status: 'ACTIVE',
        process_definition: { module_code: MODULE_CODES.COMPENSATION_PAYROLL },
      }

      vi.spyOn(db.process_instance, 'findFirst').mockResolvedValue(mockInstance as any)
      vi.spyOn(db.process_step_definition, 'findMany').mockResolvedValue([])

      const mockTask = {
        workflow_task_id: 'task-event-chk-777',
        process_instance_id: 'pi-payroll-event',
        phase_code: 'Drafting',
        task_type: 'CHECKLIST',
        task_label: 'Compensation Payroll Checklist',
        status: 'PENDING',
        assigned_user_id: null,
        metadata_json: {},
      }

      vi.spyOn(db.workflow_task, 'findMany').mockResolvedValue([mockTask as any])
      vi.spyOn(db.workflow_task, 'findUnique').mockResolvedValue(mockTask as any)
      const updateManySpy = vi.spyOn(db.workflow_task, 'updateMany').mockResolvedValue({
        count: 1,
      } as any)
      vi.spyOn(db.process_instance, 'findUnique').mockResolvedValue(mockInstance as any)

      const eventPayload = {
        event_name: 'CHECKLIST_STAGE_SATISFIED',
        user_id: 'officer-456',
        data: {
          stage_code: 'Drafting',
          checkable_type: 'compensation_payroll',
          checkable_id: 'payroll-uuid-777',
        },
      }

      const res = await processDomainEventHandler(eventPayload)

      expect(res.isSuccess).toBe(true)
      expect(res.value?.handled).toBe(true)
      expect(res.value?.action).toBe('CHECKLIST_STAGE_SATISFIED_TASK_COMPLETED')
      expect(res.value?.details).toEqual({
        completed: true,
        taskId: 'task-event-chk-777',
      })
      expect(updateManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { workflow_task_id: 'task-event-chk-777', status: 'PENDING' },
        })
      )
    })
  })
})

