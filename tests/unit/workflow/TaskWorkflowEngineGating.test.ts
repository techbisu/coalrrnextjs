import { describe, it, expect, vi, beforeEach } from 'vitest'
import { db } from '@/lib/db'
import { TaskWorkflowEngine } from '@/core/workflow/TaskWorkflowEngine'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { Result } from '@/core'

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

vi.mock('@/core/workflow/services/WorkflowTransitionAuthority', () => ({
  resolveActorPermissionNames: vi.fn(async () => new Set(['proposal.submit', 'acquisition.submit'])),
  resolveWorkflowCodeForInstance: vi.fn(async () => 'LAND_SCHEDULE_CBA'),
  resolveCurrentFsmStateForInstance: vi.fn(async () => 'Drafting'),
  resolveTargetFsmState: vi.fn(async () => 'UnitSubmitted'),
}))

vi.mock('@/core/workflow/guards/EdxOutcomeGuard', () => ({
  edxOutcomeGuard: {
    checkPhaseEdxRequirement: vi.fn(async () => Result.ok(true)),
  },
}))

vi.mock('@/core/workflow/guards/ChecklistFullySatisfiedGuard', () => ({
  checklistFullySatisfiedGuard: {
    checkPhaseChecklistRequirement: vi.fn(),
  },
}))

import { checklistFullySatisfiedGuard } from '@/core/workflow/guards/ChecklistFullySatisfiedGuard'

describe('TaskWorkflowEngine Checklist Gating Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('aborts transitionPhase without mutating database state when checklist guard fails', async () => {
    const engine = new TaskWorkflowEngine()

    const mockInstance = {
      id: 'pi-gate-fail',
      entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entity_id: 'prop-gate-fail',
      current_phase: 'Drafting',
      status: 'ACTIVE',
      process_definition: { module_code: MODULE_CODES.LAND_SCHEDULE },
    }

    vi.spyOn(db.process_instance, 'findUnique').mockResolvedValue(mockInstance as any)
    vi.spyOn(db.workflow_transitions, 'findFirst').mockResolvedValue({
      transition_name: 'submit_to_unit',
      to_state: 'UnitSubmitted',
      required_role: 'proposal.submit',
    } as any)
    vi.spyOn(db.workflow_task, 'count').mockResolvedValue(0)
    vi.spyOn(db.process_step_group, 'findFirst').mockResolvedValue(null)

    const updateInstanceSpy = vi.spyOn(db.process_instance, 'update').mockResolvedValue({} as any)
    const updateProposalSpy = vi.spyOn(db.acq_proposal, 'update').mockResolvedValue({} as any)
    const createTasksSpy = vi.spyOn(db.workflow_task, 'createMany').mockResolvedValue({ count: 0 } as any)

    // Simulate checklist guard failure: mandatory checklist items pending
    vi.mocked(checklistFullySatisfiedGuard.checkPhaseChecklistRequirement).mockResolvedValue(
      Result.fail(
        'Cannot transition to "UnitSubmitted": mandatory checklist items in stage "Drafting" are not satisfied: Form IV Public Notice'
      )
    )

    const result = await engine.transitionPhase({
      instanceId: 'pi-gate-fail',
      targetPhase: 'UnitSubmitted',
      actorUserId: 1,
      actorRole: 'Nodal Officer',
      justification: 'Attempt forward transition',
    })

    // Assert transition aborted
    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('Cannot advance: Cannot transition to "UnitSubmitted"')
    expect(result.error).toContain('mandatory checklist items in stage "Drafting" are not satisfied: Form IV Public Notice')

    // Assert strict zero database mutation before guard clearance
    expect(updateInstanceSpy).not.toHaveBeenCalled()
    expect(updateProposalSpy).not.toHaveBeenCalled()
    expect(createTasksSpy).not.toHaveBeenCalled()
  })

  it('allows transitionPhase to advance when checklist guard satisfies', async () => {
    const engine = new TaskWorkflowEngine()

    const mockInstance = {
      id: 'pi-gate-pass',
      entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entity_id: 'prop-gate-pass',
      current_phase: 'Drafting',
      status: 'ACTIVE',
      process_definition: { module_code: MODULE_CODES.LAND_SCHEDULE },
    }

    vi.spyOn(db.process_instance, 'findUnique').mockResolvedValue(mockInstance as any)
    vi.spyOn(db.workflow_transitions, 'findFirst').mockResolvedValue({
      transition_name: 'submit_to_unit',
      to_state: 'UnitSubmitted',
      required_role: 'proposal.submit',
    } as any)
    vi.spyOn(db.workflow_task, 'count').mockResolvedValue(0)
    vi.spyOn(db.process_step_group, 'findFirst').mockResolvedValue(null)
    vi.spyOn(db.process_step_definition, 'findMany').mockResolvedValue([])

    const updateInstanceSpy = vi.spyOn(db.process_instance, 'update').mockResolvedValue({
      ...mockInstance,
      current_phase: 'UnitSubmitted',
    } as any)
    vi.spyOn(db.acq_proposal, 'findUnique').mockResolvedValue({
      proposal_id: 'prop-gate-pass',
      overall_status: 'Drafting',
    } as any)
    const updateProposalSpy = vi.spyOn(db.acq_proposal, 'update').mockResolvedValue({
      proposal_id: 'prop-gate-pass',
      overall_status: 'UnitSubmitted',
    } as any)

    // Simulate checklist guard success
    vi.mocked(checklistFullySatisfiedGuard.checkPhaseChecklistRequirement).mockResolvedValue(
      Result.ok(true)
    )

    const result = await engine.transitionPhase({
      instanceId: 'pi-gate-pass',
      targetPhase: 'UnitSubmitted',
      actorUserId: 1,
      actorRole: 'Nodal Officer',
      justification: 'All statutory items satisfied',
    })

    expect(result.isSuccess).toBe(true)
    expect(checklistFullySatisfiedGuard.checkPhaseChecklistRequirement).toHaveBeenCalledWith(
      mockInstance.entity_type,
      mockInstance.entity_id,
      mockInstance.current_phase,
      'UnitSubmitted'
    )
    expect(updateInstanceSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'pi-gate-pass' },
        data: expect.objectContaining({
          current_phase: 'UnitSubmitted',
        }),
      })
    )
  })
})

