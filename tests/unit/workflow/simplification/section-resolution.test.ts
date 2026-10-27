import { describe, it, expect } from 'vitest';
import {
  SectionRegistry,
  type ProposalSectionContext,
  type SectionEvaluationResult,
} from '@/core/workflow/sections/SectionRegistry';

/**
 * Target Invariant Test: SectionRegistry Dynamic Proposal Section Evaluation.
 *
 * Invariant:
 * 1. Proposal section states (PLOT_SCHEDULE, CALCULATION_SHEET, RATES, ADJACENT_MINES, CL_CHECKLIST, ROOR_SHARE_REGISTER)
 *    must be dynamically evaluated from entity data and workflow mutability.
 * 2. Section mutability is strictly derived from the workflow state (allowsEdit),
 *    never from arbitrary ad-hoc flags or UI state.
 * 3. Section completeness is derived from domain validation rules (e.g. non-empty plots,
 *    positive rates, zero calculation discrepancies, locked share register).
 */

describe('Simplification Invariant: Dynamic Section Resolution', () => {
  it('marks all sections editable when workflow state allows edit (Drafting)', () => {
    const ctx: ProposalSectionContext = {
      workflowCode: 'LAND_SCHEDULE_CBA',
      currentState: 'Drafting',
      allowsEdit: true,
      plotsCount: 5,
      ratesConfigured: true,
      costSheetCalculated: true,
      mandatoryDocsCount: 2,
    };

    const sections: SectionEvaluationResult[] = SectionRegistry.evaluateAll(ctx);
    expect(sections).toHaveLength(3);
    for (const section of sections) {
      expect(section.isEditable).toBe(true);
      expect(section.isComplete).toBe(true);
      expect(section.errors).toHaveLength(0);
    }
  });

  it('locks all sections when workflow state prohibits edit (UnitSubmitted / InApproval)', () => {
    const ctx: ProposalSectionContext = {
      workflowCode: 'LAND_SCHEDULE_CBA',
      currentState: 'UnitSubmitted',
      allowsEdit: false,
      plotsCount: 5,
      ratesConfigured: true,
      costSheetCalculated: true,
      mandatoryDocsCount: 2,
    };

    const sections: SectionEvaluationResult[] = SectionRegistry.evaluateAll(ctx);
    for (const section of sections) {
      expect(section.isEditable).toBe(false);
      expect(section.isComplete).toBe(true);
    }
  });

  it('flags incomplete sections with descriptive domain validation errors', () => {
    const ctx: ProposalSectionContext = {
      workflowCode: 'LAND_SCHEDULE_CBA',
      currentState: 'Drafting',
      allowsEdit: true,
      plotsCount: 0, // No plots
      ratesConfigured: false, // Rates missing
      costSheetCalculated: false,
      mandatoryDocsCount: 0,
    };

    const plotSection = SectionRegistry.evaluatePlotSchedule(ctx);
    expect(plotSection.isComplete).toBe(false);
    expect(plotSection.errors).toContain('Plot schedule must contain at least one plot');

    const ratesSection = SectionRegistry.evaluateRates(ctx);
    expect(ratesSection.isComplete).toBe(false);
    expect(ratesSection.errors).toContain('Mandatory compensation rates per land type are missing');

    const costSection = SectionRegistry.evaluateCalculationSheet(ctx);
    expect(costSection.isComplete).toBe(false);
    expect(costSection.errors).toContain('Cost sheet calculation has not been finalized');
  });

  describe('Phase 3 Section Registry Canonical Evaluators API', () => {
    it('evaluates PLOT_SCHEDULE completeness and human-readable summary', () => {
      expect(SectionRegistry.isComplete(null, 'PLOT_SCHEDULE')).toBe(false);
      expect(SectionRegistry.summary(null, 'PLOT_SCHEDULE')).toBe('No plots recorded');

      const proposal = {
        plot_schedule: [
          { plot_number: '101', area_to_be_acquired: 2.5 },
          { plot_number: '102', area_to_be_acquired: 1.5 },
        ],
      };
      expect(SectionRegistry.isComplete(proposal, 'PLOT_SCHEDULE')).toBe(true);
      expect(SectionRegistry.summary(proposal, 'PLOT_SCHEDULE')).toBe('✓ (2 plots, 4.00 acres)');
    });

    it('evaluates CALCULATION_SHEET via submitted timestamp or flag', () => {
      const incomplete = { cost_sheet_submitted: false };
      expect(SectionRegistry.isComplete(incomplete, 'CALCULATION_SHEET')).toBe(false);
      expect(SectionRegistry.summary(incomplete, 'CALCULATION_SHEET')).toBe('Cost sheet not submitted');

      const finalized = {
        cost_sheet_submitted_at: '2026-10-14T10:00:00.000Z',
      };
      expect(SectionRegistry.isComplete(finalized, 'CALCULATION_SHEET')).toBe(true);
      expect(SectionRegistry.summary(finalized, 'CALCULATION_SHEET')).toContain('Finalized at');
    });

    it('evaluates RATES across tenancy, government, and forest acreage rates', () => {
      const incomplete = {
        rate_tenancy_with_emp: 1500000,
        rate_govt_land: 0, // Missing govt rate
        rate_forest_land: 500000,
      };
      expect(SectionRegistry.isComplete(incomplete, 'RATES')).toBe(false);
      expect(SectionRegistry.summary(incomplete, 'RATES')).toBe('Missing mandatory per-acre rates');

      const complete = {
        rate_tenancy_with_emp: 1500000,
        rate_govt_land: 800000,
        rate_forest_land: 500000,
      };
      expect(SectionRegistry.isComplete(complete, 'RATES')).toBe(true);
      expect(SectionRegistry.summary(complete, 'RATES')).toBe('Per-acre rates configured');
    });

    it('evaluates ADJACENT_MINES via tagged codes or explicit Not Applicable marker', () => {
      const missing = { cross_colliery_cds: [] };
      expect(SectionRegistry.isComplete(missing, 'ADJACENT_MINES')).toBe(false);
      expect(SectionRegistry.summary(missing, 'ADJACENT_MINES')).toBe('Adjacent mines not tagged');

      const tagged = { cross_colliery_cds: ['MINE01', 'MINE02'] };
      expect(SectionRegistry.isComplete(tagged, 'ADJACENT_MINES')).toBe(true);
      expect(SectionRegistry.summary(tagged, 'ADJACENT_MINES')).toBe('✓ (2 adjacent colliery(ies))');

      const na = { cross_colliery_cds: [], adjacent_not_applicable: true };
      expect(SectionRegistry.isComplete(na, 'ADJACENT_MINES')).toBe(true);
      expect(SectionRegistry.summary(na, 'ADJACENT_MINES')).toBe('Marked Not Applicable');
    });

    it('evaluates dynamic CL_CHECKLIST:<code> section keys', () => {
      const entity = {
        checklists: {
          CL_1: true,
          CL_CBA_SEC_4: false,
        },
      };

      expect(SectionRegistry.isComplete(entity, 'CL_CHECKLIST:CL_1')).toBe(true);
      expect(SectionRegistry.summary(entity, 'CL_CHECKLIST:CL_1')).toBe('Checklist CL_1 satisfied');

      expect(SectionRegistry.isComplete(entity, 'CL_CHECKLIST:CL_CBA_SEC_4')).toBe(false);
      expect(SectionRegistry.summary(entity, 'CL_CHECKLIST:CL_CBA_SEC_4')).toBe('Checklist CL_CBA_SEC_4 incomplete');
    });

    it('evaluates ROOR_SHARE_REGISTER population and locking status', () => {
      const unlocked = {
        share_register: [{ id: 'sr-1' }],
        share_reg_locked: false,
      };
      expect(SectionRegistry.isComplete(unlocked, 'ROOR_SHARE_REGISTER')).toBe(false);
      expect(SectionRegistry.summary(unlocked, 'ROOR_SHARE_REGISTER')).toBe('Share register incomplete/unlocked (1 records)');

      const locked = {
        share_register: [{ id: 'sr-1' }, { id: 'sr-2' }],
        share_reg_locked: true,
        share_reg_locked_at: Date.now(),
      };
      expect(SectionRegistry.isComplete(locked, 'ROOR_SHARE_REGISTER')).toBe(true);
      expect(SectionRegistry.summary(locked, 'ROOR_SHARE_REGISTER')).toBe('Share register locked (2 records)');
      expect(SectionRegistry.lastModifiedAt(locked, 'ROOR_SHARE_REGISTER')).not.toBeNull();
    });

    it('evaluateAll returns Record<string, { isComplete, summary }> when section keys are provided', () => {
      const proposal = {
        plot_schedule: [{ plot_number: '1', area_to_be_acquired: 10.0 }],
        cost_sheet_submitted: true,
        rate_tenancy_with_emp: 1000000,
        rate_govt_land: 500000,
        rate_forest_land: 300000,
        cross_colliery_cds: [],
        adjacent_not_applicable: false,
      };

      const results = SectionRegistry.evaluateAll(proposal, [
        'PLOT_SCHEDULE',
        'CALCULATION_SHEET',
        'RATES',
        'ADJACENT_MINES',
      ]);

      expect(results.PLOT_SCHEDULE.isComplete).toBe(true);
      expect(results.PLOT_SCHEDULE.summary).toContain('10.00 acres');

      expect(results.CALCULATION_SHEET.isComplete).toBe(true);
      expect(results.RATES.isComplete).toBe(true);

      expect(results.ADJACENT_MINES.isComplete).toBe(false);
      expect(results.ADJACENT_MINES.summary).toBe('Adjacent mines not tagged');
    });
    it('handles BigInt, number, string, and Date in SectionRegistry.lastModifiedAt without throwing', () => {
      // BigInt seconds (from database *_ts columns)
      const entityBigInt = { updt_ts: BigInt(1729560000) };
      const resBigInt = SectionRegistry.lastModifiedAt(entityBigInt, 'PLOT_SCHEDULE');
      expect(typeof resBigInt).toBe('number');
      expect(resBigInt).toBe(1729560000000);

      // Number ms
      const nowMs = 1729560000000;
      const entityNum = { updt_ts: nowMs };
      const resNum = SectionRegistry.lastModifiedAt(entityNum, 'PLOT_SCHEDULE');
      expect(resNum).toBe(nowMs);

      // Date object
      const dateObj = new Date('2026-10-22T04:00:00.000Z');
      const entityDate = { cost_sheet_submitted_at: dateObj };
      const resDate = SectionRegistry.lastModifiedAt(entityDate, 'CALCULATION_SHEET');
      expect(resDate).toBe(dateObj.getTime());

      // String ISO
      const isoStr = '2026-10-22T04:00:00.000Z';
      const entityStr = { rates_updt_ts: isoStr };
      const resStr = SectionRegistry.lastModifiedAt(entityStr, 'RATES');
      expect(resStr).toBe(new Date(isoStr).getTime());

      // Dynamic Checklist with BigInt
      const entityChecklist = {
        checklist_submissions: [
          { checklist_code: 'CL-1', status: 'SUBMITTED', updt_ts: BigInt(1729560000) },
        ],
      };
      const resCl = SectionRegistry.lastModifiedAt(entityChecklist, 'CL_CHECKLIST:CL-1');
      expect(resCl).toBe(1729560000000);

      // Null entity / empty timestamp returns null without throwing
      expect(SectionRegistry.lastModifiedAt(null, 'PLOT_SCHEDULE')).toBeNull();
      expect(SectionRegistry.lastModifiedAt({}, 'PLOT_SCHEDULE')).toBeNull();
    });

    it('evaluateProposalGate lists incomplete mandatory sections and blocks forward gate (User Incident Reproduction)', () => {
      // User scenario: Plots are added, but Cost Calculation Sheet, Land Rates, and CL-4 are incomplete
      const proposal = {
        proposal_id: 'prop-incident-1',
        acq_mode_id: 4, // Mode 4 -> CL-4
        plots: [{ plot_id: 'plot-1', area_to_be_acquired: 12.5 }],
        plotsCount: 1,
        // Calculation sheet missing
        cost_sheet_submitted: false,
        cost_sheet_submitted_at: null,
        // Land rates missing
        rate_tenancy_with_emp: 0,
        rate_govt_land: 0,
        rate_forest_land: 0,
        // Adjacent mines tagged
        adjacent_not_applicable: true,
        // Checklist CL-4 incomplete
        checklist_submissions: [],
      };

      const gateResult = SectionRegistry.evaluateProposalGate(proposal, proposal.acq_mode_id);

      expect(gateResult.canForward).toBe(false);
      expect(gateResult.incompleteSectionNames).toEqual([
        'Cost Calculation Sheet',
        'Land Rates',
        'Checklist CL-4',
      ]);

      // Now complete the mandatory sections
      const finalizedProposal = {
        ...proposal,
        cost_sheet_submitted: true,
        cost_sheet_submitted_at: new Date(),
        rate_tenancy_with_emp: 1000000,
        rate_govt_land: 500000,
        rate_forest_land: 300000,
        checklist_submissions: [
          { checklist_code: 'CL-4', status: 'SUBMITTED' },
        ],
      };

      const clearedGateResult = SectionRegistry.evaluateProposalGate(finalizedProposal, finalizedProposal.acq_mode_id);
      expect(clearedGateResult.canForward).toBe(true);
      expect(clearedGateResult.incompleteSectionNames).toHaveLength(0);
    });
  });
});
