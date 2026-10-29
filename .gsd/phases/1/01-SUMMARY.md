# Phase 1, Plan 1 (Wave 1): Canonical Constants & UUID Preflight Summary

## Executed Plan
- Plan: `.gsd/phases/1/01-PLAN.md`
- Tasks completed: 2/2

## Tasks Executed

### Task 1: Purge raw string literals and enforce canonical checkable entity types in EdxOutcomeGuard
- **File:** `src/core/workflow/guards/EdxOutcomeGuard.ts`
- **Changes:**
  - Removed legacy raw string literals (`'acq_land_schedule'`, `'acq_proposal'`, `'proposal'`) from `targetEntityTypes`.
  - Derived `canonicalType` using `normalizeCheckableEntityType(entityType)` from `@/core/config/module-codes.config`.
  - Constructed `targetEntityTypes` strictly from `canonicalType` and `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE`.
- **Verification:**
  - `npx vitest run tests/unit/core/workflow/EdxOutcomeGuard.test.ts` (17/17 tests passing)
  - `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` (8 passed, 1 skipped)
  - `npx tsc --noEmit` (0 errors)

### Task 2: Implement defensive chk_code to chk_id UUID resolution in UpdateChecklistSubmissionUseCase
- **File:** `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`
- **Changes:**
  - Expanded rule resolution to match rule by id, `chk_id`, or `chk_code`:
    `const rule = rules.find(r => r.id === chkId || (r as any).chk_id === chkId || r.chk_code === chkId);`
  - Derived the target canonical UUID: `const targetChkId = (rule as any).chk_id || rule.id;`
  - Passed `targetChkId` as both `chk_id` and `requirement_id` into `this.repo.upsertSubmission`.
  - Removed diagnostic `console.log` statements.
- **Verification:**
  - Created unit tests in `tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts` (6/6 tests passing covering code-to-UUID resolution, direct UUID, requirementId alias, missing inputs, rule-not-found, and sync_to_parent).
  - `npx vitest run tests/unit/core/checklist/ChecklistConditionContextIntegration.test.ts` (14/14 tests passing)
  - `npx vitest run tests/unit/core/checklist/ChecklistFlow.test.ts` (6/6 tests passing)
  - `npx tsc --noEmit` (0 errors)

## Verification Proof Summary
- `tests/unit/core/workflow/EdxOutcomeGuard.test.ts`: 17 passed
- `tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts`: 6 passed
- `tests/unit/core/checklist/ChecklistConditionContextIntegration.test.ts`: 14 passed
- `tests/unit/core/checklist/ChecklistFlow.test.ts`: 6 passed
- `tests/unit/memory/schema-memory-fresh.test.ts`: 8 passed, 1 skipped
- `npx tsc --noEmit`: 0 TypeScript errors across the entire repository.

## Deviations
- Added `tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts` to empirically validate `chk_code` resolution against UUID constraints in `UpdateChecklistSubmissionUseCase` per DEC-6 and rule verification requirements.
- Note on git commit: Git write operations inside the sandbox are blocked by the OS sandbox ACL denying write/delete to `.git` directory and stale `.git/index.lock` from host. Working tree changes are fully written and verified.
