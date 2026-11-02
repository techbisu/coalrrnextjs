import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IChecklistRepository } from '../interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '../registry/ChecklistContextRegistry'
import { GeneratedDocumentChecklistAdapter } from '../services/GeneratedDocumentChecklistAdapter'
import { workflowTargetResolverRegistry } from '@/core/workflow/resolvers/WorkflowTargetResolverRegistry'
import type { IWorkflowStateRepository } from '@/core/workflow/interfaces/IWorkflowStateRepository'
import { evaluateConditionNode } from '@/core/rules'
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'

export interface GetChecklistStatusRequest {
  moduleCode: string;
  checkableType: string;
  checkableId: string;
}

export interface ChecklistStageDTO {
  code: string;
  label: string;
  order: number;
  status: 'COMPLETED' | 'CURRENT';
  isReadOnly: boolean;
  items: any[];
}

export interface StatutoryStageConfig {
  code: string;
  label: string;
  order: number;
}

export function getStatutoryStagesForModule(moduleCode: string, acqModeId?: number): StatutoryStageConfig[] {
  if (
    moduleCode === MODULE_CODES.LAND_SCHEDULE ||
    moduleCode === 'LAND_SCHEDULE_CBA' ||
    moduleCode === 'LAND_SCHEDULE_DP' ||
    moduleCode === 'LAND_SCHEDULE_RFCTLARR'
  ) {
    if (acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
      return [
        { code: 'INIT', label: 'Initiation & Title Checklist', order: 1 },
        { code: 'NEGOTIATION', label: 'Price Negotiation Checklist', order: 2 },
        { code: 'DEED_EXECUTION', label: 'Sale Deed Execution Checklist', order: 3 },
        { code: 'MUTATION', label: 'Land Mutation & Handover Checklist', order: 4 },
      ];
    }
    if (acqModeId === ACQ_MODE_ID.RFCTLARR || acqModeId === 3 || acqModeId === 6) {
      return [
        { code: 'INIT', label: 'Initiation Checklist', order: 1 },
        { code: 'STATE_LA', label: 'State LA & Cost Deposit Checklist', order: 2 },
        { code: 'SEC_19', label: 'Section 19 Declaration Checklist', order: 3 },
        { code: 'MUTATION', label: 'Award & Mutation Checklist', order: 4 },
      ];
    }
    // Default to CBA (acq_mode_id === 1 or CBA Act)
    return [
      { code: 'INIT', label: 'Initiation Checklist', order: 1 },
      { code: 'SECTION_4', label: 'Section 4 Checklist', order: 2 },
      { code: 'SECTION_7', label: 'Section 7 Checklist', order: 3 },
      { code: 'SECTION_9', label: 'Section 9 Checklist', order: 4 },
      { code: 'SECTION_11', label: 'Section 11 Checklist', order: 5 },
    ];
  }

  return [
    { code: 'OPERATIONAL', label: 'Operational Clearances & Requirements', order: 1 },
  ];
}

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
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S4_PUBLISHED]: 'SECTION_4',

  // SECTION_7 (Order 3)
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.SEC7_PREPARATION]: 'SECTION_7',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S7_PENDING]: 'SECTION_7',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S7_PUBLISHED]: 'SECTION_7',

  // SECTION_9 (Order 4)
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.CENSUS_IN_PROGRESS]: 'SECTION_9',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PENDING]: 'SECTION_9',
  [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED]: 'SECTION_9',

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
  acqModeId?: number
): { currentStage: StatutoryStageConfig; currentOrder: number } {
  if (!currentStateCode) {
    return { currentStage: stages[0], currentOrder: 1 };
  }

  // Check if currentStateCode itself directly matches a statutory stage code
  const direct = stages.find(s => s.code.toUpperCase() === currentStateCode.toUpperCase());
  if (direct) {
    return { currentStage: direct, currentOrder: direct.order };
  }

  if (acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
    const stageCode = lookupStageFromMap(DP_STAGE_MAP, currentStateCode);
    if (stageCode) {
      const s = stages.find(st => st.code === stageCode);
      if (s) return { currentStage: s, currentOrder: s.order };
    }
    const norm = currentStateCode.toUpperCase();
    if (norm.includes('MUTATION') || norm.includes('COMPENSATION')) {
      const s = stages.find(st => st.code === 'MUTATION') || stages[stages.length - 1];
      return { currentStage: s, currentOrder: s.order };
    }
    if (norm.includes('DEED') || norm.includes('EXECUTION')) {
      const s = stages.find(st => st.code === 'DEED_EXECUTION') || stages[2] || stages[0];
      return { currentStage: s, currentOrder: s.order };
    }
    if (norm.includes('NEGOTIATION') || norm.includes('RATE') || norm.includes('DOCKET')) {
      const s = stages.find(st => st.code === 'NEGOTIATION') || stages[1] || stages[0];
      return { currentStage: s, currentOrder: s.order };
    }
    return { currentStage: stages[0], currentOrder: 1 };
  }

  if (acqModeId === ACQ_MODE_ID.RFCTLARR || acqModeId === 3 || acqModeId === 6) {
    const stageCode = lookupStageFromMap(RFCTLARR_STAGE_MAP, currentStateCode);
    if (stageCode) {
      const s = stages.find(st => st.code === stageCode);
      if (s) return { currentStage: s, currentOrder: s.order };
    }
    const norm = currentStateCode.toUpperCase();
    if (norm.includes('MUTATION')) {
      const s = stages.find(st => st.code === 'MUTATION') || stages[stages.length - 1];
      return { currentStage: s, currentOrder: s.order };
    }
    if (norm.includes('SEC_19') || norm.includes('SEC19') || norm.includes('SECTION_19')) {
      const s = stages.find(st => st.code === 'SEC_19') || stages[2] || stages[0];
      return { currentStage: s, currentOrder: s.order };
    }
    if (norm.includes('STATE_LA') || norm.includes('COST_DEPOSIT')) {
      const s = stages.find(st => st.code === 'STATE_LA') || stages[1] || stages[0];
      return { currentStage: s, currentOrder: s.order };
    }
    return { currentStage: stages[0], currentOrder: 1 };
  }

  // CBA Act Mode
  const cbaStageCode = lookupStageFromMap(CBA_STAGE_MAP, currentStateCode);
  if (cbaStageCode) {
    const s = stages.find(st => st.code === cbaStageCode);
    if (s) return { currentStage: s, currentOrder: s.order };
  }

  // Token-based fallback for CBA (never loose digit substring like .includes('11') or .includes('4'))
  const norm = currentStateCode.toUpperCase();
  if (norm.includes('SECTION_11') || norm.includes('SEC_11') || norm.includes('SECTION11') || norm.includes('SEC11')) {
    const s = stages.find(st => st.code === 'SECTION_11') || stages[4] || stages[0];
    return { currentStage: s, currentOrder: s.order };
  }
  if (norm.includes('SECTION_9') || norm.includes('SEC_9') || norm.includes('SECTION9') || norm.includes('SEC9')) {
    const s = stages.find(st => st.code === 'SECTION_9') || stages[3] || stages[0];
    return { currentStage: s, currentOrder: s.order };
  }
  if (norm.includes('SECTION_7') || norm.includes('SEC_7') || norm.includes('SECTION7') || norm.includes('SEC7')) {
    const s = stages.find(st => st.code === 'SECTION_7') || stages[2] || stages[0];
    return { currentStage: s, currentOrder: s.order };
  }
  if (norm.includes('SECTION_4') || norm.includes('SEC_4') || norm.includes('SECTION4') || norm.includes('SEC4')) {
    const s = stages.find(st => st.code === 'SECTION_4') || stages[1] || stages[0];
    return { currentStage: s, currentOrder: s.order };
  }

  return { currentStage: stages[0], currentOrder: 1 };
}

export function mapRuleToStatutoryStage(
  rule: any,
  stages: StatutoryStageConfig[],
  acqModeId?: number
): StatutoryStageConfig {
  const code = (rule.chk_code || '').toUpperCase();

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
  if (code.startsWith('CBA_SECTION_11') || code === 'FORM_XI') {
    return stages.find(s => s.code === 'SECTION_11') || stages[0];
  }
  if (code.startsWith('CBA_SECTION_9') || code === 'FORM_IX') {
    return stages.find(s => s.code === 'SECTION_9') || stages[0];
  }
  if (code.startsWith('CBA_SECTION_7') || code === 'ENQUIRY_REPORT') {
    return stages.find(s => s.code === 'SECTION_7') || stages[0];
  }
  if (code.startsWith('CBA_SECTION_4') || code === 'FORM_IV' || code === 'FORM_XXII') {
    return stages.find(s => s.code === 'SECTION_4') || stages[0];
  }

  // Check show_if if rule has explicit stage condition
  const showIfStr = JSON.stringify(rule.show_if || '').toUpperCase();
  if (showIfStr.includes('SECTION_11') || showIfStr.includes('SECTION11')) {
    return stages.find(s => s.code === 'SECTION_11') || stages[0];
  }
  if (showIfStr.includes('SECTION_9') || showIfStr.includes('SECTION9')) {
    return stages.find(s => s.code === 'SECTION_9') || stages[0];
  }
  if (showIfStr.includes('SECTION_7') || showIfStr.includes('SECTION7')) {
    return stages.find(s => s.code === 'SECTION_7') || stages[0];
  }
  if (showIfStr.includes('SECTION_4') || showIfStr.includes('SECTION4')) {
    return stages.find(s => s.code === 'SECTION_4') || stages[0];
  }

  return stages[0]; // INIT
}

export class GetChecklistStatusUseCase implements IUseCase<GetChecklistStatusRequest, any> {
  constructor(
    private repo: IChecklistRepository,
    private registry: ChecklistContextRegistry,
    private documentAdapter?: GeneratedDocumentChecklistAdapter,
    private workflowStateRepo?: IWorkflowStateRepository
  ) {}

  async execute(req: GetChecklistStatusRequest): Promise<Result<any>> {
    try {
      // 1. Resolve dynamic context from the module & target resolver
      const resolver = this.registry.getResolver(req.moduleCode);
      const context = await resolver.resolve(req.checkableId);

      // Resolve entity current workflow state (e.g. current_stage_cd)
      const entityStatus = await workflowTargetResolverRegistry
        .resolveStatus(req.moduleCode, req.checkableType, req.checkableId)
        .catch(() => null);

      const currentStateCode = context.current_stage_cd || context.currentStateCode || entityStatus?.currentStateCode || 'Drafting';
      context.current_stage_cd = currentStateCode;
      context.currentStateCode = currentStateCode;
      context.workflowState = currentStateCode;
      context.current_state = currentStateCode;

      // 2. Resolve statutory checklist stages and current active stage
      const acqModeId = Number(context.acq_mode_id || context.acqModeId || 0);
      const statutoryStages = getStatutoryStagesForModule(req.moduleCode, acqModeId);
      const { currentStage: currentStatutoryStage, currentOrder: currentStageOrder } =
        resolveCurrentStatutoryStageOrder(statutoryStages, currentStateCode, acqModeId);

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

        // Scope FORM_VII (Cross-Colliery Reconciliation) so that it is evaluated during
        // CrossCollieryVerification and AreaVetting, NOT during Drafting (INIT)
        const chkCodeUpper = (rule.chk_code || '').toUpperCase();
        const isFormVII =
          chkCodeUpper === 'FORM_VII' ||
          (rule as any).chk_id === 'FORM_VII' ||
          rule.id === 'FORM_VII';
        if (
          isFormVII &&
          currentStateCode !== 'CrossCollieryVerification' &&
          currentStateCode !== 'AreaVetting'
        ) {
          continue;
        }

        // 4. Evaluate show_if dynamically with recursive AST evaluator
        let shouldShow = true;
        if (rule.show_if) {
          // Preserve real workflow state in current_stage_cd and current_state.
          // Expose statutory stage in dedicated keys (statutory_stage, statutory_stage_cd).
          const evalContext = {
            ...context,
            statutory_stage: ruleStage.code,
            statutory_stage_cd: ruleStage.code,
            current_statutory_stage: currentStatutoryStage.code,
            statutory_stage_order: ruleStage.order,
            current_statutory_stage_order: currentStageOrder,
            rule_stage_code: ruleStage.code,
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
        const isGeneratedDocument =
          rule.requirement_type === 'generated_document' ||
          rule.requirement_type === 'GENERATED_DOCUMENT' ||
          rule.input_schema?.type === 'generated_document' ||
          Boolean(rule.input_schema?.template_code || rule.input_schema?.templateCode || rule.input_schema?.document_code);

        // Gap 3.3: Contextual cloning for MULTI_TARGET
        const genuineChkId = (rule as any).chk_id || rule.id;
        let virtualRules: Array<{ rule: any; contextId?: string; suffix: string; virtualKey?: string }> = [
          { rule, contextId: undefined, suffix: '', virtualKey: genuineChkId }
        ];
        
        if (isGeneratedDocument && rule.input_schema?.context_source === 'adjacent_mine_cds') {
          const cds = context.cross_colliery_cds || context.adjacent_mine_cds || [];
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
          let vIsSatisfied = vSubmission?.status === 'SUBMITTED' || vSubmission?.status === 'AUTO_SATISFIED' || vSubmission?.status === 'APPROVED';
          let generatedDocInfo: any = undefined;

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
            if (generatedDocInfo?.status === 'COMPLETED') return 'DOC_COMPLETED';
            const s = vSubmission?.status;
            if (s === 'AUTO_SATISFIED') return 'AUTO_SATISFIED';
            if (s === 'SUBMITTED') return 'SUBMITTED';
            if (s === 'APPROVED') return 'APPROVED';
            return 'SATISFIED';
          })();

            const itemDTO = {
              ruleId: genuineChkId,
              virtualKey: virtualKey || genuineChkId,
              chkCode: vRule.chk_code,
              label: (vRule.title || vRule.label || vRule.chk_name || vRule.chk_code || 'Checklist Item') + suffix,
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
