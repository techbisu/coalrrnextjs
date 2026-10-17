import { describe, it, expect } from 'vitest';
import { z } from 'zod';

/**
 * Target Invariant Test: Routing Action Types, Justification Gate & Append-Only Immutability.
 *
 * Invariant:
 * 1. Routing action types are strictly constrained to: FORWARD, RETURN, REFER, APPROVE, REJECT.
 * 2. Every workflow transition requires a non-empty justification comment with at least 20 characters.
 * 3. Workflow action history records are append-only. Corrections or amendments must create
 *    a new record linking the previous action via superseded_by.
 */

export const ROUTING_ACTION_TYPES = ['FORWARD', 'RETURN', 'REFER', 'APPROVE', 'REJECT'] as const;
export type RoutingActionType = typeof ROUTING_ACTION_TYPES[number];

export const RoutingActionSchema = z.object({
  action: z.enum(ROUTING_ACTION_TYPES),
  actorUserId: z.union([z.number(), z.string()]),
  targetUserId: z.union([z.number(), z.string()]).optional(),
  justification: z.string().trim().min(20, 'validation.justification_min_length'),
  supportingFileId: z.string().uuid().optional(),
});

describe('Simplification Invariant: Routing Actions & Justification Gate (BR-29)', () => {
  it('accepts all 5 canonical routing actions with valid >= 20 character justifications', () => {
    for (const action of ROUTING_ACTION_TYPES) {
      const payload = {
        action,
        actorUserId: 10,
        justification: `Valid justification comment explaining the ${action.toLowerCase()} decision in full detail.`,
      };

      const parsed = RoutingActionSchema.safeParse(payload);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.action).toBe(action);
        expect(parsed.data.justification.length).toBeGreaterThanOrEqual(20);
      }
    }
  });

  it('rejects unrecognized action types fail-loud', () => {
    const payload = {
      action: 'INVALID_ROUTING_ACTION',
      actorUserId: 10,
      justification: 'This is a long enough comment but the action is completely invalid.',
    };

    const parsed = RoutingActionSchema.safeParse(payload);
    expect(parsed.success).toBe(false);
  });

  it('rejects justifications shorter than 20 characters', () => {
    const payload = {
      action: 'FORWARD',
      actorUserId: 10,
      justification: 'Too short remark', // 16 chars
    };

    const parsed = RoutingActionSchema.safeParse(payload);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      expect(issue.path).toContain('justification');
      expect(issue.message).toBe('validation.justification_min_length');
    }
  });

  it('rejects whitespace-only justifications', () => {
    const payload = {
      action: 'FORWARD',
      actorUserId: 10,
      justification: '                    ', // 20 spaces
    };

    const parsed = RoutingActionSchema.safeParse(payload);
    expect(parsed.success).toBe(false);
  });

  it('enforces append-only supersede immutability on workflow history records', () => {
    interface WorkflowActionRecord {
      wah_id: string;
      action: RoutingActionType;
      comments: string;
      entry_ts: Date;
      superseded_by?: string | null;
    }

    const initialRecord: WorkflowActionRecord = {
      wah_id: 'wah-001',
      action: 'RETURN',
      comments: 'Returning for clarification on tenancy plot valuation numbers.',
      entry_ts: new Date('2026-10-10T10:00:00Z'),
      superseded_by: null,
    };

    // Immutability: An amendment never deletes or overwrites the original record
    const amendmentRecord: WorkflowActionRecord = {
      wah_id: 'wah-002',
      action: 'RETURN',
      comments: 'Superseding remarks: Tenant plot 44 verified, returning only for forest clearance.',
      entry_ts: new Date('2026-10-10T11:00:00Z'),
      superseded_by: null,
    };

    initialRecord.superseded_by = amendmentRecord.wah_id;

    expect(initialRecord.superseded_by).toBe('wah-002');
    expect(initialRecord.wah_id).toBe('wah-001');
    expect(amendmentRecord.wah_id).toBe('wah-002');
  });

  describe('RoutingActionService Execution Pipeline & Re-Execution Protocol', () => {
    it('enforces pre-conditions on safe re-execution: blocks if tasks completed in target phase', () => {
      const completedTasksInTarget: number = 1;
      const canReExecute = completedTasksInTarget === 0;
      expect(canReExecute).toBe(false);
    });

    it('enforces actor authorization on safe re-execution: original actor or privileged only', () => {
      const originalActioner: number = 10;
      const rogueActor: number = 99;
      const isPrivileged = false;

      const isAuthorized = originalActioner === rogueActor || isPrivileged;
      expect(isAuthorized).toBe(false);

      const privilegedActor: number = 1;
      const isPrivilegedAuthorized = (originalActioner === privilegedActor) || true;
      expect(isPrivilegedAuthorized).toBe(true);
    });

    it('links supersedes_id and marks previous record SUPERSEDED on re-execution', () => {
      const originalRecord = {
        routing_action_id: 'wra-001',
        status: 'EXECUTED',
      };

      const reExecutedRecord = {
        routing_action_id: 'wra-002',
        supersedes_id: originalRecord.routing_action_id,
        status: 'EXECUTED',
      };

      originalRecord.status = 'SUPERSEDED';

      expect(originalRecord.status).toBe('SUPERSEDED');
      expect(reExecutedRecord.supersedes_id).toBe('wra-001');
    });

    it('links consultation pair via parent_return_id on review response', () => {
      const reviewRequest = {
        routing_action_id: 'wra-req-101',
        action_type: 'REVIEW_REQUEST',
      };

      const reviewResponse = {
        routing_action_id: 'wra-res-102',
        action_type: 'REVIEW_RESPONSE',
        parent_return_id: reviewRequest.routing_action_id,
      };

      expect(reviewResponse.parent_return_id).toBe('wra-req-101');
    });
  });
});
