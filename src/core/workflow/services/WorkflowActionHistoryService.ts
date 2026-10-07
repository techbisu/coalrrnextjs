/**
 * WorkflowActionHistoryService (COALRR spec §2.3).
 *
 * Polymorphic, module-agnostic service for recording and querying workflow state
 * transition history across any module (land_schedule, compensation_payroll, etc.).
 *
 * Integrates with:
 *  - public.workflow_action_history (Transition history & justification remarks)
 *  - public.file_attachment (Polymorphic file links to file_record)
 *  - public.user (Actor user profile relation)
 */
import { db } from '@/lib/db'
import { normalizeModuleCode, getEntityTypeForModule, CanonicalModuleCode } from '@/core/config/module-codes.config'

export interface RecordActionInput {
  moduleCode?: string
  entityType?: string
  entityId: string
  workflowCode?: string
  action: string
  fromState: string
  toState: string
  userId?: number
  userEmail?: string | null
  targetRecipientLabel?: string | null | null
  comments?: string | null | null
  recommendations?: any
  annexureNotes?: string
  documentId?: string
  /**
   * Optional: a pre-verified file_record id to link as supporting documentation.
   * When provided & non-empty, recordAction links it via file_attachment WITHOUT re-uploading.
   * This is the supported path for workflow forward/return supporting-file upload:
   * the caller first uploads through the file-manager entrypoint, receives file_id,
   * then passes it here. Null/empty = no attachment.
   */
  fileAttachmentId?: string | null
}

export class WorkflowActionHistoryService {
  /**
   * Records a workflow state transition event & links attachment in public.file_attachment if documentId provided.
   */
  async recordAction(input: RecordActionInput, tx?: any): Promise<string> {
    const client = tx || db
    const canonicalCode: CanonicalModuleCode = normalizeModuleCode(input.moduleCode || input.workflowCode || input.entityType)
    const entityType = input.entityType || getEntityTypeForModule(canonicalCode)

    const history = await (client as any).workflow_action_history.create({
      data: {
        entity_type: entityType,
        entity_id: input.entityId,
        workflow_code: canonicalCode,
        action: input.action,
        from_state: input.fromState,
        to_state: input.toState,
        user_id: input.userId || null,
        target_recipient_label: input.targetRecipientLabel || null,
        comments: input.comments || null,
        recommendations_json: input.recommendations ? JSON.parse(JSON.stringify(input.recommendations)) : null,
        annexure_notes: input.annexureNotes || null,
        entry_by: input.userEmail || 'system',
        updt_by: input.userEmail || 'system'
      }
    })

    // Link a supporting (already-verified) file attachment, if provided.
    // Preferred path for workflow forward/return: caller uploads via file manager first,
    // receives file_id, then passes fileAttachmentId here.
    if (input.fileAttachmentId) {
      await client.file_attachment.upsert({
        where: {
          file_id_entity_type_entity_id: {
            file_id: input.fileAttachmentId,
            entity_type: 'workflow_action_history',
            entity_id: history.wah_id,
          },
        },
        create: {
          file_attachment_id: `att_${history.wah_id}`,
          file_id: input.fileAttachmentId,
          entity_type: 'workflow_action_history',
          entity_id: history.wah_id,
          module: 'WORKFLOW_JUSTIFICATION',
          attached_by: input.userEmail || 'system',
          entry_by: input.userEmail || 'system',
          updt_ts: new Date(),
        },
        update: {
          updt_ts: new Date(),
        },
      })
    }

    // Legacy path: a raw documentId (back-compat for callers that still pass an unverified
    // file id). Kept for backward compatibility; new workflow code should prefer fileAttachmentId.
    if (input.documentId && !input.fileAttachmentId) {
      await db.file_attachment.upsert({
        where: {
          file_id_entity_type_entity_id: {
            file_id: input.documentId,
            entity_type: 'workflow_action_history',
            entity_id: history.wah_id
          }
        },
        create: {
          file_attachment_id: `att_${history.wah_id}`,
          file_id: input.documentId,
          entity_type: 'workflow_action_history',
          entity_id: history.wah_id,
          module: 'WORKFLOW_JUSTIFICATION',
          attached_by: input.userEmail || 'system',
          entry_by: input.userEmail || 'system',
          updt_by: input.userEmail || 'system',
          updt_ts: new Date()
        },
        update: {
          updt_ts: new Date()
        }
      })
    }

    return history.wah_id
  }

  /**
   * Fetches full timeline history for any module entity including user details and file_attachment attachments.
   */
  async getHistoryForEntity(rawModuleCode: string, entityId: string) {
    const canonicalCode = normalizeModuleCode(rawModuleCode)
    const entityType = getEntityTypeForModule(canonicalCode)

    const historyRecords = await db.workflow_action_history.findMany({
      where: {
        OR: [
          { entity_type: entityType, entity_id: entityId },
          { workflow_code: canonicalCode, entity_id: entityId }
        ]
      },
      orderBy: { entry_ts: 'desc' },
      include: {
        user: {
          select: { user_id: true, name: true, designation: true, mobile: true, email: true }
        }
      }
    })

    // Hydrate justification file attachments from public.file_attachment
    const wahIds = historyRecords.map((h: any) => h.wah_id)
    const attachments = await db.file_attachment.findMany({
      where: {
        entity_type: 'workflow_action_history',
        entity_id: { in: wahIds }
      },
      include: {
        file_record: {
          select: { file_id: true, original_name: true }
        }
      }
    })

    const attachmentMap = new Map(attachments.map((a: any) => [a.entity_id, a.file_record]))

    return historyRecords.map((record: any) => ({
      ...record,
      attachment: attachmentMap.get(record.wah_id) || null
    }))
  }

  /**
   * Fetches full timeline history with fallback to process_instance and timeline_event,
   * plus parallel review tasks for the entity.
   */
  async getEntityHistoryWithFallback(rawModuleCode: string, entityId: string): Promise<{
    history: any[]
    parallelTasks: Array<{ review_task_id: string; role: string; status: string; entry_ts: string }>
  }> {
    const canonicalModule = normalizeModuleCode(rawModuleCode)
    let history = await this.getHistoryForEntity(canonicalModule, entityId)
    let parallelTasks: Array<{ review_task_id: string; role: string; status: string; entry_ts: string }> = []

    const instance = await db.process_instance.findFirst({
      where: { entity_id: entityId },
      orderBy: { entry_ts: 'desc' },
    })

    if (instance) {
      const tasks = await db.workflow_task.findMany({
        where: {
          process_instance_id: instance.id,
          task_type: 'PARALLEL_REVIEW',
        },
        orderBy: { entry_ts: 'desc' },
      })

      if (tasks.length > 0) {
        parallelTasks = tasks.map((t) => ({
          review_task_id: t.workflow_task_id,
          role: t.assigned_role || '',
          status: t.status,
          entry_ts: t.entry_ts instanceof Date ? t.entry_ts.toISOString() : new Date(t.entry_ts).toISOString(),
        }))
      }

      if (!history || history.length === 0) {
        const timelineEvents = await db.timeline_event.findMany({
          where: { process_instance_id: instance.id },
          orderBy: { created_at: 'desc' },
        })

        if (timelineEvents.length > 0) {
          const actorIds = timelineEvents.map((e) => e.actor_user_id).filter(Boolean).map(Number)
          const actors =
            actorIds.length > 0
              ? await db.user.findMany({
                  where: { user_id: { in: actorIds } },
                  select: { user_id: true, name: true, designation: true, mobile: true, email: true },
                })
              : []
          const actorMap = new Map(actors.map((u) => [u.user_id, u]))

          history = timelineEvents.map((ev) => {
            const meta = (ev.metadata_json as any) || {}
            const actor = ev.actor_user_id ? actorMap.get(Number(ev.actor_user_id)) : undefined

            return {
              wah_id: ev.id,
              action: ev.event_type,
              from_state: meta.from_phase || meta.from_state || '',
              to_state: meta.target_phase || meta.to_phase || meta.phase_code || '',
              user_id: ev.actor_user_id ? Number(ev.actor_user_id) : undefined,
              user_name_label: actor?.name || meta.actor_name,
              user_role_label: ev.actor_role || undefined,
              target_recipient_label: meta.target_role || undefined,
              comments: ev.message || undefined,
              recommendations_json: meta.recommendations || null,
              annexure_notes: meta.annexure_notes || undefined,
              entry_ts: ev.created_at.toISOString(),
              user: actor
                ? {
                    id: actor.user_id,
                    name: actor.name,
                    designation: actor.designation || undefined,
                    mobile: actor.mobile || undefined,
                    email: actor.email || undefined,
                  }
                : undefined,
              attachment: null,
            } as any
          })
        }
      }
    }

    return {
      history: history || [],
      parallelTasks,
    }
  }
}

export const workflowActionHistoryService = new WorkflowActionHistoryService()
