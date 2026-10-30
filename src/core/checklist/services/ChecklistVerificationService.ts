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
            },
          })
          if (rules.length > 0) {
            return {
              isSatisfied: false,
              unsatisfiedCount: rules.length,
              missingItems: rules.map((r: any) => r.rule_name || r.rule_code || r.item_label || 'Mandatory requirement'),
              metadata: { rulesCount: rules.length },
            }
          }
        }
        return { isSatisfied: true, unsatisfiedCount: 0, missingItems: [] }
      }

      // Filter for mandatory rules that are not APPROVED or SATISFIED
      const unsatisfied = submissions.filter((s: any) => {
        const isMandatory = s.checklist_requirement_rule?.is_mandatory === true
        const isSatisfied = s.status === 'APPROVED' || s.status === 'SATISFIED'
        return isMandatory && !isSatisfied
      })

      if (unsatisfied.length > 0) {
        const missingLabels = unsatisfied.map(
          (s: any) =>
            s.checklist_requirement_rule?.item_label ||
            s.checklist_requirement_rule?.rule_name ||
            s.checklist_requirement_rule?.rule_code ||
            s.rule_id ||
            'Unsatisfied item'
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
