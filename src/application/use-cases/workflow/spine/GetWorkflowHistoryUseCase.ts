/**
 * src/application/use-cases/workflow/spine/GetWorkflowHistoryUseCase.ts
 *
 * Clean Architecture Use Case: Query Immutable Workflow Action Audit Timeline (DEC-40).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import { normalizeModuleCode } from '@/core/config/module-codes.config'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'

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
        const procResult = await this.engine.getProcessByEntity(
          request.entityType,
          request.entityId,
          request.flowCode
        )
        if (procResult.isFailure || !procResult.value) {
          // If no process exists yet, auto-create if flowCode can be resolved, or return empty history
          let targetFlow = request.flowCode
          if (!targetFlow && request.entityType) {
            try {
              targetFlow = normalizeModuleCode(request.entityType)
            } catch {
              // ignore
            }
          }

          if (targetFlow && (FLOWS[targetFlow] || this.engine.getFlow?.(targetFlow))) {
            const createResult = await this.engine.createProcess({
              entityType: request.entityType,
              entityId: request.entityId,
              flowCode: targetFlow,
            })
            if (createResult.isSuccess && createResult.value) {
              processId = createResult.value.id
            } else {
              return Ok([])
            }
          } else {
            return Ok([])
          }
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
            select: { id: true, state: true, claimed_by: true },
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
      const userMap = new Map<number, { full_name?: string; email?: string }>()

      if (actorIds.length > 0 && client.user?.findMany) {
        try {
          const users = await client.user.findMany({
            where: { user_id: { in: actorIds } },
            select: { user_id: true, full_name: true, email: true },
          })
          for (const u of users) {
            userMap.set(Number(u.user_id), { full_name: u.full_name, email: u.email })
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

        return {
          id: String(a.id),
          processId: String(a.process_id),
          action: String(a.action),
          fromState: String(a.from_state),
          toState: String(a.to_state),
          actorId: Number(a.actor_id),
          actorName: user?.full_name,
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
            name: user?.full_name,
            email: user?.email,
          },
          created_at: createdAt,
          attachments: actionAttachments,
          canReExecute,
        }
      })

      return Ok(result)
    } catch (err: any) {
      return Fail(`GET_WORKFLOW_HISTORY_FAILED: ${err.message}`)
    }
  }
}
