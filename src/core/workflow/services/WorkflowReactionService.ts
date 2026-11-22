import { db } from '@/lib/db';
import { Result, Ok, Fail } from '@/core';
import { IWorkflowReactionService, WorkflowReactionRule } from '../interfaces/IWorkflowReaction';
// Removed workflowEngineServer import

/**
 * WorkflowReactionService — reaction-rule lookup.
 *
 * The original implementation queried `db.workflow_reaction`, a table that was
 * never created in any schema (confirmed by the DB cross-reference audit) —
 * every call crashed with a TypeError before hitting the database.
 *
 * Until a dedicated `workflow_reaction` table is delivered (M-design backlog),
 * rules are sourced from the canonical `event_registry` (model `event_registry`,
 * table public.event_registry), which already drives notification rules.
 * Field mapping:
 *   trigger_event -> event_name      (unique per event)
 *   module_code   -> module
 *   condition_json, rule_type, action_code, workflow_state -> not modeled -> defaults
 *   priority      -> not modeled -> 0
 *   is_active     -> registry rows are active by definition (see isRuleActive)
 */
export class WorkflowReactionService implements IWorkflowReactionService {
  async findReactions(triggerEvent: string, context: Record<string, unknown> = {}): Promise<WorkflowReactionRule[]> {
    try {
      if (!db?.event_registry?.findMany) {
        return [];
      }
      const rows = await db.event_registry.findMany({
        where: { event_name: triggerEvent },
      });

      return rows.map((r) => ({
        id: r.id,
        moduleCode: r.module,
        processCode: r.module,
        triggerEvent: r.event_name,
        conditionJson: {},
        ruleType: 'TRIGGER',
        actionCode: r.event_name,
        priority: 0,
        isActive: true,
      }));
    } catch (e) {
      console.error('WorkflowReactionService.findReactions error:', e);
      return [];
    }
  }

  async handleEvent(
    triggerEvent: string,
    eventPayload: { entityType: string; entityId: string; currentState?: string; data?: Record<string, unknown> }
  ): Promise<void> {
    try {
      const matchingRules = await this.findReactions(triggerEvent, eventPayload.data ?? {});
      if (matchingRules.length === 0) return;

      for (const rule of matchingRules) {
        if (rule.ruleType === 'TRIGGER' && rule.actionCode) {
          // Attempt automatic state transition via new engine (To be implemented if needed)
          console.warn(`[WorkflowReactionService] Automatic transition for ${rule.actionCode} is disabled in the new Task-Driven engine.`);
        }
      }
    } catch (e) {
      console.error('WorkflowReactionService.handleEvent error:', e);
    }
  }
}

export const workflowReactionService = new WorkflowReactionService();
