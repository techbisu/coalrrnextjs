---
phase: 3
plan: 3
wave: 3
gap_closure: false
depends_on:
  - "02"
files_modified:
  - src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
  - src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
  - src/modules/document-engine/application/use-cases/ReviewDocumentInstanceUseCase.ts
  - src/core/jobs/handlers/processDomainEvent.job.ts
  - src/core/workflow/services/WorkflowReturnInvalidationService.ts
  - src/core/workflow/TaskWorkflowEngine.ts
  - src/infrastructure/di/modules/workflow.di.ts
  - tests/unit/core/checklist/EvidentiaryGatesAndSeals.test.ts
  - tests/unit/modules/document-engine/ReviewDocumentInstanceUseCase.test.ts
  - tests/unit/workflow/WorkflowReturnInvalidation.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "File uploads must pass virus scan validation (virus_scan_status === 'clean') before checklist submissions are accepted (K17)."
    - "Generated documents must pass SHA-256 fingerprint verification (matching DocumentFingerprintService) before checklist items can be satisfied (D6, D8)."
    - "GeneratedDocumentChecklistAdapter asserts dossier mutation clearance (sealDossierUseCase.assertMutationAllowed) before auto-completing submissions per DEC-9/CR4 (K18)."
    - "ReviewDocumentInstanceUseCase rejections synchronize checklist_submission.status to REJECTED and emit outbox domain events (D7)."
    - "TaskWorkflowEngine invalidates subsequent generated documents and checklist proofs upon backward transition/return across all checkable entity types (D9, K16)."
  artifacts:
    - "src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts verifies virus scan status on file submissions"
    - "src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts verifies document SHA-256 fingerprint and dossier seal"
    - "src/modules/document-engine/application/use-cases/ReviewDocumentInstanceUseCase.ts synchronizes review rejections to checklist submissions"
    - "src/core/workflow/services/WorkflowReturnInvalidationService.ts invalidates proofs and documents on workflow returns"
    - "tests/unit/core/checklist/EvidentiaryGatesAndSeals.test.ts validates virus scan, fingerprint, and seal gates"
    - "tests/unit/modules/document-engine/ReviewDocumentInstanceUseCase.test.ts validates review ceremony linkage"
    - "tests/unit/workflow/WorkflowReturnInvalidation.test.ts validates backward transition invalidation"
  key_links:
    - "UpdateChecklistSubmissionUseCase blocks submission when attached file virus_scan_status is not clean"
    - "GeneratedDocumentChecklistAdapter computes and compares SHA-256 fingerprint before marking item satisfied"
    - "GeneratedDocumentChecklistAdapter calls sealDossierUseCase.assertMutationAllowed before modifying submissions"
    - "TaskWorkflowEngine invokes WorkflowReturnInvalidationService during backward transitions"
---

# Plan 3.3: Tamper Fingerprinting, Review Ceremony, & Dossier Seals

<objective>
Implement tamper-evident evidentiary protections across the Document Engine and Checklist Service: enforce file upload virus scanning (K17) and document SHA-256 fingerprint verification before checklist satisfaction (D6, D8); coordinate dossier seal clearance (DEC-9/CR4) prior to submission auto-completion (K18); link review ceremony rejections directly to checklist submissions (D7); and automate the invalidation of generated documents and checklist proofs during backward workflow transitions across all checkable entity types (D9, K16).

Purpose: Guarantees cryptographic tamper-resistance, prevents infected file ingestion, respects statutory dossier seals, and ensures backward workflow returns invalidate downstream compliance artifacts.
Output: Evidentiary verification gates, review ceremony rejection synchronization, and polymorphic workflow return invalidator.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- AGENTS.md
- src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
- src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
- src/modules/document-engine/application/use-cases/ReviewDocumentInstanceUseCase.ts
- src/modules/document-engine/domain/services/DocumentFingerprintService.ts
- src/core/workflow/services/SealDossierUseCase.ts
- src/core/workflow/TaskWorkflowEngine.ts
- src/core/config/module-codes.config.ts
</context>

<tasks>

<task type="auto">
  <name>Enforce virus scan validation, SHA-256 tamper fingerprinting, and dossier seal coordination (D6, D8, K17, K18)</name>
  <files>
    src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
    src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
    tests/unit/core/checklist/EvidentiaryGatesAndSeals.test.ts
  </files>
  <action>
    Harden file upload and document artifact evaluation with cryptographic and statutory gates:
    1. In `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`:
       - File Upload Virus Scan Gate (K17):
         When `req.documentId` is provided:
         Fetch file record via `this.repo.findFileRecord(req.documentId)` (or database lookup):
         Verify that `file.virus_scan_status === 'clean'`.
         If `file.virus_scan_status !== 'clean'`, reject immediately:
         `return Result.fail('validation.virus_scan_pending_or_infected')`.
    2. In `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`:
       - SHA-256 Tamper Fingerprint Verification (D6, D8):
         Before setting `docStatus = 'COMPLETED'` or auto-completing submission:
         Verify that `instance.pdf_fingerprint` is non-empty.
         Verify that `DocumentFingerprintService.computeFingerprint(...)` matches `instance.pdf_fingerprint`.
         If fingerprint is missing or drifted (indicating unverified or mutated artifact), refuse to mark `COMPLETED`: set `docStatus = 'DRAFT'` and flag fingerprint mismatch in `stepDetails`.
       - Dossier Seal Coordination Gate (K18, DEC-9/CR4):
         Before calling `this.checklistRepository.upsertSubmission(...)` to auto-complete:
         Call `const sealCheck = await sealDossierUseCase.assertMutationAllowed({ checkableType, checkableId, mutation: 'checklist_submission' })`.
         If `sealCheck.isFailure`, log warning, refuse auto-complete insertion, and do not mutate the sealed dossier.
    3. Create `tests/unit/core/checklist/EvidentiaryGatesAndSeals.test.ts`:
       - Test: file checklist submission with virus_scan_status 'infected' or 'pending' is rejected with translation key.
       - Test: file checklist submission with virus_scan_status 'clean' succeeds.
       - Test: document instance with tampered or mismatched SHA-256 fingerprint fails completion.
       - Test: auto-complete submission refuses to mutate when dossier is in sealed state (DEC-9).
  </action>
  <verify>npx vitest run tests/unit/core/checklist/EvidentiaryGatesAndSeals.test.ts && npx tsc --noEmit</verify>
  <done>Virus scan, SHA-256 fingerprint, and dossier seal gates strictly enforce evidentiary integrity; tests pass.</done>
</task>

<task type="auto">
  <name>Link review ceremony rejection directly to checklist submission status (D7)</name>
  <files>
    src/modules/document-engine/application/use-cases/ReviewDocumentInstanceUseCase.ts
    src/core/jobs/handlers/processDomainEvent.job.ts
    tests/unit/modules/document-engine/ReviewDocumentInstanceUseCase.test.ts
  </files>
  <action>
    Synchronize document review rejection ceremonies with checklist submissions and audit logs:
    1. In `src/modules/document-engine/application/use-cases/ReviewDocumentInstanceUseCase.ts`:
       - When `decision === 'REVISION_REQUESTED'`:
         - Set `outboxEvent.event_name = 'DOCUMENT_REVISION_REQUESTED'`.
         - Find linked checklist submission for this document instance:
           Query submission where `document_id === instance.document_instance_id` (or matching `checkable_id = instance.application_id`).
         - Update submission:
           `status = 'REJECTED'`, `user_input = { ...(sub.user_input || {}), rejection_reason: comment, rejected_by: reviewerIdStr, rejected_at: new Date().toISOString() }`.
       - When `decision === 'APPROVED'`:
         - Record review approval in review history and publish `DOCUMENT_REVIEWED` outbox event.
    2. In `src/core/jobs/handlers/processDomainEvent.job.ts`:
       - In `DOCUMENT_REVISION_REQUESTED` event handler:
         - Dispatch SSE notification to connected clients to refresh checklist and document workspaces.
         - Log audit entry in `audit.activity_log` with before/after state (DEC-2).
    3. Create `tests/unit/modules/document-engine/ReviewDocumentInstanceUseCase.test.ts`:
       - Test: review approval records decision and publishes DOCUMENT_REVIEWED event.
       - Test: review rejection updates linked checklist submission to REJECTED.
       - Test: rejection reason and reviewer details are preserved in submission metadata.
  </action>
  <verify>npx vitest run tests/unit/modules/document-engine/ReviewDocumentInstanceUseCase.test.ts && npx tsc --noEmit</verify>
  <done>Review ceremony rejection synchronizes checklist submission status to REJECTED and emits domain events; tests pass.</done>
</task>

<task type="auto">
  <name>Automate backward transition invalidation of documents and checklist proofs (D9, K16)</name>
  <files>
    src/core/workflow/services/WorkflowReturnInvalidationService.ts
    src/core/workflow/TaskWorkflowEngine.ts
    src/infrastructure/di/modules/workflow.di.ts
    tests/unit/workflow/WorkflowReturnInvalidation.test.ts
  </files>
  <action>
    Ensure workflow returns and backward transitions cleanly invalidate downstream compliance artifacts:
    1. Create `src/core/workflow/services/WorkflowReturnInvalidationService.ts`:
       - Define method `handlePhaseTransition(params: { processInstanceId: string; entityType: string; entityId: string; fromPhase: string; toPhase: string; workflowCode: string; actorUserId: string | number }): Promise<Result<{ invalidatedSubmissions: number; invalidatedDocuments: number }>>`.
       - Detect backward transition / return:
         - Query `public.workflow_transitions` where `workflow_code = workflowCode AND from_state = fromPhase AND to_state = toPhase`.
         - Transition is a return if `routing_type === 'RETURN'`, `is_return === true`, or `step_order(to_state) < step_order(from_state)`.
       - If transition is a return:
         1. Invalidate checklist submissions:
            Query submissions for this `entityType` and `entityId` where the rule stage order is greater than or equal to `toPhase` stage order.
            Set `checklist_submission.status = 'PENDING'`, clear `document_id`, and record `invalidated_due_to_return: toPhase`.
         2. Invalidate generated document instances:
            Query document instances for `application_id = entityId` where status is `COMPLETED` or signatures were applied during/after the returned stage.
            Set `document_instance.status = 'DRAFT'`, `pdf_status = 'STALE'`, clear downstream signatures, and record invalidation reason.
         3. Polymorphism: Works universally across all checkable entity types from `CHECKABLE_ENTITY_TYPES` (`ACQ_LAND_SCHEDULE`, `COMPENSATION_PAYROLL`, `EMPLOYMENT_APPLICATION`, `FORM_I_CLAIM`).
    2. In `src/core/workflow/TaskWorkflowEngine.ts`:
       - In `transitionPhase`:
         Invoke `WorkflowReturnInvalidationService.handlePhaseTransition` inside the transition execution pipeline.
    3. Register in `src/infrastructure/di/modules/workflow.di.ts` and aggregate in `Container.ts`.
    4. Create `tests/unit/workflow/WorkflowReturnInvalidation.test.ts`:
       - Test: forward transition does not invalidate submissions or documents.
       - Test: backward transition (e.g. UnitVerification -> Drafting) resets checklist submissions to PENDING and document status to DRAFT.
       - Test: polymorphic execution across Land Schedule, Compensation Payroll, and Form-I Claims.
  </action>
  <verify>npx vitest run tests/unit/workflow/WorkflowReturnInvalidation.test.ts && npx tsc --noEmit</verify>
  <done>Workflow return transitions cleanly invalidate downstream checklist submissions and document instances across checkable entity types; tests pass.</done>
</task>

</tasks>
