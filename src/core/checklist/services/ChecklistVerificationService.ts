/**
 * src/core/checklist/services/ChecklistVerificationService.ts
 *
 * Clean Architecture Domain Service: Evaluates Statutory Checklist Completeness (DEC-2, DEC-18).
 * Single Source of Truth for whether an entity has satisfied mandatory checklist rules for a given stage.
 * Eliminates raw/inline Prisma queries from workflow guards.
 */

import { Result, Ok, Fail } from '@/core'
import {
  MODULE_CODES,
  CHECKABLE_ENTITY_TYPES,
  normalizeModuleCode,
  normalizeCheckableEntityType,
} from '@/core/config/module-codes.config'

export interface ChecklistVerificationResult {
  isSatisfied: boolean
  unsatisfiedCount: number
  missingItems: string[]
  metadata?: Record<string, unknown>
}

export class ChecklistVerificationService {
  constructor(private readonly prismaClient?: any) {}

  private async getPrisma(tx?: any): Promise<any> {
    if (tx) return tx
    if (this.prismaClient) return this.prismaClient
    const { db } = await import('@/lib/db')
    return db
  }

  /**
   * Evaluates whether all mandatory checklist items are satisfied for the given entity.
   *
   * @param entityType Canonical entity type or module code
   * @param entityId ID of the checkable record
   * @param currentStage Optional current stage code for stage-aware filtering
   * @param targetAction Optional action name (e.g. RETURN/REJECT exempt per DEC-18)
   * @param tx Optional transactional Prisma client
   */
  async verifyMandatoryItems(
    entityType: string,
    entityId: string,
    currentStage?: string,
    targetAction?: string,
    tx?: any
  ): Promise<ChecklistVerificationResult> {
    // 1. DEC-18 Exemption: Return/rejection/rollback actions bypass checklist requirements
    if (targetAction) {
      const act = targetAction.toUpperCase()
      if (act === 'RETURN' || act === 'REJECT' || act === 'RECALL' || act === 'ROLLBACK') {
        return {
          isSatisfied: true,
          unsatisfiedCount: 0,
          missingItems: [],
        }
      }
    }

    // 2. Try evaluating through the canonical GetChecklistStatusUseCase (stage-aware, show_if-aware, document-attestation aware)
    // Only attempt when no custom transaction/mock is injected
    if (!this.prismaClient && !tx) {
      try {
        const { getChecklistStatusUseCase } = await import('@/infrastructure/di/modules/core.di')
        if (getChecklistStatusUseCase) {
          let moduleCode = entityType
          let checkableType = entityType
          try {
            moduleCode = normalizeModuleCode(entityType)
          } catch {}
          try {
            checkableType = normalizeCheckableEntityType(entityType)
          } catch {}

          const statusRes = await Promise.race([
            getChecklistStatusUseCase.execute({
              moduleCode,
              checkableType,
              checkableId: entityId,
            }),
            new Promise<null>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
          ]).catch(() => null)

          if (statusRes && statusRes.isSuccess && statusRes.value) {
            const status = statusRes.value
            const currentStageCode = status.currentStage?.code || currentStage
            // Items in the current active stage that are mandatory
            const stageItems = (status.items || []).filter(
              (i: any) =>
                (i.stageCode === currentStageCode || !i.stageCode || (currentStage && i.stageCode === currentStage)) &&
                Boolean(i.isMandatory)
            )
            const missing = stageItems.filter((i: any) => !i.isSatisfied)

            if (missing.length > 0) {
              return {
                isSatisfied: false,
                unsatisfiedCount: missing.length,
                missingItems: missing.map(
                  (i: any) => i.label || i.chkCode || i.title || i.ruleId || 'Mandatory checklist item'
                ),
                metadata: { currentStage: currentStageCode, unsatisfiedCount: missing.length },
              }
            }

            if (status.isCurrentStageComplete === false && stageItems.length > 0) {
              return {
                isSatisfied: false,
                unsatisfiedCount: stageItems.filter((i: any) => !i.isSatisfied).length || 1,
                missingItems: stageItems
                  .filter((i: any) => !i.isSatisfied)
                  .map((i: any) => i.label || i.chkCode || 'Mandatory checklist item'),
                metadata: { currentStage: currentStageCode },
              }
            }

            return { isSatisfied: true, unsatisfiedCount: 0, missingItems: [] }
          }
        }
      } catch {
        // Fallback to direct DB query if use case is unavailable
      }
    }

    try {
      const client = await this.getPrisma(tx)

      if (!client?.checklist_submission?.findMany) {
        return { isSatisfied: true, unsatisfiedCount: 0, missingItems: [] }
      }

      // Query submissions for this entity
      const submissions = await client.checklist_submission.findMany({
        where: {
          checkable_id: entityId,
        },
        include: {
          checklist_requirement_rule: true,
        },
      })

      const isInitStage =
        !currentStage ||
        currentStage === 'INIT' ||
        currentStage === 'Drafting' ||
        currentStage === 'DRAFTING' ||
        currentStage === 'UnitSubmitted' ||
        currentStage === 'UNIT_SUBMITTED'

      // If no submissions exist, inspect if mandatory rules exist
      if (!submissions || submissions.length === 0) {
        let moduleCode: string = entityType
        try {
          moduleCode = normalizeModuleCode(entityType)
        } catch {
          moduleCode = entityType
        }

        if (client.checklist_requirement_rule?.findMany) {
          const rules = await client.checklist_requirement_rule.findMany({
            where: {
              module_code: moduleCode,
              is_mandatory: true,
              is_active: true,
            },
          })
          const relevantRules = isInitStage
            ? rules.filter((r: any) => {
                const chkCode = (r.chk_code || '').toUpperCase()
                return !(
                  chkCode.startsWith('CBA_SECTION_') ||
                  chkCode.startsWith('SEC_') ||
                  chkCode.startsWith('SEC19') ||
                  chkCode.includes('DEED') ||
                  chkCode.includes('MUTATION') ||
                  chkCode === 'FORM_IV' ||
                  chkCode === 'FORM_VII' ||
                  chkCode === 'FORM_IX' ||
                  chkCode === 'FORM_XI' ||
                  chkCode === 'FORM_XXII'
                )
              })
            : rules

          if (relevantRules.length > 0) {
            return {
              isSatisfied: false,
              unsatisfiedCount: relevantRules.length,
              missingItems: relevantRules.map((r: any) => r.title || r.chk_code || r.rule_name || 'Mandatory requirement'),
              metadata: { rulesCount: relevantRules.length },
            }
          }
        }
        return { isSatisfied: true, unsatisfiedCount: 0, missingItems: [] }
      }

      const SATISFIED_STATUSES = new Set(['APPROVED', 'SATISFIED', 'SUBMITTED', 'AUTO_SATISFIED', 'COMPLETED'])

      // Filter for mandatory rules that are not satisfied
      const unsatisfied = submissions.filter((s: any) => {
        const rule = s.checklist_requirement_rule
        const isMandatory = rule?.is_mandatory === true
        if (!isMandatory) return false

        // In init/drafting stages, future statutory section items do not gate forward
        if (isInitStage && rule) {
          const chkCode = (rule.chk_code || '').toUpperCase()
          const isFutureSection =
            chkCode.startsWith('CBA_SECTION_') ||
            chkCode.startsWith('SEC_') ||
            chkCode.startsWith('SEC19') ||
            chkCode.includes('DEED') ||
            chkCode.includes('MUTATION') ||
            chkCode === 'FORM_IV' ||
            chkCode === 'FORM_VII' ||
            chkCode === 'FORM_IX' ||
            chkCode === 'FORM_XI' ||
            chkCode === 'FORM_XXII'
          if (isFutureSection) return false
        }

        const isSatisfied = SATISFIED_STATUSES.has((s.status || '').toUpperCase())
        return !isSatisfied
      })

      if (unsatisfied.length > 0) {
        const missingLabels = unsatisfied.map(
          (s: any) =>
            s.checklist_requirement_rule?.title ||
            s.checklist_requirement_rule?.chk_code ||
            s.checklist_requirement_rule?.item_label ||
            s.checklist_requirement_rule?.rule_name ||
            s.chk_id ||
            'Checklist item'
        )

        return {
          isSatisfied: false,
          unsatisfiedCount: unsatisfied.length,
          missingItems: missingLabels,
          metadata: { unsatisfiedCount: unsatisfied.length },
        }
      }

      return {
        isSatisfied: true,
        unsatisfiedCount: 0,
        missingItems: [],
      }
    } catch (err: any) {
      return {
        isSatisfied: false,
        unsatisfiedCount: 1,
        missingItems: [`Checklist evaluation error: ${err.message}`],
      }
    }
  }
}

export const checklistVerificationService = new ChecklistVerificationService()
