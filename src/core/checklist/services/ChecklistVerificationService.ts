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
import { evaluateConditionNode } from '@/core/rules'
import { IFactSourceAdapter } from '@/core/flags/interfaces/IFactSourceAdapter'
import { PossessionFactAdapter } from '@/core/flags/adapters/PossessionFactAdapter'

export interface ChecklistVerificationResult {
  isSatisfied: boolean
  unsatisfiedCount: number
  missingItems: string[]
  metadata?: Record<string, unknown>
}

const SATISFIED_STATUSES = new Set([
  'APPROVED',
  'SATISFIED',
  'SUBMITTED',
  'AUTO_SATISFIED',
  'COMPLETED',
])

const MACHINE_VERIFIED_FACT_KEY_BY_CODE: Record<string, string> = {
  POSSESSION_CBA_CHK_02: 's11_notified',
  POSSESSION_CBA_CHK_05: 'no_active_encroachments',
  POSSESSION_CBA_CHK_06: 'is_form_iii_cleared',
}

export class ChecklistVerificationService {
  constructor(
    private readonly prismaClient?: any,
    private readonly possessionFactAdapter?: IFactSourceAdapter
  ) {}

  private async getPrisma(tx?: any): Promise<any> {
    if (tx) return tx
    if (this.prismaClient) return this.prismaClient
    const { db } = await import('@/lib/db')
    return db
  }

  private isPossessionEntity(entityType: string): boolean {
    let canonicalModule = entityType
    let canonicalType = entityType
    try {
      canonicalModule = normalizeModuleCode(entityType)
    } catch {}
    try {
      canonicalType = normalizeCheckableEntityType(entityType)
    } catch {}

    return (
      canonicalModule === MODULE_CODES.POSSESSION ||
      canonicalType === CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD
    )
  }

  private async resolvePossessionFacts(entityId: string): Promise<Record<string, any>> {
    try {
      const adapter = this.possessionFactAdapter ?? new PossessionFactAdapter()
      return (await adapter.resolveDomainFacts(entityId)) || {}
    } catch {
      return {}
    }
  }

  private evaluateMachineVerifiedRule(
    ruleOrItem: any,
    facts: Record<string, any>
  ): { isMachineVerified: boolean; isSatisfied: boolean; factKey?: string } {
    let schema = ruleOrItem?.input_schema ?? ruleOrItem?.inputSchema ?? null
    if (typeof schema === 'string') {
      try {
        schema = JSON.parse(schema)
      } catch {
        schema = null
      }
    }
    const chkCode = String(ruleOrItem?.chk_code ?? ruleOrItem?.chkCode ?? '').toUpperCase()

    if (
      (schema && schema.machine_verified === true) ||
      (chkCode && MACHINE_VERIFIED_FACT_KEY_BY_CODE[chkCode])
    ) {
      const factKey: string | undefined =
        schema?.fact_key || MACHINE_VERIFIED_FACT_KEY_BY_CODE[chkCode]
      return {
        isMachineVerified: true,
        isSatisfied: Boolean(factKey && facts[factKey] === true),
        factKey,
      }
    }

    return { isMachineVerified: false, isSatisfied: false }
  }

  private buildPossessionCandidateIds(entityId: string, facts: Record<string, any>): string[] {
    return Array.from(
      new Set(
        [entityId, facts.possession_id, facts.poss_proposal_id, facts.proposal_id].filter(
          (id): id is string => typeof id === 'string' && id.trim().length > 0
        )
      )
    )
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

    const isPossession = this.isPossessionEntity(entityType)
    const possessionFacts = isPossession ? await this.resolvePossessionFacts(entityId) : {}

    // 2. Try evaluating through the canonical GetChecklistStatusUseCase (stage-aware, show_if-aware, document-attestation aware)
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

          const statusRes = await getChecklistStatusUseCase.execute({
            moduleCode,
            checkableType,
            checkableId: entityId,
            currentState: currentStage,
            targetAction,
          })

          if (statusRes.isFailure) {
            return {
              isSatisfied: false,
              unsatisfiedCount: 1,
              missingItems: [statusRes.error || 'Checklist status evaluation failed'],
              metadata: { error: statusRes.error },
            }
          }

          if (statusRes.isSuccess && statusRes.value) {
            const status = statusRes.value
            const currentStageCode = status.currentStage?.code || currentStage
            // Items in the current active stage that are mandatory
            const stageItems = (status.items || []).filter(
              (i: any) =>
                (i.stageCode === currentStageCode || (currentStage && i.stageCode === currentStage)) &&
                Boolean(i.isMandatory)
            )

            if (isPossession) {
              // Resolve any submissions keyed under linked possession_id / poss_proposal_id / proposal_id
              const candidateIds = this.buildPossessionCandidateIds(entityId, possessionFacts)
              const alternateIds = candidateIds.filter((id) => id !== entityId)
              const alternateSatisfiedRuleIds = new Set<string>()
              const alternateSatisfiedChkCodes = new Set<string>()

              if (alternateIds.length > 0) {
                try {
                  const client = await this.getPrisma()
                  if (client?.checklist_submission?.findMany) {
                    const altSubs = await client.checklist_submission.findMany({
                      where: {
                        checkable_type: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
                        checkable_id: { in: alternateIds },
                      },
                      include: { checklist_requirement_rule: true },
                    })
                    for (const sub of altSubs || []) {
                      if (SATISFIED_STATUSES.has(String(sub.status || '').toUpperCase())) {
                        if (sub.chk_id) alternateSatisfiedRuleIds.add(String(sub.chk_id))
                        if (sub.checklist_requirement_rule?.chk_code) {
                          alternateSatisfiedChkCodes.add(
                            String(sub.checklist_requirement_rule.chk_code).toUpperCase()
                          )
                        }
                      }
                    }
                  }
                } catch {
                  // Non-blocking fallback
                }
              }

              const missing = stageItems.filter((i: any) => {
                const mv = this.evaluateMachineVerifiedRule(i, possessionFacts)
                if (mv.isMachineVerified) {
                  // Strictly follow live DB facts even if someone tampered with an attestation
                  return !mv.isSatisfied
                }
                const chkCodeUpper = String(i.chkCode || '').toUpperCase()
                const satisfiedViaAlt =
                  alternateSatisfiedRuleIds.has(String(i.ruleId || '')) ||
                  (chkCodeUpper !== '' && alternateSatisfiedChkCodes.has(chkCodeUpper))
                return !(Boolean(i.isSatisfied) || satisfiedViaAlt)
              })

              if (missing.length > 0) {
                return {
                  isSatisfied: false,
                  unsatisfiedCount: missing.length,
                  missingItems: missing.map(
                    (i: any) => i.label || i.chkCode || i.title || i.ruleId || 'Mandatory checklist item'
                  ),
                  metadata: {
                    currentStage: currentStageCode,
                    unsatisfiedCount: missing.length,
                    machineVerifiedEvaluated: true,
                  },
                }
              }

              return { isSatisfied: true, unsatisfiedCount: 0, missingItems: [] }
            }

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
      } catch (err: any) {
        return {
          isSatisfied: false,
          unsatisfiedCount: 1,
          missingItems: [`Checklist evaluation failed: ${err.message}`],
          metadata: { error: err.message },
        }
      }
    }

    try {
      const client = await this.getPrisma(tx)

      if (!client?.checklist_submission?.findMany) {
        // FAIL CLOSED: DB client is malformed or unavailable — cannot verify
        // mandatory checklist items. Return unsatisfied rather than falsely
        // satisfying a statutory checklist under DB unavailability.
        return {
          isSatisfied: false,
          unsatisfiedCount: 1,
          missingItems: ['Checklist submission repository unavailable'],
          metadata: { error: 'checklist_submission.findMany not available' },
        }
      }

      const candidateIds = isPossession
        ? this.buildPossessionCandidateIds(entityId, possessionFacts)
        : [entityId]

      // Query submissions for this entity (or linked possession identifiers)
      const submissions = await client.checklist_submission.findMany({
        where: {
          checkable_id: candidateIds.length > 1 ? { in: candidateIds } : entityId,
        },
        include: {
          checklist_requirement_rule: true,
        },
      })

      // Possession-specific full mandatory rules + machine-verified live fact evaluation
      if (isPossession && client.checklist_requirement_rule?.findMany) {
        const rules = await client.checklist_requirement_rule.findMany({
          where: {
            module_code: MODULE_CODES.POSSESSION,
            is_mandatory: true,
            is_active: true,
          },
        })

        if (Array.isArray(rules) && rules.length > 0) {
          const hasModeFact =
            possessionFacts.acq_mode_id !== undefined && possessionFacts.acq_mode_id !== null
          const evalCtx = {
            ...possessionFacts,
            module_code: MODULE_CODES.POSSESSION,
          }
          const applicableRules = hasModeFact
            ? rules.filter((r: any) => !r.show_if || evaluateConditionNode(r.show_if, evalCtx))
            : rules

          const subByChkId = new Map<string, any>()
          const subByChkCode = new Map<string, any>()
          for (const s of submissions || []) {
            const ruleId = String(s.chk_id || s.requirement_id || '')
            const chkCode = String(s.checklist_requirement_rule?.chk_code || '').toUpperCase()
            const sSatisfied = SATISFIED_STATUSES.has(String(s.status || '').toUpperCase())
            if (ruleId) {
              const prev = subByChkId.get(ruleId)
              if (!prev || (!SATISFIED_STATUSES.has(String(prev.status || '').toUpperCase()) && sSatisfied)) {
                subByChkId.set(ruleId, s)
              }
            }
            if (chkCode) {
              const prev = subByChkCode.get(chkCode)
              if (!prev || (!SATISFIED_STATUSES.has(String(prev.status || '').toUpperCase()) && sSatisfied)) {
                subByChkCode.set(chkCode, s)
              }
            }
          }

          const missingLabels: string[] = []
          for (const rule of applicableRules) {
            const chkCode = String(rule.chk_code || '').toUpperCase()
            const label =
              rule.title || rule.chk_code || rule.item_label || rule.rule_name || 'Mandatory requirement'
            const mv = this.evaluateMachineVerifiedRule(rule, possessionFacts)
            if (mv.isMachineVerified) {
              if (!mv.isSatisfied) {
                missingLabels.push(label)
              }
              continue
            }

            const sub =
              subByChkId.get(String(rule.chk_id || rule.id || '')) ||
              (chkCode ? subByChkCode.get(chkCode) : undefined)
            const subSatisfied = sub
              ? SATISFIED_STATUSES.has(String(sub.status || '').toUpperCase())
              : false
            if (!subSatisfied) {
              missingLabels.push(label)
            }
          }

          if (missingLabels.length > 0) {
            return {
              isSatisfied: false,
              unsatisfiedCount: missingLabels.length,
              missingItems: missingLabels,
              metadata: {
                unsatisfiedCount: missingLabels.length,
                rulesCount: applicableRules.length,
              },
            }
          }

          return {
            isSatisfied: true,
            unsatisfiedCount: 0,
            missingItems: [],
          }
        }
      }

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
          const stageCodeUpper = (currentStage || '').toUpperCase()
          const relevantRules = currentStage
            ? rules.filter((r: any) => {
                const rStage = (r.stage_code || r.input_schema?.stage_code || '').toUpperCase()
                return !rStage || rStage === stageCodeUpper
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
        // FAIL CLOSED: no mandatory rules found for this stage/entity — cannot
        // verify checklist satisfaction when rules are missing (unseeded).
        return {
          isSatisfied: false,
          unsatisfiedCount: 1,
          missingItems: ['No mandatory checklist rules found for this stage'],
          metadata: { rulesCount: 0 },
        }
      }
      }

      // Filter for mandatory rules that are not satisfied
      const unsatisfied = submissions.filter((s: any) => {
        const rule = s.checklist_requirement_rule
        const isMandatory = rule?.is_mandatory === true
        if (!isMandatory) return false

        if (currentStage && rule) {
          const rStage = (rule.stage_code || rule.input_schema?.stage_code || '').toUpperCase()
          const stageCodeUpper = currentStage.toUpperCase()
          if (rStage && rStage !== stageCodeUpper) return false
        }

        if (isPossession && rule) {
          const mv = this.evaluateMachineVerifiedRule(rule, possessionFacts)
          if (mv.isMachineVerified) {
            return !mv.isSatisfied
          }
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
