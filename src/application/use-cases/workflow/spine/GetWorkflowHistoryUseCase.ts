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

export interface WorkflowActionWithActorDTO extends WorkflowActionDTO {
  actorName?: string
  actorEmail?: string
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

      const result: WorkflowActionWithActorDTO[] = actions.map((a: any) => {
        const user = userMap.get(Number(a.actor_id))
        return {
          id: String(a.id),
          processId: String(a.process_id),
          action: String(a.action),
          fromState: String(a.from_state),
          toState: String(a.to_state),
          actorId: Number(a.actor_id),
          actorName: user?.full_name,
          actorEmail: user?.email,
          justification: String(a.justification),
          recommendation: a.recommendation ? String(a.recommendation) : null,
          inReplyTo: a.in_reply_to ? String(a.in_reply_to) : null,
          meta: a.meta ? (typeof a.meta === 'string' ? JSON.parse(a.meta) : a.meta) : null,
          createdAt: a.created_at instanceof Date ? a.created_at : new Date(a.created_at),
        }
      })

      return Ok(result)
    } catch (err: any) {
      return Fail(`GET_WORKFLOW_HISTORY_FAILED: ${err.message}`)
    }
  }
}
