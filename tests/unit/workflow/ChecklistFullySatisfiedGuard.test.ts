import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ChecklistFullySatisfiedGuard } from '@/core/workflow/guards/ChecklistFullySatisfiedGuard'
import { Result } from '@/core'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

describe('ChecklistFullySatisfiedGuard', () => {
  const originalEnv = process.env.CHECKLIST_BYPASS_GUARDS

  beforeEach(() => {
    delete process.env.CHECKLIST_BYPASS_GUARDS
  })

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.CHECKLIST_BYPASS_GUARDS = originalEnv
    } else {
      delete process.env.CHECKLIST_BYPASS_GUARDS
    }
  })

  it('blocks forward transition when mandatory checklist item in active stage is not satisfied', async () => {
    const mockUseCase = {
      execute: vi.fn().mockResolvedValue(
        Result.ok({
          isCurrentStageComplete: false,
          currentStage: { code: 'INIT', label: 'Initiation Checklist', stepOrder: 1 },
          items: [
            {
              ruleId: 'rule-1',
              chkCode: 'FORM_IV',
              label: 'Form IV Public Notice',
              isMandatory: true,
              isSatisfied: false,
              stageCode: 'INIT',
            },
            {
              ruleId: 'rule-2',
              chkCode: 'LAND_SCHEDULE',
              label: 'Land Schedule Upload',
              isMandatory: true,
              isSatisfied: true,
              stageCode: 'INIT',
            },
          ],
        })
      ),
    }

    const guard = new ChecklistFullySatisfiedGuard(mockUseCase as any)

    const result = await guard.checkPhaseChecklistRequirement(
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      'prop-123',
      'DRAFTING',
      'UNIT_SUBMITTED'
    )

    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('Cannot transition to "UNIT_SUBMITTED"')
    expect(result.error).toContain('mandatory checklist items in stage "DRAFTING" are not satisfied')
    expect(result.error).toContain('Form IV Public Notice')
  })

  it('allows forward transition when all mandatory items in active stage are satisfied', async () => {
    const mockUseCase = {
      execute: vi.fn().mockResolvedValue(
        Result.ok({
          isCurrentStageComplete: true,
          currentStage: { code: 'INIT', label: 'Initiation Checklist', stepOrder: 1 },
          items: [
            {
              ruleId: 'rule-1',
              chkCode: 'FORM_IV',
              label: 'Form IV Public Notice',
              isMandatory: true,
              isSatisfied: true,
              stageCode: 'INIT',
            },
            {
              ruleId: 'rule-2',
              chkCode: 'LAND_SCHEDULE',
              label: 'Land Schedule Upload',
              isMandatory: true,
              isSatisfied: true,
              stageCode: 'INIT',
            },
          ],
        })
      ),
    }

    const guard = new ChecklistFullySatisfiedGuard(mockUseCase as any)

    const result = await guard.checkPhaseChecklistRequirement(
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      'prop-123',
      'DRAFTING',
      'UNIT_SUBMITTED'
    )

    expect(result.isSuccess).toBe(true)
    expect(result.value).toBe(true)
  })

  it('exempts return / recall / reject / rollback transitions from checklist validation', async () => {
    const mockUseCase = {
      execute: vi.fn(),
    }

    const guard = new ChecklistFullySatisfiedGuard(mockUseCase as any)

    // Return to previous
    const returnResult = await guard.checkPhaseChecklistRequirement(
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      'prop-123',
      'AREA_VETTING',
      'return_to_previous'
    )
    expect(returnResult.isSuccess).toBe(true)

    // Rejection
    const rejectResult = await guard.checkPhaseChecklistRequirement(
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      'prop-123',
      'AREA_VETTING',
      'REJECTED'
    )
    expect(rejectResult.isSuccess).toBe(true)

    // Recall
    const recallResult = await guard.checkPhaseChecklistRequirement(
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      'prop-123',
      'HQ_VETTING',
      'recall_to_area'
    )
    expect(recallResult.isSuccess).toBe(true)

    // Rollback
    const rollbackResult = await guard.checkPhaseChecklistRequirement(
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      'prop-123',
      'HQ_VETTING',
      'rollback_stage'
    )
    expect(rollbackResult.isSuccess).toBe(true)

    // The status service should not have been called for return transitions
    expect(mockUseCase.execute).not.toHaveBeenCalled()
  })

  it('bypasses checklist guard when CHECKLIST_BYPASS_GUARDS is set to true', async () => {
    process.env.CHECKLIST_BYPASS_GUARDS = 'true'

    const mockUseCase = {
      execute: vi.fn(),
    }

    const guard = new ChecklistFullySatisfiedGuard(mockUseCase as any)

    const result = await guard.checkPhaseChecklistRequirement(
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      'prop-123',
      'DRAFTING',
      'UNIT_SUBMITTED'
    )

    expect(result.isSuccess).toBe(true)
    expect(result.value).toBe(true)
    expect(mockUseCase.execute).not.toHaveBeenCalled()
  })

  it('fails closed in production even when CHECKLIST_BYPASS_GUARDS is set to true', async () => {
    const origNodeEnv = process.env.NODE_ENV
    const origBypass = process.env.CHECKLIST_BYPASS_GUARDS
    try {
      ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
      process.env.CHECKLIST_BYPASS_GUARDS = 'true'

      const mockUseCase = {
        execute: vi.fn().mockResolvedValue(Result.fail('Database connection timeout')),
      }

      const guard = new ChecklistFullySatisfiedGuard(mockUseCase as any)
      const result = await guard.checkPhaseChecklistRequirement(
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop-123',
        'DRAFTING',
        'UNIT_SUBMITTED'
      )

      expect(result.isSuccess).toBe(false)
      expect(mockUseCase.execute).toHaveBeenCalled()
    } finally {
      ;(process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv
      process.env.CHECKLIST_BYPASS_GUARDS = origBypass
    }
  })

  it('fails with descriptive error if status service returns failure', async () => {
    const mockUseCase = {
      execute: vi.fn().mockResolvedValue(Result.fail('Database connection timeout')),
    }

    const guard = new ChecklistFullySatisfiedGuard(mockUseCase as any)

    const result = await guard.checkPhaseChecklistRequirement(
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      'prop-123',
      'DRAFTING',
      'UNIT_SUBMITTED'
    )

    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('Checklist status evaluation failed: Database connection timeout')
  })

  it('is registered in canonical spine GUARDS map under ChecklistFullySatisfiedGuard', async () => {
    const { GUARDS } = await import('@/core/workflow/spine/guards')
    expect(GUARDS.ChecklistFullySatisfiedGuard).toBeTypeOf('function')
    expect(GUARDS.checklistComplete).toBeTypeOf('function')

    const origBypass = process.env.CHECKLIST_BYPASS_GUARDS
    try {
      process.env.CHECKLIST_BYPASS_GUARDS = 'true'
      const bypassRes = await GUARDS.ChecklistFullySatisfiedGuard({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-123',
        flowCode: 'LAND_SCHEDULE_CBA',
        fromState: 'DRAFTING',
        toState: 'UNIT_SUBMITTED',
        actorId: 1,
        actorRoles: ['Surveyor'],
      })
      expect(bypassRes.passed).toBe(true)
    } finally {
      process.env.CHECKLIST_BYPASS_GUARDS = origBypass
    }
  }, 25000)
})

