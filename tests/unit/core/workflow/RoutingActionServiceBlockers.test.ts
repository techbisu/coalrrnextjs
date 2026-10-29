import { describe, it, expect, vi, beforeEach } from 'vitest'
import { routingActionService } from '@/core/workflow/services/RoutingActionService'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    process_instance: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    workflow_routing_action: {
      create: vi.fn().mockResolvedValue({ routing_action_id: 'wra-1' }),
    },
    workflow_task: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      count: vi.fn().mockResolvedValue(0),
    },
    workflow_transitions: {
      findFirst: vi.fn().mockResolvedValue({ is_active: true }),
    },
    workflow_states: {
      findFirst: vi.fn().mockResolvedValue({ state_code: 'AreaVetting' }),
    },
    process_step_definition: {
      count: vi.fn().mockResolvedValue(0),
    },
    process_timeline_event: {
      create: vi.fn().mockResolvedValue({ id: 'evt-1' }),
    },
    acq_proposal: {
      findUnique: vi.fn().mockResolvedValue({ workflow_code: 'LAND_ACQUISITION_V1' }),
    },
    process_step_group: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    user_roles: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    role_permissions: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('A6 & B1: RoutingActionService Audit Blockers Remediation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('A6: System Routing Action Justification Exemption', () => {
    it('rejects human user when justification is under 20 characters in manual/suggest mode', async () => {
      const result = await routingActionService.executeAction({
        entityType: 'acq_proposal',
        entityId: 'prop-1',
        action: 'FORWARD',
        targetPhase: 'AreaVetting',
        mode: 'OVERRIDE',
        justification: 'Short comment',
        user: { id: 101, name: 'Officer', roles: ['Officer'] },
      })

      expect(result.isSuccess).toBe(false)
      expect(result.error?.statusCode).toBe(400)
      expect(result.error?.message).toContain('at least 20 non-whitespace characters')
    })

    it('allows actor === SYSTEM to bypass human >= 20 char rule with default system token', async () => {
      ;(db.process_instance.findFirst as any).mockResolvedValue({
        id: 'proc-1',
        current_phase: 'Drafting',
        process_definition: { module_code: 'LAND_SCHEDULE' },
      })

      // Even if transitionPhase fails later, it must pass justification gate without returning 400!
      const result = await routingActionService.executeAction({
        entityType: 'acq_proposal',
        entityId: 'prop-1',
        action: 'FORWARD',
        targetPhase: 'AreaVetting',
        mode: 'AUTO',
        justification: '',
        user: { id: 'SYSTEM', name: 'System Job', roles: ['SYSTEM'] },
      })

      // The justification validation must NOT fail with 400
      if (!result.isSuccess) {
        expect(result.error?.statusCode).not.toBe(400)
      }
    })

    it('allows justifications prefixed with SYSTEM_ to bypass the 20 character length rule', async () => {
      ;(db.process_instance.findFirst as any).mockResolvedValue({
        id: 'proc-1',
        current_phase: 'Drafting',
        process_definition: { module_code: 'LAND_SCHEDULE' },
      })

      const result = await routingActionService.executeAction({
        entityType: 'acq_proposal',
        entityId: 'prop-1',
        action: 'FORWARD',
        targetPhase: 'AreaVetting',
        mode: 'OVERRIDE',
        justification: 'SYSTEM_OK', // Only 9 characters!
        user: { id: 101, name: 'Officer', roles: ['Officer'] },
      })

      if (!result.isSuccess) {
        expect(result.error?.statusCode).not.toBe(400)
      }
    })
  })

  describe('B1: Auto-Cancel Lingering Advisory Review Tasks on Forward/Return', () => {
    it('cancels pending advisory REVIEW tasks when FORWARD action is executed', async () => {
      ;(db.process_instance.findFirst as any).mockResolvedValue({
        id: 'proc-1',
        current_phase: 'UnitSubmitted',
        process_definition: { module_code: 'LAND_SCHEDULE' },
      })

      // Mock taskEngine transition
      const taskEngineMock = (routingActionService as any).taskEngine
      if (taskEngineMock) {
        vi.spyOn(taskEngineMock, 'transitionPhase').mockResolvedValue({ isSuccess: true, isFailure: false })
      }

      const result = await routingActionService.executeAction({
        entityType: 'acq_proposal',
        entityId: 'prop-1',
        action: 'FORWARD',
        targetPhase: 'AreaVetting',
        mode: 'AUTO',
        justification: 'SYSTEM_EVENT: Automated stage progression',
        user: { id: 'SYSTEM', roles: ['SYSTEM'] },
      })

      expect(db.workflow_task.updateMany).toHaveBeenCalledWith({
        where: {
          process_instance_id: 'proc-1',
          status: 'PENDING',
          task_type: 'REVIEW',
        },
        data: expect.objectContaining({
          status: 'CANCELLED',
        }),
      })
    })

    it('cancels pending advisory REVIEW tasks when RETURN action is executed', async () => {
      ;(db.process_instance.findFirst as any).mockResolvedValue({
        id: 'proc-1',
        current_phase: 'AreaVetting',
        process_definition: { module_code: 'LAND_SCHEDULE' },
      })

      const taskEngineMock = (routingActionService as any).taskEngine
      if (taskEngineMock) {
        vi.spyOn(taskEngineMock, 'transitionPhase').mockResolvedValue({ isSuccess: true, isFailure: false })
      }

      await routingActionService.executeAction({
        entityType: 'acq_proposal',
        entityId: 'prop-1',
        action: 'RETURN',
        targetPhase: 'UnitSubmitted',
        mode: 'AUTO',
        justification: 'SYSTEM_EVENT: Return for missing documentation',
        user: { id: 'SYSTEM', roles: ['SYSTEM'] },
      })

      expect(db.workflow_task.updateMany).toHaveBeenCalledWith({
        where: {
          process_instance_id: 'proc-1',
          status: 'PENDING',
          task_type: 'REVIEW',
        },
        data: expect.objectContaining({
          status: 'CANCELLED',
        }),
      })
    })
  })
})
