import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { IChecklistRepository } from '../interfaces/IChecklistRepository'
import { ChecklistItemStatus } from '@/shared/components/coalrr/SmartChecklist'
import { documentSignatureRequirementResolver, DocumentSignatureRequirement } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import { isPrivileged } from '@/core/authorization/privilege'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { DocumentFingerprintService } from '@/modules/document-engine/domain/services/DocumentFingerprintService'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'
import { Audit } from '@/core/audit/services/AuditService'
import { ChecklistIntegrityService } from './ChecklistIntegrityService'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'

export interface IDossierSealService {
  assertMutationAllowed(params: {
    checkableType: string
    checkableId: string
    mutation: 'checklist_submission' | 'document' | 'attachment'
  }): Promise<{ isFailure: boolean; isSuccess: boolean; error?: any; value?: any }>
}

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
    downstreamCount?: number
    segmentedRules?: any
  }
}

export class GeneratedDocumentChecklistAdapter {
  constructor(
    private readonly documentInstanceRepository: IDocumentInstanceRepository,
    private readonly checklistRepository: IChecklistRepository,
    private readonly sealService: IDossierSealService = sealDossierUseCase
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
    currentStageCode: string = 'DRAFTING'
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
    currentStageCode: string = 'DRAFTING',
    contextId?: string,
    modeOverride?: string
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

    const isPdfCompleted = Boolean(
      instance &&
      instance.pdf_file_id &&
      (instance.pdf_status === 'READY' || instance.pdf_status === 'COMPLETED')
    )
    const isDocGenerated = Boolean(
      instance &&
      instance.generated_docx_path &&
      (isPdfCompleted || instance.pdf_status === 'READY' || instance.pdf_status === 'COMPLETED')
    )
    let generatedDocId: string | undefined = instance?.pdf_file_id || instance?.generated_pdf_id || instance?.generated_docx_path || undefined
    const stepDetails: StepDetail[] = []
    let allStepsComplete = true
    let anyStepStarted = false
    let nextAction: NextActionInfo | undefined = undefined

    // Evaluated evidence
    const hasFormData = Boolean(instance && instance.form_data && Object.keys(instance.form_data as object).length > 0)

    const reviews = Array.isArray((instance as any)?.review_data_json) ? ((instance as any).review_data_json as any[]) : []
    const isApproved = reviews.some(r => r.decision === WORKFLOW_STAGE.APPROVED)

    // 2. Use the generic DocumentSignatureRequirementResolver for state-scoped signature evaluation
    let sigReq: DocumentSignatureRequirement | null = null
    if (instance) {
      let resolvedMode = modeOverride || null
      if (!resolvedMode && instance.resolver_signatures_json && Array.isArray(instance.resolver_signatures_json)) {
        for (const sig of instance.resolver_signatures_json as any[]) {
          const stateStr = String(sig.workflow_state || '').toUpperCase()
          if (stateStr.startsWith('DP_')) { resolvedMode = 'dp'; break; }
          if (stateStr.startsWith('CBA_')) { resolvedMode = 'cba'; break; }
          if (stateStr.startsWith('RFCTLARR_')) { resolvedMode = 'rfctlarr'; break; }
        }
      }
      const fallbackRules = (instance.resolver_signatures_json as any[]) || steps.filter(s => s.type === 'SIGN')
      sigReq = await documentSignatureRequirementResolver.resolve(
        templateCode,
        instance.signature_data_json,
        currentStageCode,
        fallbackRules,
        resolvedMode || undefined,
        { permissions: userPermissions, roles: [] }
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
            (stepType !== 'SIGN' && (
              userPermissions.includes('document.sign') ||
              userPermissions.includes('workflow.approve') ||
              userPermissions.includes('document.edit') ||
              userPermissions.includes('document.save') ||
              userPermissions.includes('proposal.edit') ||
              userPermissions.includes('proposal.create') ||
              userPermissions.includes('land_schedule.edit') ||
              userPermissions.some((p: string) => p.startsWith(`${templateCode.toLowerCase()}.sign`))
            ));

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

    // SHA-256 Tamper Fingerprint Verification (D6, D8)
    if (docStatus === 'COMPLETED' && instance) {
      let fingerprintValid = false
      const storedFingerprint = instance.pdf_fingerprint?.trim()

      if (storedFingerprint) {
        const templateVerHash = instance.document_template
          ? DocumentFingerprintService.computeTemplateVersionHash(instance.document_template)
          : ((instance as any).template_ver_hash || '')

        const fields = instance.resolver_fields_json || instance.final_fields_json
        const tables = instance.resolver_tables_json
        const resolverPayloadHash = instance.resolver_version || (instance as any).resolver_payload_hash ||
          DocumentFingerprintService.computeResolverPayloadHash({
            ...(fields ? { fields: fields as any } : {}),
            ...(tables ? { tables: tables as any } : {}),
          })

        const expectedFingerprint = DocumentFingerprintService.computeFingerprint({
          templateCode: instance.template_code || templateCode,
          templateVerHash,
          formData: instance.form_data,
          signatureData: instance.signature_data_json,
          reviewData: (instance as any).review_data_json,
          status: instance.status,
          resolverPayloadHash,
        })

        if (expectedFingerprint === storedFingerprint) {
          fingerprintValid = true
        }
      }

      if (!fingerprintValid) {
        docStatus = 'DRAFT'
        allStepsComplete = false
        // Flag fingerprint mismatch in stepDetails
        const genStep = stepDetails.find(s => s.type === 'GENERATE')
        if (genStep) {
          genStep.status = 'PENDING'
          genStep.label = 'Document Verification (Fingerprint Mismatch)'
        } else {
          stepDetails.push({
            type: 'GENERATE',
            status: 'PENDING',
            label: 'Document Verification (Fingerprint Mismatch)',
          })
        }
      }
    }

    let checklistStatus: ChecklistItemStatus = 'pending'
    if (docStatus === WORKFLOW_STAGE.DRAFT) checklistStatus = 'in_progress'
    if (docStatus === WORKFLOW_STAGE.COMPLETED) checklistStatus = 'complete'
    if (docStatus === WORKFLOW_STAGE.PENDING) checklistStatus = 'pending'

    let newlySubmitted = false

    // Auto-complete checklist submission if COMPLETED
    if (
      docStatus === WORKFLOW_STAGE.COMPLETED &&
      rule.input_schema?.auto_complete_on_final !== false &&
      (!existingSubmission || existingSubmission.status !== WORKFLOW_STAGE.SUBMITTED)
    ) {
      // Dossier Seal Coordination Gate (K18, DEC-9/CR4)
      const sealCheck = await this.sealService.assertMutationAllowed({
        checkableType,
        checkableId,
        mutation: 'checklist_submission',
      })

      if (sealCheck.isFailure) {
        console.warn(`[GeneratedDocumentChecklistAdapter] Auto-complete blocked by active dossier seal for ${checkableType}:${checkableId}:`, sealCheck.error)
      } else {
        const chkId = (rule as any).chk_id || rule.id
        const rawUserInput = {
          autoCompleted: true,
          templateCode,
          documentInstanceId: instance!.document_instance_id,
          signatureState: currentStageCode,
        }
        const submissionHash = ChecklistIntegrityService.computeSubmissionHash({
          chkId,
          checkableType,
          checkableId,
          documentId: generatedDocId,
          userInput: rawUserInput,
          respondentContext: contextId ? { context_id: contextId, contextId } : undefined,
          entryBy: 'system',
        })
        const userInputWithHash = {
          ...rawUserInput,
          submission_hash: submissionHash,
          submissionHash,
        }
        await this.checklistRepository.upsertSubmission({
          chk_id: chkId,
          requirement_id: chkId,
          checkable_type: checkableType,
          checkable_id: checkableId,
          status: 'SUBMITTED',
          document_id: generatedDocId,
          user_input: userInputWithHash,
          respondent_context: contextId ? { context_id: contextId, contextId } : undefined,
          entry_by: 'system',
        })
        newlySubmitted = true
        existingSubmission = {
          status: 'SUBMITTED',
          document_id: generatedDocId,
          respondent_context: contextId ? { context_id: contextId, contextId } : undefined,
        }

        // Immutable Audit Activity Logging (K19)
        try {
          await Audit.logCustomAction({
            activity: 'CHECKLIST_AUTO_COMPLETED',
            userId: 'system',
            metadata: {
              templateCode,
              documentInstanceId: instance!.document_instance_id,
              generatedDocId,
              chkId,
              checkableType,
              checkableId,
              submissionHash,
            },
            templateCode,
            documentInstanceId: instance!.document_instance_id,
            generatedDocId,
          })
        } catch (auditErr: any) {
          console.warn('[GeneratedDocumentChecklistAdapter] Audit logging warning:', auditErr?.message)
        }
      }
    } else if (existingSubmission?.status === WORKFLOW_STAGE.SUBMITTED && docStatus !== WORKFLOW_STAGE.COMPLETED) {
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
          segmentedRules: sigReq.segmentedRules,
          downstreamCount: sigReq.downstreamStageRules?.length ?? 0,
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

          // G-6: Never collateral-reset APPROVED submissions of other instances.
          // Only void/delete/reset submissions that are strictly linked to this
          // document instance (matchesInstance). matchesTemplate alone is insufficient
          // because another instance of the same template on the same application
          // may have an independently APPROVED submission.
          const isStrictlyLinked = matchesInstance;
          const isApproved = sub.status === 'APPROVED';

          if (!isStrictlyLinked) {
            // Not linked to this document instance — skip entirely
            continue;
          }

          if (action === 'REVISION_REQUESTED') {
            // REVISION_REQUESTED -> REJECTED is fine (G-6 allows this)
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
            // G-6: Never auto-reset APPROVED submissions — require explicit revision workflow
            if (isApproved) {
              continue;
            }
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

            // Immutable Audit Activity Logging (K19)
            try {
              await Audit.logCustomAction({
                activity: 'CHECKLIST_RESET_PENDING',
                userId: 'system',
                metadata: {
                  chkId,
                  checkableType: sub.checkable_type || cType,
                  checkableId: applicationId,
                  documentInstanceId: instanceId,
                  templateCode,
                  action,
                  reason,
                },
                chkId,
                checkableType: sub.checkable_type || cType,
                checkableId: applicationId,
                action,
                reason,
              })
            } catch (auditErr: any) {
              console.warn('[GeneratedDocumentChecklistAdapter] Audit reset warning:', auditErr?.message)
            }
          }
        }
      }
    }
  }
}
