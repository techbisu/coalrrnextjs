import { Result, Ok, Fail } from '@/core'
import { normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config'
import type { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import type { TxClient } from '@/core/database/ITransactionManager'

export class ChecklistFullySatisfiedGuard {
  constructor(private getStatusUseCase?: GetChecklistStatusUseCase) { }

  async getStatusService(): Promise<GetChecklistStatusUseCase | undefined> {
    if (this.getStatusUseCase) return this.getStatusUseCase
    try {
      const { getChecklistStatusUseCase } = await import('@/infrastructure/di/Container')
      return getChecklistStatusUseCase
    } catch {
      try {
        const { getChecklistStatusUseCase } = await import('@/infrastructure/di/modules/core.di')
        return getChecklistStatusUseCase
      } catch {
        return undefined
      }
    }
  }

  async checkPhaseChecklistRequirement(
    entityType: string,
    entityId: string,
    currentPhase: string,
    targetPhase?: string,
    targetAction?: string,
    tx?: TxClient
  ): Promise<Result<boolean>> {
    // 1. Non-production test/dev bypass only; fail-closed in production (C21)
    if (process.env.CHECKLIST_BYPASS_GUARDS === 'true') {
      if (process.env.NODE_ENV !== 'production') {
        return Ok(true)
      }
      console.error('[SECURITY] CHECKLIST_BYPASS_GUARDS is ignored in production — failing closed.')
    }

    // 2. Exemption check: Return/rollback/rejection actions bypass checklist requirements (DEC-18)
    const actionOrTarget = (targetAction || targetPhase || '').toLowerCase()
    if (
      actionOrTarget.includes('return') ||
      actionOrTarget.includes('recall') ||
      actionOrTarget.includes('reject') ||
      actionOrTarget.includes('rollback')
    ) {
      return Ok(true)
    }

    let moduleCode = entityType
    let checkableType = entityType
    try {
      moduleCode = normalizeModuleCode(entityType)
    } catch { }
    try {
      checkableType = normalizeCheckableEntityType(entityType)
    } catch { }

    const statusService = await this.getStatusService()
    if (!statusService) {
      return Fail('Checklist status service unavailable')
    }

    const statusRes = await statusService.execute({
      moduleCode,
      checkableType,
      checkableId: entityId,
      currentState: currentPhase,
      targetState: targetPhase,
      targetAction,
      tx,
    })

    if (!statusRes.isSuccess) {
      return Fail(`Checklist status evaluation failed: ${statusRes.error}`)
    }

    const status = statusRes.value

    // 3. Inspect active stage completion
    const currentStageCode = status.currentStage?.code || currentPhase
    let missingItems = (status.items || []).filter(
      (i: any) =>
        (i.stageCode === currentStageCode || i.stageCode === currentPhase) &&
        i.isMandatory &&
        !i.isSatisfied
    )
    if (missingItems.length === 0 && status.isCurrentStageComplete === false) {
      missingItems = (status.items || []).filter((i: any) => i.isMandatory && !i.isSatisfied)
    }

    const isStageIncomplete = status.isCurrentStageComplete === false || missingItems.length > 0

    if (isStageIncomplete && missingItems.length > 0) {
      const missing = missingItems.map((i: any) => i.label || i.chkCode || i.ruleId)
      const targetPhaseStr = targetPhase || 'next stage'
      return Fail(
        `Cannot transition to "${targetPhaseStr}": mandatory checklist items in stage "${currentPhase}" are not satisfied: ${missing.join(', ')}`
      )
    }

    if (status.isCurrentStageComplete === false) {
      const targetPhaseStr = targetPhase || 'next stage'
      return Fail(
        `Cannot transition to "${targetPhaseStr}": mandatory checklist items in stage "${currentPhase}" are not satisfied: mandatory items unsatisfied`
      )
    }

    return Ok(true)
  }
}

export const checklistFullySatisfiedGuard = new ChecklistFullySatisfiedGuard()
