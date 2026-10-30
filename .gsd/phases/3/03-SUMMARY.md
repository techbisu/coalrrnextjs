# Phase 3 Plan 3 (Wave 3) Summary: Tamper Fingerprinting, Review Ceremony, & Dossier Seals

## Overview
Implemented tamper-evident evidentiary protections, review ceremony rejection synchronization, and backward workflow return invalidation across the Document Engine and Checklist Service:
1. Enforced file upload virus scan validation (`file.virus_scan_status === 'clean'`) before checklist submissions are accepted in `UpdateChecklistSubmissionUseCase.ts` (K17).
2. Enforced SHA-256 fingerprint verification (matching `DocumentFingerprintService.computeFingerprint`) before generated document checklist items can be satisfied (D6, D8) and gated submission auto-completion behind apex dossier seal clearance (`sealDossierUseCase.assertMutationAllowed`) per DEC-9/CR4 in `GeneratedDocumentChecklistAdapter.ts` (K18).
3. Synchronized document review rejection ceremonies in `ReviewDocumentInstanceUseCase.ts` directly to checklist submissions (`checklist_submission.status = 'REJECTED'`) preserving rejection reason, reviewer details, and timestamp, emitting `DOCUMENT_REVISION_REQUESTED` outbox events with SSE and DEC-2 before/after audit tracking in `processDomainEvent.job.ts` (D7).
4. Created `WorkflowReturnInvalidationService.ts` and integrated into `TaskWorkflowEngine.ts` to invalidate downstream generated documents and checklist proofs during backward workflow transitions across all checkable entity types (D9, K16).

## Tasks Completed

| Task | Name | Status | Files Touched |
|------|------|--------|---------------|
| 1 | Enforce virus scan validation, SHA-256 tamper fingerprinting, and dossier seal coordination (D6, D8, K17, K18) | Complete | `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`, `src/core/checklist/interfaces/IChecklistRepository.ts`, `src/infrastructure/persistence/repositories/PrismaChecklistRepository.ts`, `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`, `tests/unit/core/checklist/EvidentiaryGatesAndSeals.test.ts` |
| 2 | Link review ceremony rejection directly to checklist submission status (D7) | Complete | `src/modules/document-engine/application/use-cases/ReviewDocumentInstanceUseCase.ts`, `src/core/jobs/handlers/processDomainEvent.job.ts`, `src/infrastructure/di/modules/core.di.ts`, `src/infrastructure/di/modules/document-engine.di.ts`, `tests/unit/modules/document-engine/ReviewDocumentInstanceUseCase.test.ts` |
| 3 | Automate backward transition invalidation of documents and checklist proofs (D9, K16) | Complete | `src/core/workflow/services/WorkflowReturnInvalidationService.ts`, `src/core/workflow/TaskWorkflowEngine.ts`, `src/infrastructure/di/modules/workflow.di.ts`, `tests/unit/workflow/WorkflowReturnInvalidation.test.ts` |

## Key Changes

1. **Virus Scan Gate & Evidentiary Verification (K17, D6, D8, K18)**
   - In `UpdateChecklistSubmissionUseCase.ts`, when `req.documentId` is provided, the use case queries `findFileRecord(req.documentId)` and asserts `file.virus_scan_status === 'clean'`. If status is `'infected'` or `'pending'`, it immediately rejects the submission with the i18n translation key `'validation.virus_scan_pending_or_infected'`.
   - In `GeneratedDocumentChecklistAdapter.ts`, before marking a checklist item as `'COMPLETED'`, the adapter verifies that `instance.pdf_fingerprint` is non-empty and mathematically matches `DocumentFingerprintService.computeFingerprint(...)`. Missing or mismatched fingerprints revert `docStatus` to `'DRAFT'`, mark status as `'in_progress'`, and annotate step details with `'Document Verification (Fingerprint Mismatch)'`.
   - In `GeneratedDocumentChecklistAdapter.ts`, auto-completing submissions queries `this.sealService.assertMutationAllowed(...)`. If an active statutory apex seal is present, auto-complete is rejected without mutating the sealed dossier, preserving CR4.

2. **Review Ceremony Linkage (D7)**
   - In `ReviewDocumentInstanceUseCase.ts`, when `decision === 'REVISION_REQUESTED'`, the use case queries linked checklist submissions across candidate checkable entity types (`ACQ_LAND_SCHEDULE`, `FORM_I_CLAIM`, `EMPLOYMENT_APPLICATION`, `COMPENSATION_PAYROLL`, `project`).
   - The linked submission is updated to `status = 'REJECTED'`, preserving `rejection_reason`, `rejected_by`, and `rejected_at` in `user_input`.
   - In `processDomainEvent.job.ts`, `DOCUMENT_REVISION_REQUESTED` logs before/after transition state in `audit.activity_log` per DEC-2 and broadcasts `CHECKLIST_UPDATED` SSE notifications to real-time client workspaces.

3. **Polymorphic Workflow Return Invalidation (D9, K16)**
   - Created `WorkflowReturnInvalidationService.ts` implementing `handlePhaseTransition(...)`.
   - Identifies backward transitions using `routing_type === 'RETURN'`, `is_return === true`, or `step_order(to_state) < step_order(from_state)`.
   - On backward transitions, resets downstream checklist submissions to `status = 'PENDING'`, clears `document_id`, and sets `invalidated_due_to_return: toPhase`.
   - Reverts generated document instances to `status = 'DRAFT'`, marks `pdf_status = 'STALE'`, and clears downstream digital signatures.
   - Operates polymorphically across all checkable entity types from `CHECKABLE_ENTITY_TYPES` (`ACQ_LAND_SCHEDULE`, `COMPENSATION_PAYROLL`, `EMPLOYMENT_APPLICATION`, `FORM_I_CLAIM`).
   - Integrated into `TaskWorkflowEngine.ts` inside `transitionPhase(...)` and registered in `src/infrastructure/di/modules/workflow.di.ts` and `Container.ts`.

## Verification Evidence

1. **Unit Tests Passing (13/13 tests across 3 test suites)**:
   ```
   RUN v3.2.7 D:/coalrrnextjs

   ✓ tests/unit/modules/document-engine/ReviewDocumentInstanceUseCase.test.ts (3 tests)
   ✓ tests/unit/core/checklist/EvidentiaryGatesAndSeals.test.ts (7 tests)
   ✓ tests/unit/workflow/WorkflowReturnInvalidation.test.ts (3 tests)

   Test Files  3 passed (3)
        Tests  13 passed (13)
     Duration  19.80s
   ```

2. **Database Memory & Schema Integrity Fresh**:
   `tests/unit/memory/schema-memory-fresh.test.ts` passed 100% (8 passed, 1 skipped).

3. **TypeScript Compilation Clean**:
   `npx tsc --noEmit` exited with code 0 and zero compilation errors across the entire codebase.

## Deviations & In-Scope Bug Fixes

- Resolved Vitest dynamic import timeout in `UpdateChecklistSubmissionUseCase.test.ts` by passing `mockGetStatusUseCase` to the constructor, preventing execution stalls caused by deep DI module recursion during unit testing.
- Harmonized `resolverPayloadHash` generation in `GeneratedDocumentChecklistAdapter.ts` to conditionally include fields and tables matching `DocumentFingerprintService.computeResolverPayloadHash` when computing expected SHA-256 fingerprints.
- Exported `checklistRepository` from `core.di.ts` and wired into `ReviewDocumentInstanceUseCase` inside `document-engine.di.ts` for consistent dependency injection.

