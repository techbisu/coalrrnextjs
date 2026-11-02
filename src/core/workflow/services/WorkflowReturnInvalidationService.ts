import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core'
import { CHECKABLE_ENTITY_TYPES, normalizeCheckableEntityType } from '@/core/config/module-codes.config'
import { EventBus } from '@/core/notifications/EventBus'
import { Audit } from '@/core/audit/services/AuditService'

export interface PhaseTransitionParams {
  processInstanceId: string
  entityType: string
  entityId: string
  fromPhase: string
  toPhase: string
  workflowCode: string
  actorUserId: string | number
}

export interface InvalidationResult {
  invalidatedSubmissions: number
  invalidatedDocuments: number
}

export class WorkflowReturnInvalidationService {
  constructor(private readonly dbClient: any = db) {}

  /**
   * Evaluates if a phase transition is a backward transition or return,
   * and cleanly invalidates downstream generated documents and checklist proofs (D9, K16).
   */
  async handlePhaseTransition(params: PhaseTransitionParams): Promise<Result<InvalidationResult>> {
    try {
      const { processInstanceId, entityType, entityId, fromPhase, toPhase, workflowCode, actorUserId } = params

      if (!workflowCode || !fromPhase || !toPhase) {
        return Ok({ invalidatedSubmissions: 0, invalidatedDocuments: 0 })
      }

      // 1. Detect if transition is a return
      const transition = await this.dbClient.workflow_transitions.findFirst({
        where: {
          workflow_code: workflowCode,
          from_state: fromPhase,
          to_state: toPhase,
          is_active: true,
        },
      })

      const isReturnRouting =
        transition?.routing_type === 'RETURN' ||
        (transition as any)?.is_return === true

      // Also check step_order from workflow_states
      const states = await this.dbClient.workflow_states.findMany({
        where: {
          workflow_code: workflowCode,
          state_code: { in: [fromPhase, toPhase] },
        },
      })

      const fromStateObj = states.find((s: any) => s.state_code === fromPhase)
      const toStateObj = states.find((s: any) => s.state_code === toPhase)

      const isStepOrderBackward =
        fromStateObj &&
        toStateObj &&
        Number(toStateObj.step_order) < Number(fromStateObj.step_order)

      const isReturn = Boolean(isReturnRouting || isStepOrderBackward)

      if (!isReturn) {
        return Ok({ invalidatedSubmissions: 0, invalidatedDocuments: 0 })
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

      // 2. Invalidate checklist submissions at or downstream of returned phase
      const submissions = await this.dbClient.checklist_submission.findMany({
        where: {
          checkable_type: { in: candidateTypes },
          checkable_id: entityId,
          status: { not: 'PENDING' },
        },
      })

      const toStateOrder = toStateObj ? Number(toStateObj.step_order) : 0

      for (const sub of submissions) {
        // Query the rule to check display/stage order
        const rule = await this.dbClient.checklist_requirement_rule.findFirst({
          where: {
            OR: [
              { chk_id: sub.chk_id },
              { chk_code: sub.chk_id },
            ],
          },
        })

        // Invalidate if downstream of or equal to returned stage, or by default on return
        const ruleOrder = rule ? Number(rule.display_order ?? 0) : 0
        const shouldInvalidate = !toStateObj || ruleOrder >= toStateOrder || sub.status === 'SUBMITTED' || sub.status === 'APPROVED'

        if (shouldInvalidate) {
          const uInput = (sub.user_input as any) || {}
          await this.dbClient.checklist_submission.update({
            where: { checklist_submission_id: sub.checklist_submission_id },
            data: {
              status: 'PENDING',
              document_id: null,
              user_input: {
                ...uInput,
                invalidated_due_to_return: toPhase,
                returned_at: new Date().toISOString(),
                returned_by: String(actorUserId),
              },
              updt_ts: new Date(),
              updt_by: String(actorUserId),
            },
          })
          invalidatedSubmissions++
        }
      }

      // 3. Invalidate generated document instances
      const documentInstances = await this.dbClient.document_instance.findMany({
        where: {
          application_id: entityId,
        },
      })

      for (const doc of documentInstances) {
        const isDocEligible =
          doc.status === 'COMPLETED' ||
          (Array.isArray(doc.signature_data_json) && doc.signature_data_json.length > 0) ||
          doc.pdf_status === 'READY' ||
          doc.pdf_status === 'COMPLETED'

        if (isDocEligible) {
          const fData = (doc.form_data as any) || {}
          await this.dbClient.document_instance.update({
            where: { document_instance_id: doc.document_instance_id },
            data: {
              status: 'DRAFT',
              pdf_status: 'STALE',
              signature_data_json: [],
              form_data: {
                ...fData,
                _invalidated_due_to_return: toPhase,
                _invalidated_at: new Date().toISOString(),
                _invalidated_by: String(actorUserId),
              },
              updt_ts: new Date(),
              updt_by: String(actorUserId),
            },
          })
          invalidatedDocuments++
        }
      }

      // 4. Audit Log
      await Audit.logCustomAction({
        activity: `Workflow return to ${toPhase} on ${entityType}:${entityId} invalidated ${invalidatedSubmissions} submissions and ${invalidatedDocuments} documents`,
        userId: String(actorUserId),
      }).catch(() => {})

      // 5. Notify connected clients via SSE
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
          timestamp: Date.now(),
        },
      }).catch(() => {})

      return Ok({
        invalidatedSubmissions,
        invalidatedDocuments,
      })
    } catch (error: any) {
      console.error('[WorkflowReturnInvalidationService] Error:', error)
      return Fail(error.message || 'Failed to handle workflow return invalidation')
    }
  }
}

export const workflowReturnInvalidationService = new WorkflowReturnInvalidationService()

