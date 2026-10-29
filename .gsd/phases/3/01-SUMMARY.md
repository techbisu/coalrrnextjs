# Phase 3 Plan 1 (Wave 1) Summary: Document Lifecycle & PDF Pipeline Gate

## Overview
Harden the integration between Document Engine and Checklist Service by:
1. Enforcing that mandatory generated documents participate strictly in checklist stage satisfaction without string filtering exclusions (K14).
2. Requiring full PDF pipeline completion (`pdf_status === 'COMPLETED'` and valid `pdf_file_id`) before completing the document `GENERATE` step and auto-completing submissions (D5, K15).
3. Implementing bi-directional lifecycle synchronization so that voiding, deleting, or requesting revision on document instances synchronizes back to checklist submissions (D1).

## Tasks Completed

| Task | Name | Commit | Files Touched |
|------|------|--------|---------------|
| 1 | Enforce mandatory generated document evaluation in stage satisfaction (K14) | `af0441c` | `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`, `tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts`, plus build compilation fixes in `PrismaClaimRepository.ts`, `PrismaPayrollsRepository.ts`, `SubmitClaimUseCase.ts` |
| 2 | Harden GeneratedDocumentChecklistAdapter with PDF pipeline completion gate (D5, K15) | `6efb8fa` | `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`, `tests/unit/core/checklist/GeneratedDocumentChecklistAdapter.test.ts` |
| 3 | Implement bi-directional lifecycle synchronization for voided, deleted, and revised documents (D1) | `3bef9d9` | `src/modules/document-engine/domain/IDocumentInstanceRepository.ts`, `src/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository.ts`, `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`, `src/core/jobs/handlers/processDomainEvent.job.ts`, `src/core/events/event-registry.ts`, `src/infrastructure/di/modules/core.di.ts`, `src/infrastructure/persistence/repositories/PrismaChecklistRepository.ts`, `tests/unit/core/checklist/DocumentChecklistLifecycleSync.test.ts`, `tests/unit/core/checklist/GeneratedDocumentChecklistAdapter.test.ts` |

## Key Changes

1. **Mandatory Generated Document Participation in Stage Satisfaction (K14)**
   - In `UpdateChecklistSubmissionUseCase.ts`, eliminated the string exclusion filter `item.type !== 'generated_document' && item.type !== 'GENERATED_DOCUMENT'` when evaluating mandatory stage requirements.
   - All mandatory checklist items within the active stage—including generated documents—must be satisfied before `isStageSatisfied` evaluates to `true` and `CHECKLIST_STAGE_SATISFIED` event is published.

2. **PDF Pipeline Completion Gate (D5, K15)**
   - In `GeneratedDocumentChecklistAdapter.ts`, refactored `isDocGenerated` to evaluate `Boolean(instance && instance.generated_docx_path && isPdfCompleted)` where `isPdfCompleted = Boolean(instance && instance.pdf_file_id && instance.pdf_status === 'COMPLETED')`.
   - When a docx exists but PDF rendering is in progress, the `GENERATE` step is marked `IN_PROGRESS` and overall item status is `in_progress`.
   - If PDF generation failed, the `GENERATE` step remains `PENDING`.
   - Step is marked `COMPLETED` and auto-completion triggers only when docx exists and completed PDF file id is present.

3. **Bi-directional Document Lifecycle Synchronization (D1)**
   - Added `voidInstance` and `deleteDraft` methods to `IDocumentInstanceRepository` and implemented them in `PrismaDocumentInstanceRepository`.
   - `voidInstance` marks `document_instance.status = 'VOIDED'`, invalidates signatures, and emits outbox event `DOCUMENT_VOIDED`.
   - `deleteDraft` asserts draft/pending status, deletes the instance, and emits `DOCUMENT_DELETED`.
   - Implemented `syncDocumentLifecycleToChecklist` in `GeneratedDocumentChecklistAdapter`:
     - Resets checklist submission to `PENDING`, clears `document_id`, and sets `voidedAt` when an instance is voided or deleted.
     - Updates checklist submission to `REJECTED` and appends revision comments when revision is requested (`DOCUMENT_REVISION_REQUESTED`).
   - Wired `DOCUMENT_VOIDED`, `DOCUMENT_DELETED`, and `DOCUMENT_REVISION_REQUESTED` domain events in `processDomainEvent.job.ts`.

## Verification Evidence

1. **Unit Tests Passing (24/24 tests)**:
   ```
   RUN v3.2.7 D:/coalrrnextjs

   ✓ tests/unit/core/checklist/GeneratedDocumentChecklistAdapter.test.ts (5 tests)
   ✓ tests/unit/core/checklist/DocumentChecklistLifecycleSync.test.ts (8 tests)
   ✓ tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts (11 tests)

   Test Files  3 passed (3)
        Tests  24 passed (24)
   ```

2. **TypeScript Compilation Clean**:
   `npx tsc --noEmit` passed with exit code 0 and zero errors across the entire repository.

## Deviations & In-Scope Bug Fixes

- Resolved misplaced braces and method declarations in `src/infrastructure/persistence/repositories/PrismaClaimRepository.ts` that were causing syntax errors during typechecking.
- Fixed return type mapping in `src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts` where nullable `state` required fallback.
- Restored missing `src/application/use-cases/proposal/LockPlotScheduleUseCase.ts` file needed for proposal DI compilation.
- Fixed `document_id` clearing in `PrismaChecklistRepository.upsertSubmission` where nullish coalescing `??` prevented resetting `document_id` to `null`.

