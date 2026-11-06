import { FLOWS } from '@/core/workflow/spine/registry'
import type { IWorkflowTransitionRepository, WorkflowTransitionRecord } from '@/core/workflow/interfaces/IWorkflowTransitionRepository'

export class PrismaWorkflowTransitionRepository implements IWorkflowTransitionRepository {
  async findTransition(params: {
    workflowCode: string
    fromState: string
    target: string
  }): Promise<WorkflowTransitionRecord | null> {
    const flow = (FLOWS as any)[params.workflowCode]
    if (!flow) return null

    const edge = flow.transitions.find(
      (t: any) =>
        t.from === params.fromState &&
        (t.action === params.target || t.to === params.target)
    )

    if (!edge) return null

    return {
      transition_id: `${params.workflowCode}:${edge.from}->${edge.to}`,
      workflow_code: params.workflowCode,
      transition_name: edge.action,
      label: edge.metadata?.label || edge.action,
      from_state: edge.from,
      to_state: edge.to,
      required_role: edge.requiredRoles?.[0] || null,
      required_permission: edge.requiredPermissions?.[0] || null,
      guard_key: edge.guards?.[0] || null,
      is_active: true,
    }
  }
}

export const workflowTransitionRepository = new PrismaWorkflowTransitionRepository()
