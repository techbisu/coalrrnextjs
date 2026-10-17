import { ConfigCacheService } from '@/core/config/cache/ConfigCacheService';
import { isDraftingState } from '@/core/config/module-codes.config';

export interface WorkflowStateDetails {
  state_code: string;
  label: string;
  step_order: number;
  is_terminal: boolean;
  allows_edit: boolean;
  is_initial: boolean;
  phase_category: string;
}

export interface WorkflowTransitionDetails {
  transition_name: string;
  label: string;
  from_state: string;
  to_state: string;
  required_role: string;
  required_permission: string | null;
}

export class WorkflowStateService {
  /**
   * Retrieves all active states for a given workflow machine.
   * Backed by ConfigCacheService (L1 Process Memory + L2 Redis, 5-min TTL per DEC-4).
   */
  async getStatesForMachine(workflowCode: string): Promise<WorkflowStateDetails[]> {
    return ConfigCacheService.getWorkflowMachineStates(workflowCode);
  }

  /**
   * Evaluates whether modifications/edits are allowed for an entity in the given canonical FSM state.
   *
   * Invariant (Phase 1 Single Spine):
   * allowsEdit() receives ONLY canonical workflow_states.state_code (never group codes or raw columns).
   * Any bridge from process_step_group or process_instance must be resolved explicitly via resolveCurrentState().
   */
  async allowsEdit(workflowCode: string, canonicalStateCode?: string | null): Promise<boolean> {
    if (!canonicalStateCode) return false;
    if (isDraftingState(canonicalStateCode)) return true;
    try {
      const states = await this.getStatesForMachine(workflowCode);
      const found = states.find((s) => s.state_code === canonicalStateCode);
      return found?.allows_edit ?? false;
    } catch {
      return false;
    }
  }

  /**
   * Synchronous check for editable drafting/preparation/LimitBreached phases.
   */
  allowsEditSync(stateCode?: string | null): boolean {
    return isDraftingState(stateCode);
  }

  /**
   * Returns the canonical initial state for a workflow machine.
   */
  async getInitialState(workflowCode: string): Promise<string> {
    const states = await this.getStatesForMachine(workflowCode);
    const initial = states.find((s) => s.is_initial);
    if (!initial) {
      throw new Error(`Workflow machine '${workflowCode}' has no designated initial state in public.workflow_states`);
    }
    return initial.state_code;
  }

  /**
   * Checks whether a state is terminal.
   */
  async isTerminal(workflowCode: string, stateCode?: string | null): Promise<boolean> {
    if (!stateCode) return false;
    const states = await this.getStatesForMachine(workflowCode);
    const found = states.find((s) => s.state_code === stateCode);
    return found?.is_terminal ?? false;
  }

  /**
   * Retrieves all outbound transitions from a state.
   * Backed by ConfigCacheService (L1 Process Memory + L2 Redis, 5-min TTL per DEC-4).
   */
  async getOutboundTransitions(workflowCode: string, fromState: string): Promise<WorkflowTransitionDetails[]> {
    const all = await ConfigCacheService.getWorkflowMachineTransitions(workflowCode);
    return all.filter((t) => t.from_state === fromState);
  }

  /**
   * Clears internal process cache (used for unit tests and configuration refreshes).
   */
  static clearCache(): void {
    ConfigCacheService.clearAll();
  }
}

export const workflowStateService = new WorkflowStateService();
