/**
 * IWorkflowTransitionRepository
 *
 * Domain interface for workflow_transitions data access (ADR DEC-2).
 * Abstracts querying of canonical FSM transitions across workflow engines.
 */

export interface WorkflowTransitionRecord {
  transition_id: string
  workflow_code: string
  transition_name: string
  label: string
  from_state: string
  to_state: string
  required_role: string | null
  required_permission?: string | null
  guard_key: string | null
  is_active: boolean
}

export interface IWorkflowTransitionRepository {
  findTransition(params: {
    workflowCode: string
    fromState: string
    target: string // matches transition_name, to_state, or trigger
  }): Promise<WorkflowTransitionRecord | null>
}
