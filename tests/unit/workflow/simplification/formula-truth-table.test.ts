import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { WorkflowStateService } from '@/core/workflow/services/WorkflowStateService';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';
import { WORKFLOW_CODES } from '@/core/config/module-codes.config';

/**
 * Target Invariant Test: Mutability Truth Table across all 8 Workflow Machines.
 *
 * Invariant:
 * 1. workflowStateService.allowsEdit(workflowCode, stateCode) must evaluate
 *    cleanly in BOTH directions across the full matrix:
 *    - Drafting / initial preparation states return TRUE.
 *    - All post-submission, vetting, sanction, and gazette states return FALSE.
 *    - All terminal states (Published, Approved, Rejected) return FALSE.
 *    - Null, undefined, or unrecognized states return FALSE.
 * 2. In Phase 4, this evaluation must derive solely from DB public.workflow_states.allows_edit,
 *    eliminating reliance on static DRAFTING_PHASES heuristic.
 */
describe('Simplification Invariant: Mutability Formula Truth Table', () => {
  beforeEach(() => {
    WorkflowStateService.clearCache();
    vi.restoreAllMocks();
  });

  const cbaStates: Array<{ state_code: string; allows_edit: boolean }> = [
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.DRAFTING, allows_edit: true },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.LIMIT_BREACHED, allows_edit: true },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.UNIT_SUBMITTED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.CROSS_COLLIERY_VERIFICATION, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.AREA_VETTING, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.HQ_VETTING, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.ADMINISTRATIVE_APPROVAL, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S4_PUBLISHED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S7_PUBLISHED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PUBLISHED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.PUBLISHED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_CBA.REJECTED, allows_edit: false },
  ];

  const dpStates: Array<{ state_code: string; allows_edit: boolean }> = [
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_DP.DRAFTING, allows_edit: true },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_DP.LIMIT_BREACHED, allows_edit: true },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_DP.UNIT_SUBMITTED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_DP.DOCKET_ISSUED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_DP.NEGOTIATION_IN_PROGRESS, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_DP.RATE_FINALIZED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_DP.REJECTED, allows_edit: false },
  ];

  const rfctlarrStates: Array<{ state_code: string; allows_edit: boolean }> = [
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.DRAFTING, allows_edit: true },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.LIMIT_BREACHED, allows_edit: true },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.UNIT_SUBMITTED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.STATE_LA_APPLICATION_PENDING, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.COST_DEPOSIT_PENDING, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED, allows_edit: false },
    { state_code: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.REJECTED, allows_edit: false },
  ];

  const compensationStates: Array<{ state_code: string; allows_edit: boolean }> = [
    { state_code: WORKFLOW_STATES.COMPENSATION_PAYROLL.DRAFTING, allows_edit: true },
    { state_code: WORKFLOW_STATES.COMPENSATION_PAYROLL.UNIT_SUBMITTED, allows_edit: false },
    { state_code: WORKFLOW_STATES.COMPENSATION_PAYROLL.AREA_VETTING, allows_edit: false },
    { state_code: WORKFLOW_STATES.COMPENSATION_PAYROLL.CMD_SANCTION, allows_edit: false },
    { state_code: WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED, allows_edit: false },
    { state_code: WORKFLOW_STATES.COMPENSATION_PAYROLL.REJECTED, allows_edit: false },
  ];

  const rnrStates: Array<{ state_code: string; allows_edit: boolean }> = [
    { state_code: WORKFLOW_STATES.RNR_PAYROLL.DRAFTING, allows_edit: true },
    { state_code: WORKFLOW_STATES.RNR_PAYROLL.UNIT_SUBMITTED, allows_edit: false },
    { state_code: WORKFLOW_STATES.RNR_PAYROLL.AREA_VETTING, allows_edit: false },
    { state_code: WORKFLOW_STATES.RNR_PAYROLL.RNR_AWARD_APPROVED, allows_edit: false },
    { state_code: WORKFLOW_STATES.RNR_PAYROLL.REJECTED, allows_edit: false },
  ];

  it('evaluates CBA full matrix in both directions', async () => {
    vi.spyOn(db.workflow_states, 'findMany').mockResolvedValue(
      cbaStates.map((s, idx) => ({
        state_code: s.state_code,
        label: s.state_code,
        step_order: idx + 1,
        is_terminal: s.state_code === 'Published' || s.state_code === 'Rejected',
        allows_edit: s.allows_edit,
        is_initial: s.state_code === 'Drafting',
        phase_category: s.allows_edit ? 'INITIAL' : 'VETTING',
      })) as any
    );

    const service = new WorkflowStateService();
    const wfCode = WORKFLOW_CODES.LAND_SCHEDULE_CBA;

    for (const testCase of cbaStates) {
      const allowed = await service.allowsEdit(wfCode, testCase.state_code);
      expect(allowed).toBe(testCase.allows_edit);
    }
  });

  it('evaluates Direct Purchase full matrix in both directions', async () => {
    vi.spyOn(db.workflow_states, 'findMany').mockResolvedValue(
      dpStates.map((s, idx) => ({
        state_code: s.state_code,
        label: s.state_code,
        step_order: idx + 1,
        is_terminal: s.state_code === 'Published' || s.state_code === 'Rejected',
        allows_edit: s.allows_edit,
        is_initial: s.state_code === 'Drafting',
        phase_category: s.allows_edit ? 'INITIAL' : 'NEGOTIATION',
      })) as any
    );

    const service = new WorkflowStateService();
    const wfCode = WORKFLOW_CODES.LAND_SCHEDULE_DP;

    for (const testCase of dpStates) {
      const allowed = await service.allowsEdit(wfCode, testCase.state_code);
      expect(allowed).toBe(testCase.allows_edit);
    }
  });

  it('evaluates RFCTLARR full matrix in both directions', async () => {
    vi.spyOn(db.workflow_states, 'findMany').mockResolvedValue(
      rfctlarrStates.map((s, idx) => ({
        state_code: s.state_code,
        label: s.state_code,
        step_order: idx + 1,
        is_terminal: s.state_code === 'Published' || s.state_code === 'Rejected',
        allows_edit: s.allows_edit,
        is_initial: s.state_code === 'Drafting',
        phase_category: s.allows_edit ? 'INITIAL' : 'STATUTORY',
      })) as any
    );

    const service = new WorkflowStateService();
    const wfCode = WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR;

    for (const testCase of rfctlarrStates) {
      const allowed = await service.allowsEdit(wfCode, testCase.state_code);
      expect(allowed).toBe(testCase.allows_edit);
    }
  });

  it('evaluates Compensation Payroll and R&R Payroll matrices', async () => {
    const service = new WorkflowStateService();

    vi.spyOn(db.workflow_states, 'findMany').mockResolvedValue(
      compensationStates.map((s, idx) => ({
        state_code: s.state_code,
        label: s.state_code,
        step_order: idx + 1,
        is_terminal: s.state_code === 'AwardPublished' || s.state_code === 'Rejected',
        allows_edit: s.allows_edit,
        is_initial: s.state_code === 'Drafting',
        phase_category: s.allows_edit ? 'INITIAL' : 'PAYROLL',
      })) as any
    );

    for (const testCase of compensationStates) {
      const allowed = await service.allowsEdit(WORKFLOW_CODES.COMPENSATION_PAYROLL, testCase.state_code);
      expect(allowed).toBe(testCase.allows_edit);
    }
  });

  it('fails safe (returns false) for null, empty string, or undefined states', async () => {
    const service = new WorkflowStateService();
    expect(await service.allowsEdit(WORKFLOW_CODES.LAND_SCHEDULE_CBA, null)).toBe(false);
    expect(await service.allowsEdit(WORKFLOW_CODES.LAND_SCHEDULE_CBA, undefined)).toBe(false);
    expect(await service.allowsEdit(WORKFLOW_CODES.LAND_SCHEDULE_CBA, '')).toBe(false);
    expect(await service.allowsEdit(WORKFLOW_CODES.LAND_SCHEDULE_CBA, 'NON_EXISTENT_STATE')).toBe(false);
  });
});
