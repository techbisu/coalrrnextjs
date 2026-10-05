import { db } from '@/lib/db'
import type { IWorkflowTransitionRepository, WorkflowTransitionRecord } from '@/core/workflow/interfaces/IWorkflowTransitionRepository'

export class PrismaWorkflowTransitionRepository implements IWorkflowTransitionRepository {
  async findTransition(params: {
    workflowCode: string
    fromState: string
    target: string
  }): Promise<WorkflowTransitionRecord | null> {
    const row = await db.workflow_transitions.findFirst({
      where: {
        workflow_code: params.workflowCode,
        from_state: params.fromState,
        OR: [
          { transition_name: params.target },
          { to_state: params.target },
        ],
        is_active: true,
      },
    })

    if (!row) return null

    return {
      transition_id: row.transition_id,
      workflow_code: row.workflow_code,
      transition_name: row.transition_name,
      label: row.label,
      from_state: row.from_state,
      to_state: row.to_state,
      required_role: row.required_role,
      required_permission: (row as any).required_permission ?? null,
      guard_key: row.guard_key,
      is_active: row.is_active,
    }
  }
}

export const workflowTransitionRepository = new PrismaWorkflowTransitionRepository()
