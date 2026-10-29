---
phase: 3
plan: 1
wave: 1
gap_closure: false
depends_on: []
files_modified:
  - src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
  - src/core/checklist/usecases/GetChecklistStatusUseCase.ts
  - src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
  - src/core/jobs/handlers/processDomainEvent.job.ts
  - src/modules/document-engine/domain/IDocumentInstanceRepository.ts
  - src/infrastructure/persistence/repositories/PrismaDocumentInstanceRepository.ts
  - tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts
  - tests/unit/core/checklist/GeneratedDocumentChecklistAdapter.test.ts
  - tests/unit/core/checklist/DocumentChecklistLifecycleSync.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Checklist stage satisfaction strictly evaluates mandatory generated document rules without exclusions (K14)."
    - "GeneratedDocumentChecklistAdapter requires both generated_docx_path and completed pdf_file_id with pdf_status === 'COMPLETED' before marking GENERATE step complete (D5)."
    - "Document instance state transitions (DRAFT, COMPLETED, VOIDED, REVISION_REQUESTED) propagate bi-directionally to checklist submission statuses (D1, K15)."
  artifacts:
    - "src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts removes item.type !== 'generated_document' exclusion"
    - "src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts verifies pdf_status === 'COMPLETED' and pdf_file_id"
    - "src/core/jobs/handlers/processDomainEvent.job.ts handles DOCUMENT_VOIDED, DOCUMENT_DELETED, and DOCUMENT_REVISION_REQUESTED events"
    - "tests/unit/core/checklist/GeneratedDocumentChecklistAdapter.test.ts verifies PDF pipeline completion gating"
    - "tests/unit/core/checklist/DocumentChecklistLifecycleSync.test.ts verifies bi-directional document lifecycle synchronization"
  key_links:
    - "UpdateChecklistSubmissionUseCase evaluates all stage mandatory items including generated documents before publishing CHECKLIST_STAGE_SATISFIED"
    - "GeneratedDocumentChecklistAdapter queries pdf_file_id and pdf_status to enforce PDF conversion completion"
    - "processDomainEvent.job.ts triggers checklist submission status updates when document instances are voided or revised"
---

# Plan 3.1: Document Lifecycle & PDF Pipeline Gate

<objective>
Harden the connection between the Document Engine and Checklist Service by ensuring generated documents are evaluated as first-class mandatory checklist requirements (K14), requiring PDF conversion completion (`pdf_status === 'COMPLETED'` and `pdf_file_id` presence) before marking document generation steps complete (D5), and establishing bi-directional status synchronization when document instances are voided, deleted, or marked for revision (D1, K15).

Purpose: Eliminates workflow stage bypasses where incomplete or converting documents satisfy checklists prematurely, ensuring full evidentiary integrity before process progression.
Output: Hardened stage satisfaction evaluation, strict PDF pipeline completion adapter gate, and bi-directional lifecycle synchronization handlers.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- AGENTS.md
- src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
- src/core/checklist/usecases/GetChecklistStatusUseCase.ts
- src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
- src/modules/document-engine/domain/IDocumentInstanceRepository.ts
- src/infrastructure/persistence/repositories/PrismaDocumentInstanceRepository.ts
- src/core/jobs/handlers/processDomainEvent.job.ts
- tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts
</context>

<tasks>

<task type="auto">
  <name>Enforce mandatory generated document evaluation in stage satisfaction (K14)</name>
  <files>
    src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
    src/core/checklist/usecases/GetChecklistStatusUseCase.ts
    tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts
  </files>
  <action>
    Enforce that generated documents participate fully in checklist stage satisfaction without exclusions:
    1. In `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`:
       - Remove the exclusion on lines 167-169:
         `item.isMandatory && item.type !== 'generated_document' && item.type !== 'GENERATED_DOCUMENT'`
       - Replace with:
         `item.isMandatory`
         Ensuring that all mandatory checklist items in the current stage, including `generated_document` items, must be satisfied (`item.isSatisfied === true`) before `isStageSatisfied` is marked true.
       - Ensure `CHECKLIST_STAGE_SATISFIED` event is dispatched ONLY when all mandatory stage items (user inputs, file uploads, AND generated documents) are fully satisfied.
    2. In `src/core/checklist/usecases/GetChecklistStatusUseCase.ts`:
       - Confirm that when `docResult.status !== 'complete'`, `vIsSatisfied` is false for generated document rules, correctly incrementing `currentStageMandatoryUnsatisfied` and `cumulativeMandatoryUnsatisfied`.
    3. In `tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts`:
       - Add test cases verifying that if a stage contains an unsatisfied mandatory generated document, `isStageSatisfied` remains false and `CHECKLIST_STAGE_SATISFIED` is NOT published.
       - Verify that once the mandatory generated document becomes satisfied, submitting the remaining item triggers `CHECKLIST_STAGE_SATISFIED`.

    AVOID: Re-introducing special-case string filters that bypass generated document requirements during stage evaluation.
    USE: Universal mandatory rule evaluation across all checklist item types.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts && npx tsc --noEmit</verify>
  <done>Generated document rules participate in stage satisfaction without exclusion; tests pass; TypeScript compiles cleanly.</done>
</task>

<task type="auto">
  <name>Harden GeneratedDocumentChecklistAdapter with PDF pipeline completion gate (D5, K15)</name>
  <files>
    src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
    tests/unit/core/checklist/GeneratedDocumentChecklistAdapter.test.ts
  </files>
  <action>
    Harden `GeneratedDocumentChecklistAdapter` to require full PDF conversion completion before completing the GENERATE step:
    1. In `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`:
       - Refactor `isDocGenerated` (line 129):
         Change from `const isDocGenerated = Boolean(instance && instance.generated_docx_path)`
         To:
         ```ts
         const isPdfCompleted = Boolean(instance && instance.pdf_file_id && instance.pdf_status === 'COMPLETED')
         const isDocGenerated = Boolean(instance && instance.generated_docx_path && isPdfCompleted)
         ```
       - Update the `GENERATE` step evaluation in the step loop:
         - If `instance?.generated_docx_path` exists but `!isPdfCompleted`:
           - If `instance?.pdf_status === 'FAILED'`, set step status to `'PENDING'` with error detail.
           - Otherwise, set step status to `'IN_PROGRESS'` (indicating PDF rendering in background).
         - Mark `GENERATE` step `'COMPLETED'` only when both docx and completed PDF exist.
       - Ensure `generatedDocInfo.status` accurately reflects:
         - `'PENDING'` if no instance or no docx
         - `'DRAFT'` if docx generated but PDF conversion is pending/in-progress or signatures are pending
         - `'COMPLETED'` only when docx, completed PDF, and all configured steps (signatures, form data, review) are satisfied.
       - Map checklist status accordingly (K15): `DRAFT` -> `'in_progress'`, `COMPLETED` -> `'complete'`, `PENDING` -> `'pending'`.
    2. Create `tests/unit/core/checklist/GeneratedDocumentChecklistAdapter.test.ts`:
       - Test: instance with docx but no `pdf_file_id` results in GENERATE step `IN_PROGRESS` and overall item `in_progress`.
       - Test: instance with docx and `pdf_status === 'GENERATING'` results in GENERATE step `IN_PROGRESS`.
       - Test: instance with docx and `pdf_status === 'COMPLETED'` and valid `pdf_file_id` completes GENERATE step.
       - Test: auto-complete submission triggers only when all steps including completed PDF are satisfied.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/GeneratedDocumentChecklistAdapter.test.ts && npx tsc --noEmit</verify>
  <done>GeneratedDocumentChecklistAdapter gates GENERATE step on PDF completion; unit tests pass with 100% compliance.</done>
</task>

<task type="auto">
  <name>Implement bi-directional lifecycle synchronization for voided, deleted, and revised documents (D1)</name>
  <files>
    src/modules/document-engine/domain/IDocumentInstanceRepository.ts
    src/infrastructure/persistence/repositories/PrismaDocumentInstanceRepository.ts
    src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
    src/core/jobs/handlers/processDomainEvent.job.ts
    tests/unit/core/checklist/DocumentChecklistLifecycleSync.test.ts
  </files>
  <action>
    Establish bi-directional status synchronization between Document Engine instances and Checklist Submissions:
    1. In `src/modules/document-engine/domain/IDocumentInstanceRepository.ts`:
       - Add method `voidInstance(instanceId: string, reason: string, actorId: string): Promise<document_instance>`.
       - Add method `deleteDraft(instanceId: string, actorId: string): Promise<void>`.
    2. In `src/infrastructure/persistence/repositories/PrismaDocumentInstanceRepository.ts`:
       - Implement `voidInstance`: updates `document_instance.status = 'VOIDED'`, invalidates signatures, and records outbox event `DOCUMENT_VOIDED`.
       - Implement `deleteDraft`: verifies instance is in `DRAFT` or `PENDING` status, removes or marks deleted, and records outbox event `DOCUMENT_DELETED`.
    3. In `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`:
       - Implement `syncDocumentLifecycleToChecklist(event: { instanceId: string; templateCode: string; applicationId: string; action: 'VOIDED' | 'DELETED' | 'REVISION_REQUESTED'; reason?: string })`:
         - Query existing submission by `checkable_id = applicationId` and matching rule or `user_input.documentInstanceId = instanceId`.
         - On `REVISION_REQUESTED`: update submission status to `'REJECTED'` and append revision comments.
         - On `VOIDED` or `DELETED`: reset submission status to `'PENDING'`, clear `document_id`, and update `user_input.voidedAt`.
    4. In `src/core/jobs/handlers/processDomainEvent.job.ts`:
       - Register handlers for `DOCUMENT_VOIDED`, `DOCUMENT_DELETED`, `DOCUMENT_REVISION_REQUESTED` invoking `syncDocumentLifecycleToChecklist`.
    5. In `tests/unit/core/checklist/DocumentChecklistLifecycleSync.test.ts`:
       - Test: voiding an instance resets the checklist submission to PENDING.
       - Test: requesting revision marks the checklist submission REJECTED.
       - Test: deleting draft cleans up checklist submission pointer.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/DocumentChecklistLifecycleSync.test.ts && npx tsc --noEmit</verify>
  <done>Document instance lifecycle changes synchronously reflect in checklist submissions; outbox handlers wired; tests pass.</done>
</task>

</tasks>
