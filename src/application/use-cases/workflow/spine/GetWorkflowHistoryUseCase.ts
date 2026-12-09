/**
 * src/application/use-cases/workflow/spine/GetWorkflowHistoryUseCase.ts
 *
 * Clean Architecture Use Case: Query Immutable Workflow Action Audit Timeline (DEC-40).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import {
  MODULE_CODES,
  normalizeCheckableEntityType,
  normalizeModuleCode,
} from '@/core/config/module-codes.config'
import type { WorkflowActionDTO, WorkflowTaskCompleted } from '@/core/workflow/spine/types'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'

const GENERIC_MODULE_CODES: ReadonlySet<string> = new Set([
  MODULE_CODES.LAND_SCHEDULE,
  MODULE_CODES.COMPENSATION_PAYROLL,
])

export type WorkflowTaskCompletedDTO = WorkflowTaskCompleted

export interface GetWorkflowHistoryRequest {
  processId?: string
  entityType?: string
  entityId?: string
  flowCode?: string
}

export interface WorkflowActionAttachmentDTO {
  fileId: string
  file_id: string
  fileName?: string
  original_name?: string
  fileSizeKb?: number
  mimeType?: string
  file_record?: {
    file_id: string
    original_name: string
    file_name?: string
  }
}

export interface WorkflowActionWithActorDTO extends WorkflowActionDTO {
  actorName?: string
  actorEmail?: string
  actorRole?: string
  // Compatibility aliases for timeline & drawer components
  routing_action_id?: string
  action_type?: string
  from_state?: string
  to_state?: string
  actioned_by?: number
  actioned_role?: string
  actor?: {
    name?: string
    email?: string
  }
  created_at?: Date | string
  attachments?: WorkflowActionAttachmentDTO[]
  tasksCompleted?: WorkflowTaskCompletedDTO[]
  tasks_completed?: WorkflowTaskCompletedDTO[]
  canReExecute?: boolean
}

export class GetWorkflowHistoryUseCase
  implements IUseCase<GetWorkflowHistoryRequest, WorkflowActionWithActorDTO[]>
{
  private prisma: any
  private engine: WorkflowSpineEngine

  constructor(options: { prisma?: any; engine?: WorkflowSpineEngine } = {}) {
    this.prisma = options.prisma
    this.engine =
      options.engine ??
      new WorkflowSpineEngine({
        prisma: options.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
      })
  }

  private async getPrisma(): Promise<any> {
    if (this.prisma) return this.prisma
    const { db } = await import('@/lib/db')
    this.prisma = db
    return this.prisma
  }

  async execute(
    request: GetWorkflowHistoryRequest
  ): Promise<Result<WorkflowActionWithActorDTO[]>> {
    try {
      let processId = request.processId

      if (!processId) {
        if (!request.entityType || !request.entityId) {
          return Fail('INVALID_REQUEST: Either processId or (entityType and entityId) is required')
        }
        const isGenericFlowCode = Boolean(request.flowCode && GENERIC_MODULE_CODES.has(request.flowCode))
        let procResult =
          request.flowCode && !isGenericFlowCode
            ? await this.engine.getProcessByEntity(
                request.entityType,
                request.entityId,
                request.flowCode
              )
            : null

        if (!procResult || procResult.isFailure || !procResult.value) {
          procResult = await this.engine.getProcessByEntity(
            request.entityType,
            request.entityId
          )
        }

        if (procResult.isFailure || !procResult.value) {
          try {
            const canonicalEntityType = normalizeCheckableEntityType(request.entityType)
            if (canonicalEntityType !== request.entityType) {
              procResult = await this.engine.getProcessByEntity(
                canonicalEntityType,
                request.entityId
              )
            }
          } catch {
            // Ignore non-standard entityType aliases
          }
        }
        if (procResult.isFailure || !procResult.value) {
          // A13: Do not perform write/insert operations on a read endpoint.
          // Return empty history if no process exists yet.
          return Ok([])
        } else {
          processId = procResult.value.id
        }
      }

      const client = await this.getPrisma()
      let procRecord: any = null
      if (typeof client.process?.findUnique === 'function') {
        try {
          procRecord = await client.process.findUnique({
            where: { id: processId },
            select: { id: true, state: true, claimed_by: true, entity_type: true, entity_id: true },
          })
        } catch {
          // Ignore in mocks
        }
      }
      const actions = await client.workflow_action.findMany({
        where: { process_id: processId },
        orderBy: { created_at: 'asc' },
      })

      // Fetch actor names/emails in batch
      const actorIds = Array.from(new Set(actions.map((a: any) => Number(a.actor_id))))
      const userMap = new Map<number, { name?: string; email?: string }>()

      if (actorIds.length > 0 && client.user?.findMany) {
        try {
          const users = await client.user.findMany({
            where: { user_id: { in: actorIds } },
            select: { user_id: true, name: true, email: true },
          })
          for (const u of users) {
            userMap.set(Number(u.user_id), { name: u.name ?? u.full_name, email: u.email })
          }
        } catch {
          // Ignore if user model lookup fails in isolated test environments
        }
      }

      const actionIds = actions.map((a: any) => String(a.id))

      // Batch query file_attachment rows linked to workflow_actions
      const fileAttachmentsByActionId = new Map<string, any[]>()
      if (actionIds.length > 0 && typeof client.file_attachment?.findMany === 'function') {
        try {
          const fileAtts = await client.file_attachment.findMany({
            where: {
              entity_type: 'workflow_action',
              entity_id: { in: actionIds },
            },
            include: {
              file_record: {
                select: {
                  file_id: true,
                  original_name: true,
                },
              },
            },
          })
          for (const fa of fileAtts) {
            const existing = fileAttachmentsByActionId.get(fa.entity_id) || []
            existing.push(fa)
            fileAttachmentsByActionId.set(fa.entity_id, existing)
          }
        } catch {
          // Graceful fallback for test or mock environments
        }
      }

      // Collect any unlinked fileIds referenced in action.meta
      const referencedFileIds = new Set<string>()
      for (const a of actions) {
        const meta = a.meta ? (typeof a.meta === 'string' ? JSON.parse(a.meta) : a.meta) : null
        if (typeof meta?.supportingFileId === 'string' && meta.supportingFileId.trim()) {
          referencedFileIds.add(meta.supportingFileId.trim())
        }
        if (Array.isArray(meta?.supportingFileIds)) {
          for (const fid of meta.supportingFileIds) {
            if (typeof fid === 'string' && fid.trim()) referencedFileIds.add(fid.trim())
          }
        }
        if (Array.isArray(meta?.attachmentFileIds)) {
          for (const fid of meta.attachmentFileIds) {
            if (typeof fid === 'string' && fid.trim()) referencedFileIds.add(fid.trim())
          }
        }
        if (Array.isArray(meta?.attachments)) {
          for (const att of meta.attachments) {
            const fid = (att as any)?.fileId || (att as any)?.file_id || (att as any)?.id
            if (typeof fid === 'string' && fid.trim()) referencedFileIds.add(fid.trim())
          }
        }
      }

      // Fetch file_record for referenced file IDs not already fetched
      const fileRecordMap = new Map<string, { file_id: string; original_name: string }>()
      if (referencedFileIds.size > 0 && typeof client.file_record?.findMany === 'function') {
        try {
          const records = await client.file_record.findMany({
            where: { file_id: { in: Array.from(referencedFileIds) } },
            select: { file_id: true, original_name: true },
          })
          for (const rec of records) {
            fileRecordMap.set(rec.file_id, rec)
          }
        } catch {
          // Ignore if mocked
        }
      }

      // Batch query checklist_submission and manual_milestone for the process entity
      // in case historical actions lack meta.tasks_completed
      let fallbackSubmissions: any[] = []
      let fallbackMilestones: any[] = []
      if (procRecord?.entity_id) {
        if (typeof client.checklist_submission?.findMany === 'function') {
          try {
            fallbackSubmissions = await client.checklist_submission.findMany({
              where: {
                checkable_id: procRecord.entity_id,
                status: { in: ['SUBMITTED', 'VERIFIED', 'APPROVED', 'PASSED'] },
              },
              include: {
                checklist_requirement_rule: {
                  select: { chk_code: true, title: true, description: true, stage_code: true },
                },
              },
            })
          } catch {
            // Safe in test/mock environments
          }
        }
        if (typeof client.manual_milestone?.findMany === 'function') {
          try {
            fallbackMilestones = await client.manual_milestone.findMany({
              where: { entity_id: procRecord.entity_id },
              orderBy: { entry_ts: 'desc' },
            })
          } catch {
            // Safe in test/mock environments
          }
        }
      }

      const result: WorkflowActionWithActorDTO[] = actions.map((a: any, idx: number) => {
        const user = userMap.get(Number(a.actor_id))
        const meta = a.meta ? (typeof a.meta === 'string' ? JSON.parse(a.meta) : a.meta) : null
        const isLatestAction = idx === actions.length - 1
        const canReExecute = isLatestAction && procRecord?.state === a.to_state && procRecord?.claimed_by === null

        // Build unified attachments list
        const actionAttachments: WorkflowActionAttachmentDTO[] = []
        const seenFileIds = new Set<string>()

        // 1. From database file_attachment join
        const dbAtts = fileAttachmentsByActionId.get(String(a.id)) || []
        for (const fa of dbAtts) {
          if (!seenFileIds.has(fa.file_id)) {
            seenFileIds.add(fa.file_id)
            const origName = fa.file_record?.original_name || 'Supporting Document'
            actionAttachments.push({
              fileId: fa.file_id,
              file_id: fa.file_id,
              fileName: origName,
              original_name: origName,
              file_record: {
                file_id: fa.file_id,
                original_name: origName,
                file_name: origName,
              },
            })
          }
        }

        // 2. From meta.attachments (with rich metadata)
        if (Array.isArray(meta?.attachments)) {
          for (const att of meta.attachments) {
            const fid = String(att?.fileId || att?.file_id || att?.id || '').trim()
            if (fid && !seenFileIds.has(fid)) {
              seenFileIds.add(fid)
              const rec = fileRecordMap.get(fid)
              const name = att.fileName || att.file_name || rec?.original_name || 'Supporting Document'
              actionAttachments.push({
                fileId: fid,
                file_id: fid,
                fileName: name,
                original_name: name,
                fileSizeKb: att.fileSizeKb || att.file_size_kb,
                mimeType: att.mimeType || att.mime_type,
                file_record: {
                  file_id: fid,
                  original_name: name,
                  file_name: name,
                },
              })
            }
          }
        }

        // 3. From meta.supportingFileId, supportingFileIds, or attachmentFileIds
        const singleFileId = typeof meta?.supportingFileId === 'string' ? meta.supportingFileId.trim() : null
        const listFileIds = [
          ...(Array.isArray(meta?.supportingFileIds) ? meta.supportingFileIds : []),
          ...(Array.isArray(meta?.attachmentFileIds) ? meta.attachmentFileIds : []),
        ]
        const extraFileIds = [singleFileId, ...listFileIds].filter((fid): fid is string => Boolean(fid && !seenFileIds.has(fid)))

        for (const fid of extraFileIds) {
          seenFileIds.add(fid)
          const rec = fileRecordMap.get(fid)
          const name = rec?.original_name || meta?.fileName || 'Supporting Document'
          actionAttachments.push({
            fileId: fid,
            file_id: fid,
            fileName: name,
            original_name: name,
            file_record: {
              file_id: fid,
              original_name: name,
              file_name: name,
            },
          })
        }

        const createdAt = a.created_at instanceof Date ? a.created_at : new Date(a.created_at)
        const actorRole = meta?.targetRole || meta?.actorRole || 'Officer'

        // Resolve tasks completed during this action/stage
        let actionTasks: WorkflowTaskCompletedDTO[] = []
        if (Array.isArray(meta?.tasks_completed)) {
          actionTasks = meta.tasks_completed
        } else if (Array.isArray(meta?.tasksCompleted)) {
          actionTasks = meta.tasksCompleted
        } else {
          // Dynamic compilation for historical actions without snapshot
          const seenTids = new Set<string>()
          // Time window: submissions between previous action and this action (stage tenure)
          const prevAction = actions[idx - 1]
          const stageTenureStart = prevAction?.created_at ? new Date(prevAction.created_at) : null
          const stageTenureEnd = a.created_at ? new Date(a.created_at) : null
          for (const sub of fallbackSubmissions) {
            const subActor = sub.updt_by || sub.entry_by
            const isActorMatch = String(subActor) === String(a.actor_id)
            if (!isActorMatch) continue
            // STAGE filter: only rules scoped to this stage (or universal rules)
            const subStageCode = sub.checklist_requirement_rule?.stage_code
            if (subStageCode !== null && subStageCode !== undefined && subStageCode !== a.from_state) continue
            // TIME window filter: submission must fall within this stage's tenure
            const subTs = sub.updt_ts || sub.entry_ts
            if (subTs) {
              const subTsDate = subTs instanceof Date ? subTs : new Date(subTs)
              if (stageTenureStart && subTsDate < stageTenureStart) continue
              if (stageTenureEnd && subTsDate > stageTenureEnd) continue
            }
            const tid = `chk_${sub.checklist_submission_id || sub.chk_id}`
            if (!seenTids.has(tid)) {
              seenTids.add(tid)
              actionTasks.push({
                id: tid,
                taskType: 'CHECKLIST',
                title:
                  sub.checklist_requirement_rule?.title ||
                  `Verified Checklist: ${sub.checklist_requirement_rule?.chk_code || sub.chk_id}`,
                code: sub.checklist_requirement_rule?.chk_code,
                status: sub.status === WORKFLOW_STAGE.VERIFIED ? WORKFLOW_STAGE.VERIFIED : WORKFLOW_STAGE.COMPLETED,
                completedAt: sub.updt_ts || sub.entry_ts,
                completedBy: subActor,
                documentId: sub.document_id || undefined,
              })
            }
          }
          for (const m of fallbackMilestones) {
            const isActorMatch = String(m.entry_by) === String(a.actor_id)
            if (!isActorMatch) continue
            // TIME window filter: milestone must fall within this stage's tenure
            const mTs = m.sent_at || m.received_at || m.entry_ts
            if (mTs) {
              const mTsDate = mTs instanceof Date ? mTs : new Date(mTs)
              if (stageTenureStart && mTsDate < stageTenureStart) continue
              if (stageTenureEnd && mTsDate > stageTenureEnd) continue
            }
            const tid = `milestone_${m.id}`
            if (!seenTids.has(tid)) {
              seenTids.add(tid)
              const typeLabel = m.milestone_type ? String(m.milestone_type).replace(/_/g, ' ') : 'Milestone'
              const refLabel = m.reference_no ? ` (Ref: ${m.reference_no})` : ''
              actionTasks.push({
                id: tid,
                taskType: 'MILESTONE',
                title: `${typeLabel}${refLabel}`,
                code: m.milestone_type,
                status: m.outcome || 'RECORDED',
                completedAt: m.sent_at || m.received_at || m.entry_ts,
                completedBy: m.entry_by,
                authority: m.authority_name || undefined,
                referenceNo: m.reference_no || undefined,
                remarks: m.remarks || undefined,
                documentId: m.document_id || undefined,
              })
            }
          }
          for (const att of actionAttachments) {
            const tid = `doc_${att.fileId}`
            if (!seenTids.has(tid)) {
              seenTids.add(tid)
              actionTasks.push({
                id: tid,
                taskType: 'DOCUMENT',
                title: `Attached: ${att.fileName || att.original_name || 'Supporting Document'}`,
                status: 'ATTACHED',
                completedAt: createdAt,
                completedBy: Number(a.actor_id),
                documentId: att.fileId,
              })
            }
          }
        }

        return {
          id: String(a.id),
          processId: String(a.process_id),
          action: String(a.action),
          fromState: String(a.from_state),
          toState: String(a.to_state),
          actorId: Number(a.actor_id),
          actorName: user?.name,
          actorEmail: user?.email,
          actorRole,
          justification: String(a.justification),
          recommendation: a.recommendation ? String(a.recommendation) : null,
          inReplyTo: a.in_reply_to ? String(a.in_reply_to) : null,
          meta,
          createdAt,
          // Compatibility aliases for timeline & drawer components
          routing_action_id: String(a.id),
          action_type: String(a.action),
          from_state: String(a.from_state),
          to_state: String(a.to_state),
          actioned_by: Number(a.actor_id),
          actioned_role: actorRole,
          actor: {
            name: user?.name,
            email: user?.email,
          },
          created_at: createdAt,
          attachments: actionAttachments,
          tasksCompleted: actionTasks,
          tasks_completed: actionTasks,
          canReExecute,
        }
      })

      return Ok(result)
    } catch (err: any) {
      return Fail(`GET_WORKFLOW_HISTORY_FAILED: ${err.message}`)
    }
  }
}
