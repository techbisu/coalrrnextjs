import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { IChecklistRepository } from '../interfaces/IChecklistRepository'
import { ChecklistItemStatus } from '@/shared/components/coalrr/SmartChecklist'
import { documentSignatureRequirementResolver, DocumentSignatureRequirement } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import { isPrivileged } from '@/core/authorization/privilege'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export interface StepDetail {
  type: 'GENERATE' | 'ADDITIONAL_INFO' | 'REVIEW' | 'SIGN'
  status: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING' | 'LOCKED'
  permission?: string
  label: string
  /** Signature progress when type is SIGN */
  signatureProgress?: { completed: number; total: number }
}

export interface NextActionInfo {
  type: 'GENERATE' | 'ADDITIONAL_INFO' | 'REVIEW' | 'SIGN'
  permission?: string
  label: string
  canCurrentUserAct?: boolean
}

export interface GeneratedDocInfo {
  instanceId?: string
  templateCode: string
  contextId?: string
  status: 'PENDING' | 'DRAFT' | 'INCOMPLETE' | 'COMPLETED'
  generatedDocId?: string
  stepDetails?: StepDetail[]
  nextAction?: NextActionInfo
  /** Whether the current viewer has already applied their required signature */
  isSignedByCurrentUser?: boolean
  /** Current-state signature requirement detail */
  signatureRequirement?: {
    completed: number
    total: number
    fullyCompleted: boolean
    allCurrentStageSatisfied: boolean
    /** The next pending signature permission key (e.g. 'form_vii.sign.land_clerk') */
    nextPendingPermission?: string
  }
}

export class GeneratedDocumentChecklistAdapter {
  constructor(
    private readonly documentInstanceRepository: IDocumentInstanceRepository,
    private readonly checklistRepository: IChecklistRepository
  ) {}

  /**
   * Resolves the checklist status based on the document instance state and configured completion steps.
   *
   * The signature evaluation is delegated to the generic DocumentSignatureRequirementResolver,
   * which queries document_template_signature.workflow_state to determine which signatures
   * are required for the CURRENT workflow state. No hardcoded state names are used.
   */
  async resolveStatus(
    rule: any,
    checkableType: string,
    checkableId: string,
    existingSubmission: any,
    userPermissions: string[] = [],
    currentStageCode: string = 'Drafting'
  ): Promise<{ status: ChecklistItemStatus; generatedDocInfo: GeneratedDocInfo; newlySubmitted: boolean }> {
    return this.resolveStatusWithContext(
      rule,
      checkableType,
      checkableId,
      existingSubmission,
      userPermissions,
      currentStageCode,
      undefined
    )
  }

  async resolveStatusWithContext(
    rule: any,
    checkableType: string,
    checkableId: string,
    existingSubmission: any,
    userPermissions: string[] = [],
    currentStageCode: string = 'Drafting',
    contextId?: string
  ): Promise<{ status: ChecklistItemStatus; generatedDocInfo: GeneratedDocInfo; newlySubmitted: boolean }> {
    const templateCode =
      rule.input_schema?.template_code ||
      rule.input_schema?.templateCode ||
      rule.input_schema?.document_code ||
      rule.chk_code;
    if (!templateCode) {
      return {
        status: 'pending',
        generatedDocInfo: { templateCode: '', status: 'PENDING' },
        newlySubmitted: false
      }
    }

    const instance = await this.documentInstanceRepository.findLatestByTemplateAndApplication(templateCode, checkableId, contextId)

    // 1. Resolve configured steps from rule.input_schema.completion_steps or fallback
    let configuredSteps: any[] = Array.isArray(rule.input_schema?.completion_steps)
      ? rule.input_schema.completion_steps
      : []

    if (configuredSteps.length === 0) {
      // Fallback: build steps based on whether the template has signature rules
      const sigRules = instance?.resolver_signatures_json ? (instance.resolver_signatures_json as any[]) : []
      if (sigRules.length > 0) {
        configuredSteps = [
          { type: 'GENERATE', permission: `${templateCode.toLowerCase()}.generate` },
          { type: 'SIGN' }
        ]
      } else {
        configuredSteps = [
          { type: 'GENERATE', permission: `${templateCode.toLowerCase()}.generate` }
        ]
      }
    }

    // Normalized step shapes
    const steps = configuredSteps.map(s => typeof s === 'string' ? { type: s } : s)

    const isPdfCompleted = Boolean(instance && instance.pdf_file_id && instance.pdf_status === 'COMPLETED')
    const isDocGenerated = Boolean(instance && instance.generated_docx_path && isPdfCompleted)
    let generatedDocId: string | undefined = instance?.pdf_file_id || instance?.generated_pdf_id || instance?.generated_docx_path || undefined
    const stepDetails: StepDetail[] = []
    let allStepsComplete = true
    let anyStepStarted = false
    let nextAction: NextActionInfo | undefined = undefined

    // Evaluated evidence
    const hasFormData = Boolean(instance && instance.form_data && Object.keys(instance.form_data as object).length > 0)

    const reviews = Array.isArray((instance as any)?.review_data_json) ? ((instance as any).review_data_json as any[]) : []
    const isApproved = reviews.some(r => r.decision === 'APPROVED')

    // 2. Use the generic DocumentSignatureRequirementResolver for state-scoped signature evaluation
    let sigReq: DocumentSignatureRequirement | null = null
    if (instance) {
      const fallbackRules = (instance.resolver_signatures_json as any[]) || steps.filter(s => s.type === 'SIGN')
      sigReq = await documentSignatureRequirementResolver.resolve(
        templateCode,
        instance.signature_data_json,
        currentStageCode,
        fallbackRules
      )
    }

    const areSignaturesComplete = sigReq
      ? sigReq.allCurrentStageSatisfied
      : false

    let previousStepComplete = true

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]
      const stepType = step.type as 'GENERATE' | 'ADDITIONAL_INFO' | 'REVIEW' | 'SIGN'
      let isStepComplete = false
      let stepLabel = ''

      switch (stepType) {
        case 'GENERATE':
          stepLabel = 'Generate Document'
          isStepComplete = isDocGenerated
          break
        case 'ADDITIONAL_INFO':
          stepLabel = 'Fill Additional Info'
          isStepComplete = hasFormData
          break
        case 'REVIEW':
          stepLabel = 'Review & Approve'
          isStepComplete = isApproved
          break
        case 'SIGN':
          stepLabel = 'Apply Signatures'
          isStepComplete = areSignaturesComplete
          break
      }

      if (isStepComplete) {
        anyStepStarted = true
        const detail: StepDetail = {
          type: stepType,
          status: 'COMPLETED',
          permission: step.permission,
          label: stepLabel,
        }
        // Add signature progress for completed SIGN steps
        if (stepType === 'SIGN' && sigReq) {
          detail.signatureProgress = { completed: sigReq.completedCount, total: sigReq.totalRequired }
        }
        stepDetails.push(detail)
      } else {
        allStepsComplete = false
        const isLocked = !previousStepComplete

        let stepStatus: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING' | 'LOCKED' = isLocked ? 'LOCKED' : 'PENDING'
        if (stepType === 'GENERATE' && instance?.generated_docx_path && !isPdfCompleted) {
          anyStepStarted = true
          if (instance?.pdf_status === 'FAILED') {
            stepStatus = 'PENDING'
          } else {
            stepStatus = 'IN_PROGRESS'
          }
        }

        const detail: StepDetail = {
          type: stepType,
          status: stepStatus,
          permission: step.permission,
          label: stepLabel,
        }
        // Add signature progress for pending SIGN steps too
        if (stepType === 'SIGN' && sigReq) {
          detail.signatureProgress = { completed: sigReq.completedCount, total: sigReq.totalRequired }
        }
        stepDetails.push(detail)

        if (!nextAction && !isLocked) {
          const permNeeded =
            stepType === 'SIGN' && sigReq?.nextPendingRule?.sig_permission
              ? sigReq.nextPendingRule.sig_permission
              : step.permission || `${templateCode.toLowerCase()}.${stepType.toLowerCase()}`;

          const canAct =
            isPrivileged({ permissions: userPermissions }) ||
            userPermissions.includes(permNeeded) ||
            (stepType !== 'SIGN' && (userPermissions.includes('document.sign') || userPermissions.includes('workflow.approve')));

          nextAction = {
            type: stepType,
            permission: permNeeded,
            label: stepLabel,
            canCurrentUserAct: canAct,
          };
        }
      }

      previousStepComplete = isStepComplete
    }

    // Determine final status based on step completion
    let docStatus: 'PENDING' | 'DRAFT' | 'INCOMPLETE' | 'COMPLETED' = 'PENDING'
    if (!instance || !instance.generated_docx_path) {
      docStatus = 'PENDING'
    } else if (allStepsComplete) {
      docStatus = 'COMPLETED'
    } else if (anyStepStarted || Boolean(instance.generated_docx_path)) {
      docStatus = 'DRAFT'
    } else {
      docStatus = 'PENDING'
    }

    let checklistStatus: ChecklistItemStatus = 'pending'
    if (docStatus === 'DRAFT') checklistStatus = 'in_progress'
    if (docStatus === 'COMPLETED') checklistStatus = 'complete'
    if (docStatus === 'PENDING') checklistStatus = 'pending'

    let newlySubmitted = false

    // Auto-complete checklist submission if COMPLETED
    if (
      docStatus === 'COMPLETED' &&
      rule.input_schema?.auto_complete_on_final !== false &&
      (!existingSubmission || existingSubmission.status !== 'SUBMITTED')
    ) {
      const chkId = (rule as any).chk_id || rule.id
      await this.checklistRepository.upsertSubmission({
        chk_id: chkId,
        requirement_id: chkId,
        checkable_type: checkableType,
        checkable_id: checkableId,
        status: 'SUBMITTED',
        document_id: generatedDocId,
        user_input: {
          autoCompleted: true,
          templateCode,
          documentInstanceId: instance!.document_instance_id,
          signatureState: currentStageCode,
        },
        respondent_context: contextId ? { context_id: contextId, contextId } : undefined,
        entry_by: 'system'
      })
      newlySubmitted = true
      existingSubmission = {
        status: 'SUBMITTED',
        document_id: generatedDocId,
        respondent_context: contextId ? { context_id: contextId, contextId } : undefined,
      }
    } else if (existingSubmission?.status === 'SUBMITTED' && docStatus !== 'COMPLETED') {
      // If previously auto-completed but current state requires more signatures,
      // revert to in_progress so checklist reflects the new state's requirements
      if (sigReq && sigReq.hasSignatureRules && !sigReq.allCurrentStageSatisfied) {
        // Don't revert — just report the current status accurately.
        // The auto-complete was for the previous state; current state evaluation is dynamic.
      }
    }

    const isSignedByCurrentUser = sigReq && Array.isArray(sigReq.appliedSignatures)
      ? sigReq.appliedSignatures.some(
          (app) => app.applied && userPermissions.some((up) => up === app.permission || up.toLowerCase().endsWith(app.permission.toLowerCase().split('.').pop() || ''))
        )
      : false;

    return {
      status: checklistStatus,
      newlySubmitted,
      generatedDocInfo: {
        instanceId: instance?.document_instance_id,
        templateCode,
        contextId,
        status: docStatus,
        generatedDocId,
        stepDetails,
        nextAction,
        isSignedByCurrentUser,
        signatureRequirement: sigReq ? {
          completed: sigReq.completedCount,
          total: sigReq.totalRequired,
          fullyCompleted: sigReq.fullyCompleted,
          allCurrentStageSatisfied: sigReq.allCurrentStageSatisfied,
          nextPendingPermission: sigReq.nextPendingRule?.sig_permission,
        } : undefined,
      }
    }
  }

  /**
   * Bi-directional synchronization: voiding, deleting, or requesting revision on document instances
   * resets or rejects corresponding checklist submissions (D1).
   */
  async syncDocumentLifecycleToChecklist(event: {
    instanceId: string;
    templateCode?: string;
    applicationId: string;
    action: 'VOIDED' | 'DELETED' | 'REVISION_REQUESTED';
    reason?: string;
    checkableType?: string;
  }): Promise<void> {
    const { instanceId, templateCode, applicationId, action, reason, checkableType } = event;

    const candidateTypes = checkableType
      ? [checkableType]
      : [
          CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
          CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          'project',
        ];

    const seenSubmissions = new Set<string>();

    for (const cType of candidateTypes) {
      let submissions: any[] = [];
      try {
        submissions = await this.checklistRepository.findSubmissions(cType, applicationId);
      } catch {
        continue;
      }

      for (const sub of submissions) {
        const subId = sub.checklist_submission_id || `${sub.chk_id}_${sub.checkable_type || cType}_${sub.checkable_id}`;
        if (seenSubmissions.has(subId)) continue;

        const uInput = (sub.user_input as any) || {};
        const matchesInstance =
          uInput.documentInstanceId === instanceId ||
          sub.document_id === instanceId;
        const matchesTemplate =
          Boolean(templateCode) &&
          (uInput.templateCode === templateCode ||
           uInput.template_code === templateCode);

        if (matchesInstance || matchesTemplate) {
          seenSubmissions.add(subId);
          const chkId = sub.chk_id || sub.requirement_id;

          if (action === 'REVISION_REQUESTED') {
            await this.checklistRepository.upsertSubmission({
              chk_id: chkId,
              requirement_id: chkId,
              checkable_type: sub.checkable_type || cType,
              checkable_id: applicationId,
              status: 'REJECTED',
              document_id: sub.document_id,
              user_input: {
                ...uInput,
                revisionRequested: true,
                revisionReason: reason,
                revisionRequestedAt: new Date().toISOString(),
              },
              respondent_context: sub.respondent_context,
              entry_by: 'system',
            });
          } else if (action === 'VOIDED' || action === 'DELETED') {
            await this.checklistRepository.upsertSubmission({
              chk_id: chkId,
              requirement_id: chkId,
              checkable_type: sub.checkable_type || cType,
              checkable_id: applicationId,
              status: 'PENDING',
              document_id: null as any,
              user_input: {
                ...uInput,
                autoCompleted: false,
                voidedAt: new Date().toISOString(),
                voidReason: reason,
                action,
              },
              respondent_context: sub.respondent_context,
              entry_by: 'system',
            });
          }
        }
      }
    }
  }
}
