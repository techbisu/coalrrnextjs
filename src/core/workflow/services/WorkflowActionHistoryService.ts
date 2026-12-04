/**
 * WorkflowActionHistoryService (COALRR spec §2.3 / DEC-40).
 *
 * SSoT: public.workflow_action replaces dropped workflow_action_history.
 */
import { db } from '@/lib/db'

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
  targetRecipientLabel?: string | null
  comments?: string | null
  recommendations?: any
  annexureNotes?: string
  documentId?: string
  fileAttachmentId?: string | null
}

export class WorkflowActionHistoryService {
  async recordAction(input: RecordActionInput, tx?: any): Promise<string> {
    const client = tx || db
    const proc = await client.process.findFirst({
      where: { entity_id: input.entityId },
      select: { id: true },
    })

    const processId = proc?.id || '00000000-0000-0000-0000-000000000000'
    const trimmed = (input.comments || '').trim()
    if (trimmed.length < 20) {
      throw new Error('BR-29: Justification must be at least 20 characters')
    }
    const justification = trimmed

    if (!input.userId || isNaN(Number(input.userId))) {
      throw new Error('ACTOR_REQUIRED: Valid numeric userId is mandatory to record workflow action')
    }

    const action = await client.workflow_action.create({
      data: {
        process_id: processId,
        action: input.action,
        from_state: input.fromState,
        to_state: input.toState,
        actor_id: Number(input.userId),
        justification,
        recommendation: input.recommendations ? JSON.stringify(input.recommendations) : null,
      },
    })

    return action.id
  }

  async getActionHistory(entityId: string, _entityType?: string): Promise<any[]> {
    const actions = await db.workflow_action.findMany({
      where: {
        process: { entity_id: entityId },
      },
      orderBy: { created_at: 'desc' },
      include: {
        actor: { select: { user_id: true, name: true, email: true } },
      },
    })

    return actions.map((a: any) => ({
      id: a.id,
      action: a.action,
      from_state: a.from_state,
      to_state: a.to_state,
      user_id: a.actor_id,
      user_name: a.actor?.name,
      user_email: a.actor?.email,
      comments: a.justification,
      entry_ts: a.created_at,
    }))
  }

  async rehydrateEntityHistory(entityId: string): Promise<any[]> {
    return this.getActionHistory(entityId)
  }
}

export const workflowActionHistoryService = new WorkflowActionHistoryService()
