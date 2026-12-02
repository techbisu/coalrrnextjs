/**
 * src/core/workflow/services/WorkflowReturnInvalidationService.ts
 *
 * Evaluates workflow return transitions using code-defined FlowDefinition state machines (DEC-40).
 * Eliminates legacy database queries (workflow_transitions, workflow_states).
 * Atomically marks downstream documents STALE (status='DRAFT', pdf_status='STALE', signature_data_json=[])
 * while strictly preserving user form_data (D9, K16).
 * Resets downstream checklist submissions to PENDING and memory-pins previous forwarder.
 */

import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core'
import { CHECKABLE_ENTITY_TYPES, normalizeCheckableEntityType, MODULE_CODES } from '@/core/config/module-codes.config'
import { EventBus } from '@/core/notifications/EventBus'
import { Audit } from '@/core/audit/services/AuditService'
import { FLOWS } from '@/core/workflow/spine/registry'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { FlowDefinition } from '@/core/workflow/spine/types'
import { sealDossierUseCase } from './SealDossierUseCase'
import { ITransactionManager } from '@/core/database/ITransactionManager'

export interface PhaseTransitionParams {
  processInstanceId: string
  entityType: string
  entityId: string
  fromPhase: string
  toPhase: string
  workflowCode: string
  actorUserId: string | number
  justification?: string
}

export interface InvalidationResult {
  invalidatedSubmissions: number
  invalidatedDocuments: number
  pinnedUserId?: number | string | null
}

export class WorkflowReturnInvalidationService {
  constructor(private readonly dbClient: any = db) {}

  /**
   * Helper to resolve the code-defined FlowDefinition for a given workflow code or entity.
   */
  private resolveFlowDefinition(workflowCode: string): FlowDefinition | null {
    if (!workflowCode) return null

    // 1. Exact match in registry
    if (FLOWS[workflowCode]) return FLOWS[workflowCode]
    const upper = workflowCode.toUpperCase()
    if (FLOWS[upper]) return FLOWS[upper]

    // 2. Keyword matching for common workflow prefixes and aliases
    if (/CBA/i.test(workflowCode)) return FLOWS[MODULE_CODES.LAND_SCHEDULE_CBA] || null
    if (/DP/i.test(workflowCode)) return FLOWS[MODULE_CODES.LAND_SCHEDULE_DP] || null
    if (/RFCTLARR/i.test(workflowCode)) return FLOWS[MODULE_CODES.LAND_SCHEDULE_RFCTLARR] || null
    if (/PAYROLL/i.test(workflowCode)) return FLOWS[MODULE_CODES.COMPENSATION_PAYROLL] || null
    if (/CLAIM/i.test(workflowCode)) return FLOWS[MODULE_CODES.FORM_I_CLAIM] || null
    if (/EMPLOY/i.test(workflowCode)) return FLOWS[MODULE_CODES.EMPLOYMENT_APP] || null
    if (/POSS/i.test(workflowCode)) return FLOWS[MODULE_CODES.POSSESSION] || null
    if (/PROJ/i.test(workflowCode)) return FLOWS[MODULE_CODES.PROJECT_MASTER] || null

    // 3. Search across all flows for matching state names
    for (const flow of Object.values(FLOWS)) {
      if (flow && flow.flowCode === workflowCode) return flow
    }

    return null
  }

  /**
   * Evaluates if a phase transition is a backward transition or return using FlowDefinition,
   * and cleanly invalidates downstream generated documents and checklist proofs (D9, K16).
   */
  async handlePhaseTransition(params: {
    processInstanceId: string
    entityType: string
    entityId: string
    fromPhase: string
    toPhase: string
    workflowCode: string
    actorUserId: string | number
    justification?: string
    txClient?: any
  }): Promise<Result<InvalidationResult>> {
    try {
      const {
        processInstanceId,
        entityType,
        entityId,
        fromPhase,
        toPhase,
        workflowCode,
        actorUserId,
        justification,
        txClient,
      } = params

      const client = txClient || this.dbClient

      if (!workflowCode || !fromPhase || !toPhase) {
        return Ok({ invalidatedSubmissions: 0, invalidatedDocuments: 0 })
      }

      // 1. Detect if transition is a return using code-defined FlowDefinition
      const flow = this.resolveFlowDefinition(workflowCode)

      let isReturn = false
      let fromIdx = -1
      let toIdx = -1

      if (flow) {
        const canonicalFrom = fromPhase.trim()
        const canonicalTo = toPhase.trim()

        const matchesPhase = (candidate: unknown, canonical: string): boolean =>
          typeof candidate === 'string' && candidate.trim() === canonical

        // Match edge in flow.transitions (null-safe against partially defined flow entries)
        const edge = flow.transitions.find(
          (t) => matchesPhase(t?.from, canonicalFrom) && matchesPhase(t?.to, canonicalTo)
        )

        const isReturnAction = edge?.action === 'RETURN' || (edge as any)?.is_return === true

        // Match state indices in flow.states
        const stateKeys = Object.keys(flow.states)
        fromIdx = stateKeys.findIndex(
          (k) =>
            matchesPhase(k, canonicalFrom) ||
            matchesPhase(flow.states[k]?.code, canonicalFrom) ||
            matchesPhase(flow.states[k]?.label, canonicalFrom)
        )
        toIdx = stateKeys.findIndex(
          (k) =>
            matchesPhase(k, canonicalTo) ||
            matchesPhase(flow.states[k]?.code, canonicalTo) ||
            matchesPhase(flow.states[k]?.label, canonicalTo)
        )

        const isStepOrderBackward = fromIdx !== -1 && toIdx !== -1 && toIdx < fromIdx
        const isToInitialState =
          (toIdx === 0 ||
            matchesPhase(flow.initialState, canonicalTo) ||
            canonicalTo.toLowerCase().includes('draft')) &&
          !matchesPhase(canonicalFrom, canonicalTo)

        isReturn = Boolean(isReturnAction || isStepOrderBackward || isToInitialState)
      } else {
        // Heuristic fallback when flow is not found in registry:
        // 'Drafting' or lower stages indicate a return
        const isBackwardToDraft =
          toPhase.toLowerCase().includes('draft') && !fromPhase.toLowerCase().includes('draft')
        isReturn = isBackwardToDraft
      }

      if (!isReturn) {
        return Ok({ invalidatedSubmissions: 0, invalidatedDocuments: 0 })
      }

      // 2. BR-29: Assert justification length >= 20 characters on return (G-8)
      if (justification === undefined || justification.trim().length < 20) {
        return Fail('BR-29: Return actions require a justification of at least 20 characters')
      }

      // 2b. CR4: Assert dossier seal before any mutation (G-3)
      // A return invalidating artifacts of a sealed dossier breaks the seal invariant.
      // If the dossier is sealed, the return is only allowed with an explicit override.
      const sealGate = await sealDossierUseCase.assertMutationAllowed({
        checkableType: entityType,
        checkableId: entityId,
        mutation: 'workflow_return_invalidation',
      })
      if (sealGate.isFailure) {
        return Fail(
          `CR4: Dossier sealed — return invalidation blocked: ${String(sealGate.error)}`
        )
      }

      let canonicalType: string = entityType
      try {
        canonicalType = normalizeCheckableEntityType(entityType)
      } catch {
        canonicalType = entityType
      }

      const candidateTypes = Array.from(new Set([canonicalType, entityType]))
      let invalidatedSubmissions = 0
      let invalidatedDocuments = 0

      // 3. Memory-pin previous forwarder
      let pinnedUserId: number | string | null = null
      try {
        if (client?.workflow_action?.findFirst) {
          const prevAction = await client.workflow_action.findFirst({
            where: processInstanceId
              ? {
                  process_id: processInstanceId,
                  to_state: toPhase,
                }
              : {
                  process: {
                    entity_id: entityId,
                  },
                  to_state: toPhase,
                },
            orderBy: { created_at: 'desc' },
            select: { actor_id: true },
          })
          if (prevAction?.actor_id) {
            pinnedUserId = prevAction.actor_id
          }
        }
      } catch {
        // best-effort lookup
      }

      // 4. Invalidate checklist submissions at or downstream of returned phase (G-1)
      // Stage-scoped only: invalidate strictly when ruleOrder >= toStateOrder.
      // Never auto-remove APPROVED upstream evidence (ruleOrder < toStateOrder).
      if (client?.checklist_submission?.findMany) {
        const rawSubmissions = await client.checklist_submission.findMany({
          where: {
            checkable_type: { in: candidateTypes },
            checkable_id: entityId,
            status: { not: 'PENDING' },
          },
        })
        const submissions = Array.isArray(rawSubmissions) ? rawSubmissions : []

        const toStateOrder = toIdx >= 0 ? toIdx + 1 : 0

        for (const sub of submissions) {
          let shouldInvalidate = false

          if (client?.checklist_requirement_rule?.findFirst) {
            const rule = await client.checklist_requirement_rule.findFirst({
              where: { chk_id: sub.chk_id },
              select: { display_order: true },
            })
            const ruleOrder = rule ? Number(rule.display_order ?? 0) : 0

            // Stage-scoped invalidation: only rules at or downstream of the returned-to phase
            const isDownstreamOrSame = ruleOrder >= toStateOrder
            const isApprovedUpstream = sub.status === WORKFLOW_STAGE.APPROVED && ruleOrder < toStateOrder

            // Never auto-remove approved upstream evidence
            shouldInvalidate = isDownstreamOrSame && !isApprovedUpstream
          } else {
            // Fallback when no rules table: stage-scoped by status only
            shouldInvalidate = toStateOrder === 0 || sub.status === WORKFLOW_STAGE.SUBMITTED
          }

          if (shouldInvalidate && client?.checklist_submission?.update) {
            const uInput = (sub.user_input as any) || {}
            await client.checklist_submission.update({
              where: { checklist_submission_id: sub.checklist_submission_id },
              data: {
                status: 'PENDING',
                document_id: null,
                user_input: {
                  ...uInput,
                  invalidated_due_to_return: toPhase,
                  returned_at: new Date().toISOString(),
                  returned_by: String(actorUserId),
                  pinned_user_id: pinnedUserId ? String(pinnedUserId) : undefined,
                },
                updt_ts: new Date(),
                updt_by: String(actorUserId),
              },
            })
            invalidatedSubmissions++
          }
        }
      }

      // 5. Invalidate generated document instances atomically while preserving form_data (G-2)
      if (client?.document_instance?.findMany) {
        const rawDocs = await client.document_instance.findMany({
          where: {
            application_id: entityId,
          },
        })
        const documentInstances = Array.isArray(rawDocs) ? rawDocs : []

        for (const doc of documentInstances) {
          const isDocEligible =
            doc.status === 'COMPLETED' ||
            (Array.isArray(doc.signature_data_json) && doc.signature_data_json.length > 0) ||
            doc.pdf_status === 'READY' ||
            doc.pdf_status === 'COMPLETED'

          if (isDocEligible && client?.document_instance?.update) {
            const fData = (doc.form_data as any) || {}
            const oldSignatures = Array.isArray(doc.signature_data_json)
              ? doc.signature_data_json
              : []

            // G-2: Archive invalidated signature evidence before clearing
            const signatureHistory = Array.isArray(fData._signature_history)
              ? fData._signature_history
              : []
            if (oldSignatures.length > 0) {
              signatureHistory.push({
                signatures: oldSignatures,
                invalidated_due_to_return: toPhase,
                invalidated_by: String(actorUserId),
                invalidated_at: new Date().toISOString(),
                document_instance_id: doc.document_instance_id,
              })
            }

            await client.document_instance.update({
              where: { document_instance_id: doc.document_instance_id },
              data: {
                status: 'DRAFT',
                pdf_status: 'STALE',
                signature_data_json: [],
                form_data: {
                  ...fData,
                  _signature_history: signatureHistory,
                  _invalidated_due_to_return: toPhase,
                  _invalidated_at: new Date().toISOString(),
                  _invalidated_by: String(actorUserId),
                  _pinned_user_id: pinnedUserId ? String(pinnedUserId) : undefined,
                },
                updt_ts: new Date(),
                updt_by: String(actorUserId),
              },
            })
            invalidatedDocuments++
          }
        }
      }

      // 6. Audit Log
      await Audit.logCustomAction({
        activity: `Workflow return to ${toPhase} on ${entityType}:${entityId} invalidated ${invalidatedSubmissions} submissions and ${invalidatedDocuments} documents`,
        userId: String(actorUserId),
      }).catch(() => {})

      // 7. Notify connected clients via SSE
      await EventBus.publish({
        event_name: 'CHECKLIST_UPDATED',
        module: entityType,
        entity_id: entityId,
        user_id: String(actorUserId),
        data: {
          action: 'workflow_return_invalidated',
          fromPhase,
          toPhase,
          invalidatedSubmissions,
          invalidatedDocuments,
          pinned_user_id: pinnedUserId,
          timestamp: Date.now(),
        },
      }).catch(() => {})

      return Ok({
        invalidatedSubmissions,
        invalidatedDocuments,
        pinnedUserId,
      })
    } catch (error: any) {
      console.error('[WorkflowReturnInvalidationService] Error:', error)
      return Fail(error.message || 'Failed to handle workflow return invalidation')
    }
  }
}

export const workflowReturnInvalidationService = new WorkflowReturnInvalidationService()
