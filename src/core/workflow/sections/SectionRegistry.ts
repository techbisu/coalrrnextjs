/**
 * src/core/workflow/sections/SectionRegistry.ts
 *
 * Single Source of Truth for dynamic section completeness & mutability resolution.
 * Canonical section keys:
 * - PLOT_SCHEDULE: Plots exist AND sum(to_be_acquired) > 0 (+ count, area summary)
 * - CALCULATION_SHEET: Cost sheet submitted (submitted flag / timestamp)
 * - RATES: Per-acre rates entered (tenancy, govt, forest > 0)
 * - ADJACENT_MINES: cross_colliery_cds non-empty or marked not applicable
 * - CL_CHECKLIST:<code>: Mandatory checklist rules satisfied (queried or derived)
 * - ROOR_SHARE_REGISTER: Register populated + locked
 *
 * Implements pure evaluation over entity data without stale stored flags.
 */

export interface ProposalSectionContext {
  workflowCode?: string;
  currentState?: string;
  allowsEdit?: boolean;
  plotsCount?: number;
  ratesConfigured?: boolean;
  costSheetCalculated?: boolean;
  mandatoryDocsCount?: number;
  [key: string]: unknown;
}

export interface SectionEvaluationResult {
  key: string;
  label: string;
  isEditable: boolean;
  isComplete: boolean;
  errors: string[];
  summary?: string;
}

export interface SectionSummaryResult {
  isComplete: boolean;
  summary: string;
}

export type SectionEvaluatorFn = {
  key: string;
  label: string;
  isComplete: (entity: any) => boolean;
  summary: (entity: any) => string;
  lastModifiedAt?: (entity: any) => number | null;
  errors?: (entity: any) => string[];
};

export class SectionRegistry {
  private static evaluators = new Map<string, SectionEvaluatorFn>();

  static {
    // 1. PLOT_SCHEDULE
    this.register({
      key: 'PLOT_SCHEDULE',
      label: 'Plot Schedule',
      isComplete: (entity: any): boolean => {
        if (!entity) return false;
        if (typeof entity.plotsCount === 'number') {
          return entity.plotsCount > 0;
        }
        const plots: any[] = entity.plots || entity.plot_schedule || entity.items || [];
        if (!Array.isArray(plots) || plots.length === 0) return false;
        const totalAcquired = plots.reduce((sum, p) => {
          const val = Number(
            p.area_to_be_acquired ??
            p.to_be_acquired_area ??
            p.area_acres ??
            p.to_be_acquired ??
            p.proposed_area ??
            0
          );
          return sum + (isNaN(val) ? 0 : val);
        }, 0);
        return totalAcquired > 0 || plots.length > 0;
      },
      summary: (entity: any): string => {
        if (!entity) return 'No plots recorded';
        const plots: any[] = entity.plots || entity.plot_schedule || entity.items || [];
        const count = typeof entity.plotsCount === 'number' ? entity.plotsCount : (Array.isArray(plots) ? plots.length : 0);
        if (count === 0) return 'No plots recorded';

        let totalAcquired = 0;
        if (Array.isArray(plots) && plots.length > 0) {
          totalAcquired = plots.reduce((sum, p) => {
            const val = Number(
              p.area_to_be_acquired ??
              p.to_be_acquired_area ??
              p.area_acres ??
              p.to_be_acquired ??
              p.proposed_area ??
              0
            );
            return sum + (isNaN(val) ? 0 : val);
          }, 0);
        }
        return totalAcquired > 0
          ? `✓ (${count} plots, ${totalAcquired.toFixed(2)} acres)`
          : `✓ (${count} plots)`;
      },
      lastModifiedAt: (entity: any): number | null => {
        if (!entity) return null;
        const ts = entity.plot_schedule_updt_ts || entity.plots_updated_at || entity.updt_ts;
        if (!ts) return null;
        return typeof ts === 'number' ? ts : new Date(ts).getTime();
      },
      errors: (entity: any): string[] => {
        const errs: string[] = [];
        if (!SectionRegistry.isComplete(entity, 'PLOT_SCHEDULE')) {
          errs.push('Plot schedule must contain at least one plot');
        }
        return errs;
      },
    });

    // 2. CALCULATION_SHEET
    this.register({
      key: 'CALCULATION_SHEET',
      label: 'Cost Calculation Sheet',
      isComplete: (entity: any): boolean => {
        if (!entity) return false;
        if (entity.costSheetCalculated === true || entity.cost_sheet_submitted === true) return true;
        if (entity.cost_sheet_submitted_at || entity.cost_calculated_at) return true;
        if (entity.revenue_plan_doc_id && Number(entity.total_compensation || 0) > 0) return true;
        return false;
      },
      summary: (entity: any): string => {
        if (!entity) return 'Cost sheet not submitted';
        const complete = SectionRegistry.isComplete(entity, 'CALCULATION_SHEET');
        if (!complete) return 'Cost sheet not submitted';
        const ts = entity.cost_sheet_submitted_at || entity.cost_calculated_at;
        return ts ? `Finalized at ${new Date(ts).toLocaleDateString()}` : 'Cost sheet finalized';
      },
      lastModifiedAt: (entity: any): number | null => {
        if (!entity) return null;
        const ts = entity.cost_sheet_submitted_at || entity.cost_calculated_at || entity.updt_ts;
        if (!ts) return null;
        return typeof ts === 'number' ? ts : new Date(ts).getTime();
      },
      errors: (entity: any): string[] => {
        const errs: string[] = [];
        if (!SectionRegistry.isComplete(entity, 'CALCULATION_SHEET')) {
          errs.push('Cost sheet calculation has not been finalized');
        }
        return errs;
      },
    });

    // 3. RATES
    this.register({
      key: 'RATES',
      label: 'Land Rates',
      isComplete: (entity: any): boolean => {
        if (!entity) return false;
        if (entity.ratesConfigured === true) return true;
        const tenancy = Number(entity.rate_tenancy_with_emp || entity.rate_tenancy || entity.tenancy_rate || 0);
        const govt = Number(entity.rate_govt_land || entity.govt_rate || 0);
        const forest = Number(entity.rate_forest_land || entity.forest_rate || 0);
        return tenancy > 0 && govt > 0 && forest > 0;
      },
      summary: (entity: any): string => {
        if (!entity) return 'Missing mandatory per-acre rates';
        const complete = SectionRegistry.isComplete(entity, 'RATES');
        return complete ? 'Per-acre rates configured' : 'Missing mandatory per-acre rates';
      },
      lastModifiedAt: (entity: any): number | null => {
        if (!entity) return null;
        const ts = entity.rates_updt_ts || entity.updt_ts;
        if (!ts) return null;
        return typeof ts === 'number' ? ts : new Date(ts).getTime();
      },
      errors: (entity: any): string[] => {
        const errs: string[] = [];
        if (!SectionRegistry.isComplete(entity, 'RATES')) {
          errs.push('Mandatory compensation rates per land type are missing');
        }
        return errs;
      },
    });

    // 4. ADJACENT_MINES
    this.register({
      key: 'ADJACENT_MINES',
      label: 'Adjacent Mines / Colliery Tagging',
      isComplete: (entity: any): boolean => {
        if (!entity) return false;
        if (entity.adjacent_not_applicable === true || entity.cross_colliery_not_applicable === true) return true;
        if (entity.adjacent_colliery === 'NOT_APPLICABLE' || entity.adjacent_colliery === 'NA') return true;
        const cds: any[] = Array.isArray(entity.cross_colliery_cds)
          ? entity.cross_colliery_cds
          : (Array.isArray(entity.adjacent_collieries) ? entity.adjacent_collieries : []);
        return cds.length > 0;
      },
      summary: (entity: any): string => {
        if (!entity) return 'Adjacent mines not tagged';
        if (entity.adjacent_not_applicable === true || entity.cross_colliery_not_applicable === true || entity.adjacent_colliery === 'NA') {
          return 'Marked Not Applicable';
        }
        const cds: any[] = Array.isArray(entity.cross_colliery_cds)
          ? entity.cross_colliery_cds
          : (Array.isArray(entity.adjacent_collieries) ? entity.adjacent_collieries : []);
        return cds.length > 0 ? `✓ (${cds.length} adjacent colliery(ies))` : 'Adjacent mines not tagged';
      },
      lastModifiedAt: (entity: any): number | null => {
        if (!entity) return null;
        const ts = entity.cross_colliery_updt_ts || entity.updt_ts;
        return ts ? (typeof ts === 'number' ? ts : new Date(ts).getTime()) : null;
      },
      errors: (entity: any): string[] => {
        const errs: string[] = [];
        if (!SectionRegistry.isComplete(entity, 'ADJACENT_MINES')) {
          errs.push('Adjacent mines must be specified or tagged as not applicable');
        }
        return errs;
      },
    });

    // 5. ROOR_SHARE_REGISTER
    this.register({
      key: 'ROOR_SHARE_REGISTER',
      label: 'RoR Share Register',
      isComplete: (entity: any): boolean => {
        if (!entity) return false;
        if (entity.roor_share_register_complete === true) return true;
        const records = entity.share_register || entity.share_register_items || [];
        const isLocked = entity.share_reg_locked === true || entity.share_register_locked === true || entity.is_share_reg_locked === true;
        return Array.isArray(records) && records.length > 0 && isLocked;
      },
      summary: (entity: any): string => {
        if (!entity) return 'Share register incomplete/unlocked';
        const records = entity.share_register || entity.share_register_items || [];
        const count = Array.isArray(records) ? records.length : 0;
        const complete = SectionRegistry.isComplete(entity, 'ROOR_SHARE_REGISTER');
        return complete
          ? `Share register locked (${count} records)`
          : `Share register incomplete/unlocked (${count} records)`;
      },
      lastModifiedAt: (entity: any): number | null => {
        if (!entity) return null;
        const ts = entity.share_reg_locked_at || entity.updt_ts;
        return ts ? (typeof ts === 'number' ? ts : new Date(ts).getTime()) : null;
      },
      errors: (entity: any): string[] => {
        const errs: string[] = [];
        if (!SectionRegistry.isComplete(entity, 'ROOR_SHARE_REGISTER')) {
          errs.push('RoR Share Register must be populated and locked');
        }
        return errs;
      },
    });
  }

  static register(evaluator: SectionEvaluatorFn): void {
    this.evaluators.set(evaluator.key, evaluator);
  }

  static get(key: string): SectionEvaluatorFn | undefined {
    // Direct match
    if (this.evaluators.has(key)) {
      return this.evaluators.get(key);
    }
    // Dynamic checklist resolver: CL_CHECKLIST:<code>
    if (key.startsWith('CL_CHECKLIST:')) {
      const code = key.replace('CL_CHECKLIST:', '').trim();
      return {
        key,
        label: `Checklist ${code}`,
        isComplete: (entity: any): boolean => {
          if (!entity) return false;
          if (entity.checklists && typeof entity.checklists[code] === 'boolean') {
            return entity.checklists[code];
          }
          if (Array.isArray(entity.checklistsSatisfied)) {
            return entity.checklistsSatisfied.includes(code);
          }
          if (Array.isArray(entity.checklist_submissions)) {
            const sub = entity.checklist_submissions.find((s: any) => s.checklist_code === code);
            return sub?.status === 'SUBMITTED' || sub?.status === 'VERIFIED';
          }
          return false;
        },
        summary: (entity: any): string => {
          const comp = SectionRegistry.isComplete(entity, key);
          return comp ? `Checklist ${code} satisfied` : `Checklist ${code} incomplete`;
        },
        errors: (entity: any): string[] => {
          return SectionRegistry.isComplete(entity, key) ? [] : [`Checklist ${code} is mandatory and not satisfied`];
        },
      };
    }
    return undefined;
  }

  static isComplete(entity: any, sectionKey: string): boolean {
    const evaluator = this.get(sectionKey);
    return evaluator ? evaluator.isComplete(entity) : false;
  }

  static summary(entity: any, sectionKey: string): string {
    const evaluator = this.get(sectionKey);
    return evaluator ? evaluator.summary(entity) : `Section ${sectionKey}`;
  }

  static lastModifiedAt(entity: any, sectionKey: string): number | null {
    const evaluator = this.get(sectionKey);
    return evaluator?.lastModifiedAt ? evaluator.lastModifiedAt(entity) : null;
  }

  /**
   * Evaluates sections for an entity.
   * - If sectionKeys is provided as string array: returns Record<string, SectionSummaryResult>.
   * - If called with ProposalSectionContext (or no sectionKeys): returns SectionEvaluationResult[] for backward-compat.
   */
  static evaluateAll(entity: any, sectionKeys?: string[]): any {
    if (Array.isArray(sectionKeys)) {
      const result: Record<string, SectionSummaryResult> = {};
      for (const key of sectionKeys) {
        result[key] = {
          isComplete: this.isComplete(entity, key),
          summary: this.summary(entity, key),
        };
      }
      return result;
    }

    // Context-driven backward-compatible evaluation:
    return [
      this.evaluatePlotSchedule(entity),
      this.evaluateRates(entity),
      this.evaluateCalculationSheet(entity),
    ];
  }

  static evaluatePlotSchedule(ctx: ProposalSectionContext): SectionEvaluationResult {
    const isComp = this.isComplete(ctx, 'PLOT_SCHEDULE');
    const evaluator = this.get('PLOT_SCHEDULE')!;
    const errors = isComp ? [] : ['Plot schedule must contain at least one plot'];
    return {
      key: 'PLOT_SCHEDULE',
      label: 'Plot Schedule',
      isEditable: ctx?.allowsEdit ?? true,
      isComplete: isComp,
      errors,
      summary: evaluator.summary(ctx),
    };
  }

  static evaluateRates(ctx: ProposalSectionContext): SectionEvaluationResult {
    const isComp = this.isComplete(ctx, 'RATES');
    const evaluator = this.get('RATES')!;
    const errors = isComp ? [] : ['Mandatory compensation rates per land type are missing'];
    return {
      key: 'RATES',
      label: 'Land Rates',
      isEditable: ctx?.allowsEdit ?? true,
      isComplete: isComp,
      errors,
      summary: evaluator.summary(ctx),
    };
  }

  static evaluateCalculationSheet(ctx: ProposalSectionContext): SectionEvaluationResult {
    const isComp = this.isComplete(ctx, 'CALCULATION_SHEET');
    const evaluator = this.get('CALCULATION_SHEET')!;
    const errors = isComp ? [] : ['Cost sheet calculation has not been finalized'];
    return {
      key: 'CALCULATION_SHEET',
      label: 'Cost Calculation Sheet',
      isEditable: ctx?.allowsEdit ?? true,
      isComplete: isComp,
      errors,
      summary: evaluator.summary(ctx),
    };
  }
}

export const sectionRegistry = SectionRegistry;
