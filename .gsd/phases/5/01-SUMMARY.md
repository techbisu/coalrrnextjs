# Phase 5 Plan 01 Summary: Immutable Audit Activity Logging & Cryptographic Seals (K19, K20, BR-23)

## Objective
Implement immutable audit activity logging across all checklist operations and workflow transitions (K19), and enforce cryptographic tamper evidence via deterministic SHA-256 submission hashes paired with statutory organization scope validation (K20, BR-23).

## Tasks Completed

| Task | Name | Status | Commits |
|---|---|---|---|
| 1 | Audit Activity Logging & Workflow Routing Snapshot Integration (K19) | Completed | `4cac492` |
| 2 | Deterministic Submission Hash & Statutory User Scope Validation (K20, BR-23) | Completed | `39bfdba` |

## Key Changes & Implementations

1. **ChecklistIntegrityService (`src/core/checklist/services/ChecklistIntegrityService.ts`)**:
   - Implemented `canonicalize` recursive sorting of JSON keys lexicographically, ignoring self-referencing `submission_hash` / `submissionHash` keys.
   - Implemented `computeSubmissionHash`: computes a deterministic 64-character SHA-256 hex digest over canonicalized payload (`chkId`, `checkableType`, `checkableId`, `documentId`, `userInput`, `respondentContext`, `entryBy`, `timestamp`).
   - Implemented `verifySubmissionHash`: constant-time verification using `crypto.timingSafeEqual` against embedded or top-level hashes, detecting modifications to `userInput`, `documentId`, or actor credentials.

2. **Compliance Snapshot Integration in Workflow Transitions (`src/core/workflow/TaskWorkflowEngine.ts`)**:
   - Updated `transitionPhase()`: after evaluating phase gates and updating `process_instance`, queries checklist status using `checklistFullySatisfiedGuard.getStatusService()`.
   - Extracts structured compliance snapshot (`stage_code`, `target_stage`, `applicable_mandatory_items`, `satisfied_mandatory_items`, `missing_items`, `evaluated_at`).
   - Persists or updates `public.workflow_routing_action` row for this phase transition with `route_snapshot: { ...(existingSnapshot || {}), checklist_snapshot: snapshot }`.
   - Dispatches `Audit.logCustomAction({ activity: 'CHECKLIST_PHASE_TRANSITION_SNAPSHOT', ... })`.

3. **Checklist Submission Hashing, BR-23 Scope Gate & Audit Logging (`src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`)**:
   - Enforced statutory organization scope gate (BR-23): checks caller user's active organization scope via `db.user_org_scope` and `UserScopeService.buildEffectiveScope(scopes)`. Rejects out-of-scope non-privileged users with `"Forbidden: entity is outside user's organization scope (BR-23)"`, while granting bypass to privileged callers holding `*`.
   - Embedded deterministic SHA-256 hash into `user_input.submission_hash` and `submissionHash`.
   - Dispatches structured audit logs:
     - `CHECKLIST_SUBMITTED` for child entity submission.
     - `CHECKLIST_SUBMITTED` for parent entity inheritance (`isInherited: true`, `parentType`, `parentId`).

4. **Generated Document Checklist Adapter Seals & Lifecycle Audit (`src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`)**:
   - On auto-complete in `resolveStatusWithContext`: computes deterministic SHA-256 submission hash and logs `Audit.logCustomAction({ activity: 'CHECKLIST_AUTO_COMPLETED', ... })`.
   - On lifecycle reset in `syncDocumentLifecycleToChecklist` (VOIDED/DELETED): logs `Audit.logCustomAction({ activity: 'CHECKLIST_RESET_PENDING', ... })`.

5. **Guard & Audit Service Enhancements**:
   - `src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts`: Exposed `getStatusService()` as a public method for engine consumption.
   - `src/core/audit/services/AuditService.ts`: Extended `logCustomAction` options signature to support `metadata` and pass-through fields without TS duplication errors.

## Verification & Proof

- **Unit Tests (`tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts`)**:
  - `ChecklistIntegrityService`: 100% passed (deterministic hash generation regardless of key ordering, circular hash exclusion, tamper detection on field or document changes).
  - `UpdateChecklistSubmissionUseCase`: 100% passed (`CHECKLIST_SUBMITTED` structured audit emission, inherited submission audit emission, BR-23 scope enforcement rejecting out-of-scope and accepting in-scope/privileged users).
  - `GeneratedDocumentChecklistAdapter`: 100% passed (`CHECKLIST_AUTO_COMPLETED` audit emission and `CHECKLIST_RESET_PENDING` on lifecycle void/deletion).
  - `TaskWorkflowEngine`: 100% passed (persists `checklist_snapshot` into `workflow_routing_action.route_snapshot` and emits `CHECKLIST_PHASE_TRANSITION_SNAPSHOT`).
- **Regression Suite (`tests/unit/core/checklist/`)**: 14 test files, 155 tests passed (0 failures).
- **TypeScript Check (`npx tsc --noEmit`)**: 0 errors.

## Files Touched
- `src/core/workflow/TaskWorkflowEngine.ts`
- `src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts`
- `src/core/checklist/services/ChecklistIntegrityService.ts` (created)
- `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`
- `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`
- `src/core/audit/services/AuditService.ts`
- `tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts` (created)
- `tests/unit/core/checklist/BidirectionalInheritance.test.ts`

