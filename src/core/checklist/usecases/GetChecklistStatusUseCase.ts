import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IChecklistRepository } from '../interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '../registry/ChecklistContextRegistry'
import { GeneratedDocumentChecklistAdapter } from '../services/GeneratedDocumentChecklistAdapter'
import { workflowTargetResolverRegistry } from '@/core/workflow/resolvers/WorkflowTargetResolverRegistry'
import { evaluateConditionNode } from '@/core/rules'
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config'
import {
  getStatutoryStagesForModule,
  type StatutoryStageConfig,
} from '@/core/config/step-groups.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { db } from '@/lib/db'
import type { TxClient } from '@/core/database/ITransactionManager'

export { getStatutoryStagesForModule, type StatutoryStageConfig }

export interface GetChecklistStatusRequest {
  moduleCode: string
  checkableType: string
  checkableId: string
  currentState?: string
  targetState?: string
  targetAction?: string
  userPermissions?: string[]
  tx?: TxClient
}

export interface ChecklistStageDTO {
  code: string;
  label: string;
  order: number;
  status: 'COMPLETED' | 'CURRENT';
  isReadOnly: boolean;
  items: any[];
}

const CBA_POSSESSION_MACHINE_VERIFIED_MAP: Record<string, string> = {
  POSSESSION_CBA_CHK_02: 's11_notified',
  POSSESSION_CBA_CHK_05: 'no_active_encroachments',
  POSSESSION_CBA_CHK_06: 'is_form_iii_cleared',
};

const CBA_STAGE_MAP: Record<string, string> = {
  // INIT (Order 1)
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.DRAFTING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.UNIT_SUBMITTED]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.CROSS_COLLIERY_VERIFICATION]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.RECONCILED]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.AREA_VETTING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.HQ_VETTING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.DIRECTOR_CONSENT_PENDING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.CMD_SANCTION_PENDING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.ADMINISTRATIVE_APPROVAL]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.BOARD_ESCALATION]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.REJECTED]: 'INIT',

  // SECTION_4 (Order 2)
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S4_PENDING]: 'SECTION_4',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S4_PUBLISHED]: 'SECTION_7',

  // SECTION_7 (Order 3)
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.SEC7_PREPARATION]: 'SECTION_7',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S7_PENDING]: 'SECTION_7',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S7_PUBLISHED]: 'SECTION_9',

  // SECTION_9 (Order 4)
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.CENSUS_IN_PROGRESS]: 'SECTION_9',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PENDING]: 'SECTION_9',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED]: 'SECTION_11',

  // SECTION_11 (Order 5)
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PENDING]: 'SECTION_11',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PUBLISHED]: 'SECTION_11',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.MUTATION_PENDING]: 'SECTION_11',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.PUBLISHED]: 'SECTION_11',
};

const RFCTLARR_STAGE_MAP: Record<string, string> = {
  // INIT (Order 1)
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.DRAFTING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.UNIT_SUBMITTED]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.CROSS_COLLIERY_VERIFICATION]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.RECONCILED]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.AREA_VETTING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.HQ_VETTING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.DIRECTOR_CONSENT_PENDING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.CMD_SANCTION_PENDING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.ADMINISTRATIVE_APPROVAL]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.BOARD_ESCALATION]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.REJECTED]: 'INIT',

  // STATE_LA (Order 2)
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.STATE_LA_APPLICATION_PENDING]: 'STATE_LA',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.COST_DEPOSIT_PENDING]: 'STATE_LA',

  // SEC_19 (Order 3)
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PENDING]: 'SEC_19',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED]: 'SEC_19',

  // MUTATION (Order 4)
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.MUTATION_PENDING]: 'MUTATION',
  [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED]: 'MUTATION',
};

const DP_STAGE_MAP: Record<string, string> = {
  // INIT (Order 1)
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.DRAFTING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.UNIT_SUBMITTED]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.CROSS_COLLIERY_VERIFICATION]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.RECONCILED]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.AREA_VETTING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.HQ_VETTING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.DIRECTOR_CONSENT_PENDING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.CMD_SANCTION_PENDING]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.ADMINISTRATIVE_APPROVAL]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.BOARD_ESCALATION]: 'INIT',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.REJECTED]: 'INIT',

  // NEGOTIATION (Order 2)
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.DOCKET_ISSUED]: 'NEGOTIATION',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.NEGOTIATION_IN_PROGRESS]: 'NEGOTIATION',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.RATE_FINALIZED]: 'NEGOTIATION',

  // DEED_EXECUTION (Order 3)
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTION_PENDING]: 'DEED_EXECUTION',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED]: 'DEED_EXECUTION',

  // MUTATION (Order 4)
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING]: 'MUTATION',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING]: 'MUTATION',
  [WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED]: 'MUTATION',
};

const EMPLOYMENT_STAGE_MAP: Record<string, string> = {
  // Canonical uppercase states (DEC-56 / chk_app_state)
  FORM_V_SUBMITTED: 'UNIT_VERIFICATION',
  ACCEPTED: 'UNIT_VERIFICATION',
  UNIT_VERIFICATION: 'UNIT_VERIFICATION',
  PROPOSAL_DRAFTED: 'UNIT_VERIFICATION',
  AREA_VERIFICATION: 'AREA_SCRUTINY',
  HQ_SCREENING: 'HQ_SANCTION',
  WEBSITE_PUBLICATION: 'HQ_SANCTION',
  APPOINTED: 'HQ_SANCTION',
  REJECTED: 'HQ_SANCTION',

  // Legacy mappings for backwards-compatibility
  Draft: 'UNIT_VERIFICATION',
  NomineePooled: 'UNIT_VERIFICATION',
  OneJobPerPanCleared: 'UNIT_VERIFICATION',
  ScrutinyPassed: 'AREA_SCRUTINY',
  MedicalScheduled: 'AREA_SCRUTINY',
  MedicalPassed: 'AREA_SCRUTINY',
  AppointmentLetterDrafted: 'HQ_SANCTION',
  DirectorPersonnelSanctioned: 'HQ_SANCTION',
  Appointed: 'HQ_SANCTION',
  JobSerialLocked: 'HQ_SANCTION',
  Rejected: 'HQ_SANCTION',
  ExhaustedMonetary: 'HQ_SANCTION',
};

const PAYROLL_STAGE_MAP: Record<string, string> = {
  Drafting: 'UNIT_STAGE',
  UnitSubmitted: 'UNIT_STAGE',
  AreaVetting: 'AREA_STAGE',
  HqVetting: 'AREA_STAGE',
  HQ_VETTING: 'AREA_STAGE',
  DirectorConsent: 'HQ_DISBURSEMENT',
  DIRECTOR_CONSENT: 'HQ_DISBURSEMENT',
  CmdSanction: 'HQ_DISBURSEMENT',
  CMD_SANCTION: 'HQ_DISBURSEMENT',
  AwardPublished: 'HQ_DISBURSEMENT',
  AWARD_PUBLISHED: 'HQ_DISBURSEMENT',
  Rejected: 'HQ_DISBURSEMENT',
  REJECTED: 'HQ_DISBURSEMENT',
};

function lookupStageFromMap(map: Record<string, string>, stateCode: string): string | undefined {
  if (!stateCode) return undefined;
  if (map[stateCode]) return map[stateCode];
  const cleaned = stateCode.toUpperCase().replace(/[-_]/g, '');
  for (const [key, stage] of Object.entries(map)) {
    if (key.toUpperCase().replace(/[-_]/g, '') === cleaned) {
      return stage;
    }
  }
  return undefined;
}

export function resolveCurrentStatutoryStageOrder(
  stages: StatutoryStageConfig[],
  currentStateCode: string,
  acqModeId?: number,
  completedMilestones?: string[]
): { currentStage: StatutoryStageConfig; currentOrder: number } {
  let baseStage = stages[0];
  let baseOrder = 1;

  if (currentStateCode) {
    // Check if currentStateCode itself directly matches a statutory stage code
    const direct = stages.find(s => s.code.toUpperCase() === currentStateCode.toUpperCase());
    if (direct) {
      baseStage = direct;
      baseOrder = direct.order;
    } else if (stages.some(s => s.code === 'UNIT_VERIFICATION')) {
      const stageCode = lookupStageFromMap(EMPLOYMENT_STAGE_MAP, currentStateCode);
      if (stageCode) {
        const s = stages.find(st => st.code === stageCode);
        if (s) { baseStage = s; baseOrder = s.order; }
      }
    } else if (stages.some(s => s.code === 'UNIT_STAGE')) {
      const stageCode = lookupStageFromMap(PAYROLL_STAGE_MAP, currentStateCode);
      if (stageCode) {
        const s = stages.find(st => st.code === stageCode);
        if (s) { baseStage = s; baseOrder = s.order; }
      }
    } else if (acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
      const stageCode = lookupStageFromMap(DP_STAGE_MAP, currentStateCode);
      if (stageCode) {
        const s = stages.find(st => st.code === stageCode);
        if (s) { baseStage = s; baseOrder = s.order; }
      } else {
        const norm = currentStateCode.toUpperCase();
        if (norm.includes('MUTATION') || norm.includes('COMPENSATION')) {
          const s = stages.find(st => st.code === 'MUTATION') || stages[stages.length - 1];
          baseStage = s; baseOrder = s.order;
        } else if (norm.includes('DEED') || norm.includes('EXECUTION')) {
          const s = stages.find(st => st.code === 'DEED_EXECUTION') || stages[2] || stages[0];
          baseStage = s; baseOrder = s.order;
        } else if (norm.includes('NEGOTIATION') || norm.includes('RATE') || norm.includes('DOCKET')) {
          const s = stages.find(st => st.code === 'NEGOTIATION') || stages[1] || stages[0];
          baseStage = s; baseOrder = s.order;
        }
      }
    } else if (acqModeId === ACQ_MODE_ID.RFCTLARR || acqModeId === 3 || acqModeId === 6) {
      const stageCode = lookupStageFromMap(RFCTLARR_STAGE_MAP, currentStateCode);
      if (stageCode) {
        const s = stages.find(st => st.code === stageCode);
        if (s) { baseStage = s; baseOrder = s.order; }
      } else {
        const norm = currentStateCode.toUpperCase();
        if (norm.includes('MUTATION')) {
          const s = stages.find(st => st.code === 'MUTATION') || stages[stages.length - 1];
          baseStage = s; baseOrder = s.order;
        } else if (norm.includes('SEC_19') || norm.includes('SEC19') || norm.includes('SECTION_19')) {
          const s = stages.find(st => st.code === 'SEC_19') || stages[2] || stages[0];
          baseStage = s; baseOrder = s.order;
        } else if (norm.includes('STATE_LA') || norm.includes('COST_DEPOSIT')) {
          const s = stages.find(st => st.code === 'STATE_LA') || stages[1] || stages[0];
          baseStage = s; baseOrder = s.order;
        }
      }
    } else {
      // CBA Act Mode
      const cbaStageCode = lookupStageFromMap(CBA_STAGE_MAP, currentStateCode);
      if (cbaStageCode) {
        const s = stages.find(st => st.code === cbaStageCode);
        if (s) { baseStage = s; baseOrder = s.order; }
      } else {
        // Token-based fallback for CBA (never loose digit substring like .includes('11') or .includes('4'))
        const norm = currentStateCode.toUpperCase();
        if (norm.includes('SECTION_11') || norm.includes('SEC_11') || norm.includes('SECTION11') || norm.includes('SEC11')) {
          const s = stages.find(st => st.code === 'SECTION_11') || stages[4] || stages[0];
          baseStage = s; baseOrder = s.order;
        } else if (norm.includes('SECTION_9') || norm.includes('SEC_9') || norm.includes('SECTION9') || norm.includes('SEC9')) {
          const s = stages.find(st => st.code === 'SECTION_9') || stages[3] || stages[0];
          baseStage = s; baseOrder = s.order;
        } else if (norm.includes('SECTION_7') || norm.includes('SEC_7') || norm.includes('SECTION7') || norm.includes('SEC7')) {
          const s = stages.find(st => st.code === 'SECTION_7') || stages[2] || stages[0];
          baseStage = s; baseOrder = s.order;
        } else if (norm.includes('SECTION_4') || norm.includes('SEC_4') || norm.includes('SECTION4') || norm.includes('SEC4')) {
          const s = stages.find(st => st.code === 'SECTION_4') || stages[1] || stages[0];
          baseStage = s; baseOrder = s.order;
        }
      }
    }
  }

  // Evaluate statutory milestone staircase progression
  if (completedMilestones && completedMilestones.length > 0) {
    const isCBA = !acqModeId || acqModeId === 1 || acqModeId === ACQ_MODE_ID.CBA;
    if (isCBA) {
      const mNorm = completedMilestones.map(m => m.toUpperCase());
      const hasS11 = mNorm.some(m => m.includes('SEC_11') || m.includes('SECTION_11') || m.includes('S11'));
      const hasS9 = mNorm.some(m => m.includes('SEC_9') || m.includes('SECTION_9') || m.includes('S9'));
      const hasS7 = mNorm.some(m => m.includes('SEC_7') || m.includes('SECTION_7') || m.includes('S7'));
      const hasS4 = mNorm.some(m => m.includes('SEC_4') || m.includes('SECTION_4') || m.includes('S4'));

      let milestoneOrder = 1;
      if (hasS11) {
        milestoneOrder = 5; // SECTION_11
      } else if (hasS9) {
        milestoneOrder = 4; // Section 9 completed unlocks Section 11!
      } else if (hasS7) {
        milestoneOrder = 3; // Section 7 completed unlocks Section 9!
      } else if (hasS4) {
        milestoneOrder = 2; // Section 4 completed unlocks Section 7!
      }

      if (milestoneOrder > baseOrder) {
        const target = stages.find(s => s.order === milestoneOrder);
        if (target) {
          return { currentStage: target, currentOrder: milestoneOrder };
        }
      }
    }
  }

  return { currentStage: baseStage, currentOrder: baseOrder };
}

export function mapRuleToStatutoryStage(
  rule: any,
  stages: StatutoryStageConfig[],
  acqModeId?: number
): StatutoryStageConfig {
  const code = (rule.chk_code || '').toUpperCase();

  // If rule has an explicit stage_code in input_schema or rule property
  const explicitStageCode = rule.input_schema?.stage_code || rule.stage_code || rule.stageCode;
  if (explicitStageCode) {
    const match = stages.find(s => s.code.toUpperCase() === String(explicitStageCode).toUpperCase());
    if (match) return match;
  }

  // Check show_if if rule has explicit stage condition matching a stage in stages
  const showIfStr = JSON.stringify(rule.show_if || '').toUpperCase();
  for (const st of stages) {
    if (showIfStr.includes(st.code)) {
      return st;
    }
  }

  // Module 10: Employment Application
  if (stages.some(s => s.code === 'UNIT_VERIFICATION')) {
    const stageHQ = stages.find(s => s.code === 'HQ_SANCTION') || stages[2] || stages[0];
    const stageArea = stages.find(s => s.code === 'AREA_SCRUTINY') || stages[1] || stages[0];
    const stageUnit = stages.find(s => s.code === 'UNIT_VERIFICATION') || stages[0];

    const matchesPattern = (target: string, pattern: string): boolean => {
      if (pattern.endsWith('_')) {
        return target.startsWith(pattern) || target.includes(pattern);
      }
      const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|_)${escaped}(_|$)`).test(target) || target === pattern;
    };

    // Stage 3: HQ_SANCTION
    const hqPatterns = ['APPOINTMENT', 'SANCTION'];
    if (hqPatterns.some(p => matchesPattern(code, p) || code.includes(p))) {
      return stageHQ;
    }

    // Stage 2: AREA_SCRUTINY
    // Exact check for FORM_XV / FORM_XVA — never use substring .includes('FORM_XV') because 'FORM_XVI'.includes('FORM_XV') is true.
    const areaPatterns = [
      'FORM_C', 'FORM_VIII', 'FORM_IX', 'FORM_X', 'FORM_XXIII',
      'FORM_XVIII', 'FORM_XIX', 'FORM_XX', 'EMP_CL_004', 'EMP_CL_005', 'SCRUTINY'
    ];
    if (
      code === 'FORM_XV' ||
      code === 'FORM_XVA' ||
      areaPatterns.some(p => matchesPattern(code, p))
    ) {
      return stageArea;
    }

    // Stage 1: UNIT_VERIFICATION
    const unitPatterns = [
      'FORM_V', 'FORM_VI', 'FORM_VII', 'FORM_B', 'FORM_XVI', 'EMP_CL_001', 'EMP_CL_002', 'EMP_CL_003',
      'EMP_NOMINEE_', 'EMP_CIRCLE_OFFICER_', 'EMP_ENCUMBRANCE_', 'EMP_MOUZA_', 'EMP_CNT_',
      'EMP_STATE_', 'EMP_REGISTERED_', 'EMP_SEC_9_', 'EMP_LAWYER_', 'POOL', 'PAN'
    ];
    if (unitPatterns.some(p => matchesPattern(code, p))) {
      return stageUnit;
    }

    return stageUnit;
  }

  // Module 4: Compensation Payroll
  if (stages.some(s => s.code === 'UNIT_STAGE')) {
    if (code.includes('FORM_D') || code.includes('DISBURSEMENT') || code.includes('CMD_SANCTION')) {
      return stages.find(s => s.code === 'HQ_DISBURSEMENT') || stages[2] || stages[0];
    }
    if (code.includes('FORM_XII') || code.includes('NOTICE') || code.includes('SOLATIUM') || code.includes('PAN_VERIFIED')) {
      return stages.find(s => s.code === 'AREA_STAGE') || stages[1] || stages[0];
    }
    if (code.includes('FORM_XI') || code.includes('ANTI_DUP') || code.includes('VALUATION')) {
      return stages.find(s => s.code === 'UNIT_STAGE') || stages[0];
    }
  }

  if (acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
    if (code.includes('MUTATION')) return stages.find(s => s.code === 'MUTATION') || stages[0];
    if (code.includes('DEED')) return stages.find(s => s.code === 'DEED_EXECUTION') || stages[0];
    if (code.includes('NEGOTIATION') || code.includes('PRICE') || code.includes('DOCKET')) {
      return stages.find(s => s.code === 'NEGOTIATION') || stages[0];
    }
    return stages[0]; // INIT
  }

  if (acqModeId === ACQ_MODE_ID.RFCTLARR || acqModeId === 3 || acqModeId === 6) {
    if (code.includes('MUTATION')) return stages.find(s => s.code === 'MUTATION') || stages[0];
    if (code.includes('19') || code.includes('SEC19')) return stages.find(s => s.code === 'SEC_19') || stages[0];
    if (code.includes('STATE_LA') || code.includes('COST')) return stages.find(s => s.code === 'STATE_LA') || stages[0];
    return stages[0]; // INIT
  }

  // CBA Mode (or default Land Schedule)
  if (code.startsWith('CBA_SECTION_11') || code.startsWith('CBA_SEC_11') || code === 'FORM_XI') {
    return stages.find(s => s.code === 'SECTION_11') || stages[0];
  }
  if (code.startsWith('CBA_SECTION_9') || code.startsWith('CBA_SEC_9') || code === 'FORM_IX') {
    return stages.find(s => s.code === 'SECTION_9') || stages[0];
  }
  if (code.startsWith('CBA_SECTION_7') || code.startsWith('CBA_SEC_7') || code === 'ENQUIRY_REPORT') {
    return stages.find(s => s.code === 'SECTION_7') || stages[0];
  }
  if (code.startsWith('CBA_SECTION_4') || code.startsWith('CBA_SEC_4') || code === 'FORM_IV' || code === 'FORM_XXII') {
    return stages.find(s => s.code === 'SECTION_4') || stages[0];
  }

  // Check show_if if rule has explicit stage condition
  if (showIfStr.includes('SECTION_11') || showIfStr.includes('SECTION11') || showIfStr.includes('SEC_11')) {
    return stages.find(s => s.code === 'SECTION_11') || stages[0];
  }
  if (showIfStr.includes('SECTION_9') || showIfStr.includes('SECTION9') || showIfStr.includes('SEC_9')) {
    return stages.find(s => s.code === 'SECTION_9') || stages[0];
  }
  if (showIfStr.includes('SECTION_7') || showIfStr.includes('SECTION7') || showIfStr.includes('SEC_7')) {
    return stages.find(s => s.code === 'SECTION_7') || stages[0];
  }
  if (showIfStr.includes('SECTION_4') || showIfStr.includes('SECTION4') || showIfStr.includes('SEC_4')) {
    return stages.find(s => s.code === 'SECTION_4') || stages[0];
  }

  return stages[0]; // INIT
}

export class GetChecklistStatusUseCase implements IUseCase<GetChecklistStatusRequest, any> {
  constructor(
    private repo: IChecklistRepository,
    private registry: ChecklistContextRegistry,
    private documentAdapter?: GeneratedDocumentChecklistAdapter
  ) { }

  async execute(req: GetChecklistStatusRequest): Promise<Result<any>> {
    try {
      // 1. Resolve dynamic context from the module & target resolver
      const resolver = this.registry.getResolver(req.moduleCode);
      const context = await resolver.resolve(req.checkableId);

      // Resolve entity current workflow state (process.state / overall_status are canonical;
      // currentState passed explicitly from transition context takes priority,
      // current_stage_cd was dropped in M72 and is read last strictly for legacy test/AST compatibility).
      let currentStateCode =
        req.currentState ||
        context.currentStateCode ||
        context.workflowState ||
        context.state ||
        context.current_state ||
        context.overall_status ||
        context.stage ||
        context.current_stage_cd;

      if (!currentStateCode) {
        const entityStatus = await workflowTargetResolverRegistry
          .resolveStatus(req.moduleCode, req.checkableType, req.checkableId)
          .catch(() => null);
        currentStateCode = entityStatus?.currentStateCode;
      }

      if (!currentStateCode) {
        return Result.fail(`Cannot resolve active workflow state for ${req.moduleCode} entity ${req.checkableId}`);
      }

      context.currentStateCode = currentStateCode;
      context.workflowState = currentStateCode;
      context.current_state = currentStateCode;
      context.state = currentStateCode;
      context.stage = context.stage || currentStateCode;
      context.overall_status = context.overall_status || currentStateCode;
      // Legacy show_if AST compatibility projection (not backed by any DB column)
      context.current_stage_cd = currentStateCode;

      // Extract or query completed milestones for statutory staircase progression
      let completedMilestones: string[] = []
      if (Array.isArray(context.completed_milestones)) {
        completedMilestones = context.completed_milestones
      } else if (Array.isArray(context.completedMilestones)) {
        completedMilestones = context.completedMilestones
      } else if (Array.isArray(context.milestones)) {
        completedMilestones = context.milestones
          .filter((m: any) => typeof m === 'string' || (m.outcome && !['PENDING', 'IN_PROGRESS'].includes(m.outcome)))
          .map((m: any) => typeof m === 'string' ? m : m.milestone_type || m.code)
      } else {
        // `db` is the extended Prisma client; relating it to TxClient inside one `??`
        // union trips TS2321 (excessive stack depth), so widen each side first. The
        // runtime fallback (request tx, else the shared client) is unchanged.
        const client: any = req.tx ?? (db as any)
        if (typeof client?.manual_milestone?.findMany === 'function') {
          const msRecords = await client.manual_milestone.findMany({
            where: {
              entity_id: req.checkableId,
              outcome: { notIn: ['PENDING', 'IN_PROGRESS'] }
            },
            select: { milestone_type: true }
          }).catch(() => [])
          completedMilestones = msRecords.map((r: any) => r.milestone_type)
        }
      }

      context.completed_milestones = completedMilestones;
      context.completedMilestones = completedMilestones;

      const normMilestones = completedMilestones.map(m => String(m).toUpperCase());
      const isSec4Completed = normMilestones.some(m => m.includes('SEC_4') || m.includes('SECTION_4') || m.includes('S4'));
      const isSec7Completed = normMilestones.some(m => m.includes('SEC_7') || m.includes('SECTION_7') || m.includes('S7'));
      const isSec9Completed = normMilestones.some(m => m.includes('SEC_9') || m.includes('SECTION_9') || m.includes('S9'));
      const isSec11Completed = normMilestones.some(m => m.includes('SEC_11') || m.includes('SECTION_11') || m.includes('S11'));

      // 2. Resolve statutory checklist stages and current active stage
      const acqModeId = Number(context.acq_mode_id || context.acqModeId || 0);
      const statutoryStages = getStatutoryStagesForModule(req.moduleCode, acqModeId);
      const { currentStage: currentStatutoryStage, currentOrder: currentStageOrder } =
        resolveCurrentStatutoryStageOrder(statutoryStages, currentStateCode, acqModeId, completedMilestones);

      // Build visible stages array (completed historical stages + current stage; future stages HIDDEN)
      const visibleStageMap = new Map<string, ChecklistStageDTO>();
      for (const st of statutoryStages) {
        if (st.order <= currentStageOrder) {
          const isCurrent = st.order === currentStageOrder;
          visibleStageMap.set(st.code, {
            code: st.code,
            label: st.label,
            order: st.order,
            status: isCurrent ? 'CURRENT' : 'COMPLETED',
            isReadOnly: !isCurrent,
            items: [],
          });
        }
      }

      // 3. Fetch active rules & submissions
      const rules = await this.repo.findRulesByModule(req.moduleCode);
      const submissions = await this.repo.findSubmissions(req.checkableType, req.checkableId);
      const submissionsByReqId = new Map(submissions.map(s => [(s as any).chk_id || (s as any).requirement_id, s]));

      const items: any[] = [];
      let currentStageMandatoryUnsatisfied = 0;
      let cumulativeMandatoryUnsatisfied = 0;

      for (const rule of rules) {
        // Determine statutory stage for this rule
        const ruleStage = mapRuleToStatutoryStage(rule, statutoryStages, acqModeId);
        const ruleTargetStageCode: string = ruleStage.code;

        // Hide future stage items completely until prerequisite stages are completed
        if (ruleStage.order > currentStageOrder) {
          continue;
        }

        // Form-VII (Cross-Colliery Reconciliation):
        // 1. If no adjacent mine is assigned and rule requires is_cross_colliery, hide Form-VII.
        // 2. If adjacent mine is assigned (or general Form-VII):
        //    - Visible at Drafting / UnitSubmitted for Purchasing Unit preparation signatures.
        //    - Visible at CrossCollieryVerification / AreaVetting for Adjacent Colliery concurrence.
        const chkCodeUpper = (rule.chk_code || '').toUpperCase();
        const ruleTitleUpper = (rule.title || rule.label || rule.chk_name || (rule as any).name || '').toUpperCase();
        const ruleDescUpper = ((rule as any).description || '').toUpperCase();

        // Obsolete in Module 2 (LAND_SCHEDULE): Employment involvement is already tracked directly on the
        // proposal (acq_proposal.employment_proposed_count) and displayed via the Proposal KPI Strip.
        // Omit the redundant manual numeric checklist input requirement.
        const isEmploymentInvolvementRule =
          chkCodeUpper === 'INVOLVEMENT_EMPLOYMENT_COUNT' ||
          chkCodeUpper.includes('EMPLOYMENT_COUNT') ||
          chkCodeUpper.includes('EMPLOYMENT_INVOLVEMENT') ||
          ruleTitleUpper.includes('INVOLVEMENT OF EMPLOYMENT') ||
          ruleTitleUpper.includes('INVOLVEMENT OF EMPLOYMENTS') ||
          ruleDescUpper.includes('SPECIFY NUMBER OF EMPLOYMENT') ||
          ruleDescUpper.includes('SPECIFY NUMBER OF EMPLOYMENTS');

        const isLandScheduleModule =
          req.moduleCode === MODULE_CODES.LAND_SCHEDULE ||
          req.moduleCode === MODULE_CODES.LAND_SCHEDULE_CBA ||
          req.moduleCode === MODULE_CODES.LAND_SCHEDULE_DP ||
          req.moduleCode === MODULE_CODES.LAND_SCHEDULE_RFCTLARR ||
          (rule.module_code || '').toUpperCase() === MODULE_CODES.LAND_SCHEDULE;

        if (isLandScheduleModule && isEmploymentInvolvementRule) {
          continue;
        }

        // In Module 10 (EMPLOYMENT_APP): Form-V (candidate bio-data application) and Form-VI (declarations & witnesses)
        // are already generated dynamically via DocxEngine upon nominee submission by the candidate.
        // They must NOT appear as document generation options in the officer's checklist workspace.
        const isEmploymentAppModule =
          req.moduleCode === MODULE_CODES.EMPLOYMENT_APP ||
          (rule.module_code || '').toUpperCase() === MODULE_CODES.EMPLOYMENT_APP;

        const isNomineeIntakeForm =
          chkCodeUpper === 'FORM_V' ||
          chkCodeUpper === 'FORM_VI' ||
          chkCodeUpper === 'STATUTORY_FORM_V' ||
          chkCodeUpper === 'STATUTORY_FORM_VI' ||
          (/(^|_)(FORM_V|FORM_VI)($|_)/.test(chkCodeUpper) &&
            (rule.requirement_type === 'generated_document' ||
              rule.requirement_type === 'GENERATED_DOCUMENT' ||
              (rule as any).input_schema?.type === 'generated_document'));

        if (isEmploymentAppModule && isNomineeIntakeForm) {
          continue;
        }

        const isFormVII =
          chkCodeUpper === 'FORM_VII' ||
          chkCodeUpper === 'RECONCILIATION_CERT_FORM_VII' ||
          chkCodeUpper.includes('FORM_VII') ||
          (rule as any).chk_id === 'FORM_VII' ||
          rule.id === 'FORM_VII' ||
          ruleTitleUpper.includes('FORM-VII') ||
          ruleTitleUpper.includes('FORM VII');

        // Scope cross-colliery adjacent_mine_cds / MULTI_TARGET normalization strictly to M2 (LAND_SCHEDULE).
        // M9 (EMPLOYMENT_APP) FORM_VII is a single-target employment anti-duplication reconciliation certificate.
        if (isLandScheduleModule && isFormVII) {
          // Normalize to generated_document with full template configuration
          rule.requirement_type = 'generated_document';
          rule.input_schema = {
            ...(rule.input_schema || {}),
            type: 'generated_document',
            template_code: 'FORM_VII',
            templateCode: 'FORM_VII',
            document_code: 'FORM_VII',
            completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
            generation_required: true,
            signature_required: true,
            context_source: rule.input_schema?.context_source || 'adjacent_mine_cds',
            target_type: rule.input_schema?.target_type || 'MULTI_TARGET',
            completion_steps: Array.isArray(rule.input_schema?.completion_steps) && rule.input_schema.completion_steps.length > 0
              ? rule.input_schema.completion_steps
              : [
                { type: 'GENERATE', permission: 'form_vii.generate', label: 'Generate Form-VII' },
                { type: 'SIGN', label: 'Sign Form-VII' },
              ],
          };

          const crossCds =
            (context as any).cross_colliery_cds ||
            (context as any).crossCollieryCds ||
            (context as any).adjacent_mine_cds ||
            (context as any).adjacentMineCds ||
            (context as any).adjacent_colliery_cds ||
            (context as any).adjacentCollieries ||
            [];
          let hasCrossColliery = false;
          if (Array.isArray(crossCds)) {
            hasCrossColliery = crossCds.length > 0;
          } else if (typeof crossCds === 'string') {
            hasCrossColliery = crossCds.trim().length > 0 && crossCds.trim() !== '[]' && crossCds.trim() !== '""';
          } else {
            hasCrossColliery = Boolean(
              (context as any).has_cross_colliery ||
              (context as any).is_cross_colliery ||
              (context as any).has_adjacent_colliery ||
              (context as any).is_adjacent_colliery
            );
          }

          // If the rule explicitly requires is_cross_colliery and this proposal has none, skip
          if (rule.show_if && JSON.stringify(rule.show_if).includes('is_cross_colliery') && !hasCrossColliery) {
            continue;
          }

          // If the proposal has adjacent mines (cross colliery), multi-target FORM_VII handles it per mine.
          // If the rule is generic single-target RECONCILIATION_CERT_FORM_VII and multi-target FORM_VII is present,
          // avoid duplicate rows when cross colliery is active.
          if (
            chkCodeUpper === 'RECONCILIATION_CERT_FORM_VII' &&
            hasCrossColliery &&
            rules.some((r: any) => (r.chk_code || '').toUpperCase() === 'FORM_VII' && JSON.stringify(r.show_if || '').includes('is_cross_colliery'))
          ) {
            continue;
          }
        }

        // 4. Evaluate show_if dynamically with recursive AST evaluator
        let shouldShow = true;
        if (rule.show_if) {
          const crossCds =
            (context as any).cross_colliery_cds ||
            (context as any).crossCollieryCds ||
            (context as any).adjacent_mine_cds ||
            (context as any).adjacentMineCds ||
            (context as any).adjacent_colliery_cds ||
            (context as any).adjacentCollieries ||
            [];
          const isCrossColliery = Array.isArray(crossCds)
            ? crossCds.length > 0
            : Boolean((context as any).is_cross_colliery || (context as any).has_cross_colliery);

          // Expose canonical workflow state (`stage`, `current_state`, `state`, `overall_status`)
          // and statutory stage keys (`statutory_stage`, `statutory_stage_cd`), while keeping
          // `current_stage_cd` populated only as a legacy ConditionEvaluator projection.
          const evalContext = {
            ...context,
            module_code: req.moduleCode,
            moduleCode: req.moduleCode,
            step: context.step || 'ACQUISITION_APPROVAL',
            target_step: context.target_step || 'ACQUISITION_APPROVAL',
            acq_mode: (context as any).acq_mode ?? acqModeId,
            acq_mode_id: acqModeId,
            stage: context.stage || currentStateCode,
            state: context.state || currentStateCode,
            current_state: context.current_state || currentStateCode,
            overall_status: context.overall_status || currentStateCode,
            is_cross_colliery: isCrossColliery,
            has_cross_colliery: isCrossColliery,
            cross_colliery_cds: crossCds,
            adjacent_mine_cds: crossCds,
            adjacentCollieries: crossCds,
            statutory_stage: ruleStage.code,
            statutory_stage_cd: ruleStage.code,
            current_statutory_stage: currentStatutoryStage.code,
            statutory_stage_order: ruleStage.order,
            current_statutory_stage_order: currentStageOrder,
            rule_stage_code: ruleStage.code,
            completed_milestones: completedMilestones,
            has_sec4_milestone: isSec4Completed,
            has_sec7_milestone: isSec7Completed,
            has_sec9_milestone: isSec9Completed,
            has_sec11_milestone: isSec11Completed,
          };
          shouldShow = evaluateConditionNode(rule.show_if, evalContext);
        }

        if (!shouldShow) continue;

        let submission = submissionsByReqId.get((rule as any).chk_id || rule.id);

        // Auto-Evaluation for Plot Schedule from ConditionContext facts
        const isPlotScheduleRule = chkCodeUpper.includes('PLOT') || rule.input_schema?.auto_eval_fact === 'plot_count';

        if (!submission && isPlotScheduleRule && (Number(context.plot_count || 0) > 0 || context.has_plots === true)) {
          submission = {
            status: 'AUTO_SATISFIED',
            user_input: { autoEvaluated: true, plotCount: context.plot_count }
          } as any;
        }

        // 5. Auto-Fetch Inheritance
        if (!submission && rule.inherit_from) {
          const inheritConfig = rule.inherit_from as any;
          if (inheritConfig.parent_checkable_type && context.parentId) {
            const targetRuleId = inheritConfig.parent_rule_id || (rule as any).chk_id || rule.id;
            const parentSubmission = await this.repo.findSubmission(targetRuleId, inheritConfig.parent_checkable_type, context.parentId);
            if (parentSubmission) {
              submission = { ...parentSubmission, status: 'AUTO_SATISFIED' };
            }
          }
        }

        // 6. Generated Document Type override
        const reqTypeLower = String(rule.requirement_type || '').trim().toLowerCase();
        const schemaTypeLower = String(rule.input_schema?.type || '').trim().toLowerCase();
        const controlTypeLower = String(rule.input_schema?.control_type || '').trim().toLowerCase();
        const isExplicitNonGenerated =
          reqTypeLower === 'document_upload' ||
          reqTypeLower === 'boolean_declaration' ||
          reqTypeLower === 'data_form' ||
          schemaTypeLower === 'document_upload' ||
          schemaTypeLower === 'document' ||
          schemaTypeLower === 'file' ||
          controlTypeLower === 'document_upload';
        const isGeneratedDocument =
          reqTypeLower === 'generated_document' ||
          schemaTypeLower === 'generated_document' ||
          (!isExplicitNonGenerated &&
            Boolean(rule.input_schema?.template_code || rule.input_schema?.templateCode || rule.input_schema?.document_code));

        // Gap 3.3: Contextual cloning for MULTI_TARGET
        const genuineChkId = (rule as any).chk_id || rule.id;
        let virtualRules: Array<{ rule: any; contextId?: string; suffix: string; virtualKey?: string }> = [
          { rule, contextId: undefined, suffix: '', virtualKey: genuineChkId }
        ];

        if (isLandScheduleModule && isGeneratedDocument && rule.input_schema?.context_source === 'adjacent_mine_cds') {
          const cds = context.cross_colliery_cds || context.adjacent_mine_cds || context.adjacentCollieries || context.adjacent_colliery_cds || [];
          if (Array.isArray(cds) && cds.length > 0) {
            virtualRules = cds.map(cd => ({
              rule: { ...rule, id: genuineChkId, chk_id: genuineChkId },
              contextId: cd,
              suffix: ` (Mine: ${cd})`,
              virtualKey: `${genuineChkId}_${cd}`
            }));
          }
        }

        for (const { rule: vRule, contextId, suffix, virtualKey } of virtualRules) {
          let vSubmission = contextId
            ? submissions.find(s => {
              const sChkId = (s as any).chk_id || (s as any).requirement_id;
              const rCtx = (s as any).respondent_context;
              return sChkId === genuineChkId && ((rCtx as any)?.contextId === contextId || (rCtx as any)?.context_id === contextId);
            })
            : (submissionsByReqId.get(genuineChkId) || submission);
          let vIsSatisfied = vSubmission?.status === WORKFLOW_STAGE.SUBMITTED || vSubmission?.status === WORKFLOW_STAGE.AUTO_SATISFIED || vSubmission?.status === WORKFLOW_STAGE.APPROVED;
          let generatedDocInfo: any = undefined;

          // Machine-verified checklist rules (e.g. POSSESSION_CBA_CHK_02, 05, 06) strictly follow live DB context facts
          const ruleChkCode = String(vRule.chk_code || '').toUpperCase();
          let isMachineVerifiedRule = false;
          let schemaObj = vRule.input_schema;
          if (typeof schemaObj === 'string') {
            try {
              schemaObj = JSON.parse(schemaObj);
            } catch {
              schemaObj = null;
            }
          }
          if (schemaObj?.machine_verified === true || CBA_POSSESSION_MACHINE_VERIFIED_MAP[ruleChkCode]) {
            isMachineVerifiedRule = true;
            const factKey =
              schemaObj?.fact_key || CBA_POSSESSION_MACHINE_VERIFIED_MAP[ruleChkCode];
            vIsSatisfied = Boolean(factKey && context && context[factKey] === true);
          }

          if (isGeneratedDocument && this.documentAdapter) {
            // Support passing contextId to adapter
            let docResult;
            if (typeof (this.documentAdapter as any).resolveStatusWithContext === 'function') {
              const detectedMode = acqModeId === 6 ? 'dp' : acqModeId === 1 ? 'cba' : acqModeId === 2 ? 'rfctlarr' : undefined;
              docResult = await (this.documentAdapter as any).resolveStatusWithContext(
                vRule, req.checkableType, req.checkableId, vSubmission, (req as any).userPermissions || [], currentStateCode, contextId, detectedMode
              );
            } else {
              docResult = await this.documentAdapter!.resolveStatus(
                vRule, req.checkableType, req.checkableId, vSubmission, (req as any).userPermissions || [], currentStateCode
              );
            }

            if (docResult.newlySubmitted) {
              vSubmission = { status: 'SUBMITTED', document_id: docResult.generatedDocInfo.generatedDocId };
              vIsSatisfied = true;
            } else {
              vIsSatisfied = docResult.status === 'complete';
            }
            generatedDocInfo = docResult.generatedDocInfo;
          }

          // checklist_requirement_rule uses is_mandatory (schema.prisma); some rules may carry is_required
          const isMandatory = Boolean(vRule.is_required || vRule.is_mandatory);
          if (isMandatory && !vIsSatisfied) {
            cumulativeMandatoryUnsatisfied++;
            if (ruleTargetStageCode === currentStatutoryStage.code || ruleStage.order === currentStageOrder) {
              currentStageMandatoryUnsatisfied++;
            }
          }

          // Compute satisfaction reason
          const satisfactionReason: string | undefined = (() => {
            if (!vIsSatisfied) return undefined;
            if (isMachineVerifiedRule) return 'AUTO_SATISFIED';
            if (generatedDocInfo?.status === WORKFLOW_STAGE.COMPLETED) return 'DOC_COMPLETED';
            const s = vSubmission?.status;
            if (s === WORKFLOW_STAGE.AUTO_SATISFIED) return 'AUTO_SATISFIED';
            if (s === WORKFLOW_STAGE.SUBMITTED) return 'SUBMITTED';
            if (s === WORKFLOW_STAGE.APPROVED) return 'APPROVED';
            return 'SATISFIED';
          })();

          const itemTitle = (vRule.title || vRule.label || vRule.chk_name || vRule.chk_code || 'Checklist Item') + suffix;
          const itemTemplateCode = isGeneratedDocument
            ? (
                vRule.input_schema?.template_code ||
                vRule.input_schema?.templateCode ||
                vRule.input_schema?.document_code ||
                generatedDocInfo?.templateCode ||
                (isFormVII ? 'FORM_VII' : vRule.chk_code)
              )
            : undefined;

          const itemDTO = {
            ruleId: genuineChkId,
            virtualKey: virtualKey || genuineChkId,
            chkCode: vRule.chk_code,
            label: itemTitle,
            title: itemTitle,
            templateCode: itemTemplateCode,
            description: vRule.description || '',
            type: vRule.requirement_type || rule.input_schema?.type || 'user_input',
            inputSchema: vRule.input_schema,
            isMandatory: vRule.is_required || vRule.is_mandatory,
            stageCode: ruleTargetStageCode || currentStateCode,
            isSatisfied: vIsSatisfied,
            satisfactionReason,
            generatedDocInfo,
            contextId,
            submission: vSubmission ? {
              status: vSubmission.status,
              documentId: vSubmission.document_id,
              userInput: vSubmission.user_input,
              rejectionReason: vSubmission.rejection_reason
            } : null
          };

          items.push(itemDTO);

          if (ruleTargetStageCode && visibleStageMap.has(ruleTargetStageCode)) {
            visibleStageMap.get(ruleTargetStageCode)!.items.push(itemDTO);
          } else if (visibleStageMap.has(currentStatutoryStage.code)) {
            visibleStageMap.get(currentStatutoryStage.code)!.items.push(itemDTO);
          }
        }
      }

      const isCurrentStageComplete = currentStageMandatoryUnsatisfied === 0;
      const isCumulativeComplete = cumulativeMandatoryUnsatisfied === 0;
      const visibleStages = Array.from(visibleStageMap.values());

      return Result.ok({
        isComplete: isCurrentStageComplete, // Backward compatibility
        isCurrentStageComplete,
        isCumulativeComplete,
        currentStage: {
          code: currentStatutoryStage.code,
          label: currentStatutoryStage.label,
          stepOrder: currentStageOrder,
        },
        stages: visibleStages,
        items,
      });
    } catch (error: any) {
      console.error('[GetChecklistStatusUseCase] execution error:', error);
      return Result.fail(error.message);
    }
  }
}
