# Phase 3 Plan 2 (Wave 2) Summary: Multi-Target Context & Dynamic Signature Rules

## Overview
Hardened multi-target context isolation, workflow state signature matching, and dynamic document form validation:
1. Propagated multi-target `contextId` through document instances and checklist submissions (`respondent_context: { context_id, contextId }`) for multi-colliery Form-VII dockets (D2).
2. Refactored `DocumentSignatureRequirementResolver` to eliminate heuristic `STATE_ALIASES` in favor of exact canonical `state_code` matching aligned with `public.workflow_states` per DEC-21 (D3).
3. Created `src/shared/schemas/dynamic-form.schema.ts` and refactored `SaveDocumentFormUseCase` to construct dynamic Zod schemas from `document_template_field` at runtime, run `.safeParse()`, loudly reject invalid inputs using translation keys, and invalidate signatures on mutation per BR-27 and `validation.md` (D4).

## Tasks Completed

| Task | Name | Commit | Files Touched |
|------|------|--------|---------------|
| 1 | Propagate multi-target contextId through document instances and checklist submissions (D2) | `4803242` | `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`, `src/modules/document-engine/application/use-cases/GetDocumentInstancesUseCase.ts`, `src/shared/schemas/document-instance.schema.ts`, `src/app/api/document-engine/instances/route.ts`, `tests/unit/core/checklist/MultiTargetContextAdapter.test.ts` |
| 2 | Refactor DocumentSignatureRequirementResolver to exact canonical state_code matching (D3) | `c8d2e84` | `src/core/document-requirement/DocumentSignatureRequirementResolver.ts`, `tests/unit/core/document-requirement/DocumentSignatureRequirementResolver.test.ts` |
| 3 | Implement dynamic Zod schema validation in SaveDocumentFormUseCase (D4) | `9b20063` | `src/shared/schemas/dynamic-form.schema.ts`, `src/modules/document-engine/application/use-cases/SaveDocumentFormUseCase.ts`, `src/modules/document-engine/application/utils/validation.ts`, `tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts`, `tests/unit/core/document-requirement/DocumentSignatureRequirementResolver.test.ts` |

## Key Changes

1. **Multi-Target Context Isolation (D2)**
   - In `GeneratedDocumentChecklistAdapter.ts`, auto-completing submissions preserves `contextId` in `respondent_context: contextId ? { context_id: contextId, contextId } : undefined` and embeds `contextId` in returned `generatedDocInfo`.
   - In `GetDocumentInstancesUseCase.ts`, added `contextId` to `GetDocumentInstancesDTO` and `DocumentInstanceSummaryDTO`, filtering document instances strictly by `inst.context_id === contextId.trim()`.
   - In `document-instance.schema.ts` and `src/app/api/document-engine/instances/route.ts`, added optional `context_id` query param support and forwarded it to the use case.
   - Verified that multi-colliery adjacent mine dockets (e.g. MINE-01 and MINE-02) maintain isolated document instances and submissions for the same proposal.

2. **Exact Canonical State Code Matching (D3, DEC-21)**
   - Deleted the fuzzy `STATE_ALIASES` dictionary in `DocumentSignatureRequirementResolver.ts`.
   - Enforced that a signature requirement applies only if `rule.workflow_state === null` (universal) or `rule.workflow_state.trim().toLowerCase() === currentState.trim().toLowerCase()` (exact canonical match).
   - Upgraded mode-affinity ranking with `CANONICAL_MODE_PREFIXES` (`cba_`, `dp_`, `rfctlarr_`, `poss_`, `comp_payroll_`, `rnr_payroll_`), cleanly breaking ties by `display_order`.
   - Verified that fuzzy alias leakage (e.g., `'drafting'` activating `'CBA_UNIT_VERIFICATION'`) is eliminated.

3. **Dynamic Form Runtime Schema Validation (D4, BR-27, validation.md)**
   - Created `src/shared/schemas/dynamic-form.schema.ts` exporting `buildDynamicFormSchema` and `evaluateConditions`.
   - Replaced legacy schema creation with runtime zod schema built from `document_template_field` definitions (`text`, `textarea`, `number`, `select`, `date`, `checkbox`, `file`).
   - Integrated conditional field visibility (`show_if`): unfulfilled conditions dynamically mark fields optional; fulfilled conditions enforce mandatory constraints if `is_required === true`.
   - Errors are formatted strictly with i18n translation keys: `'validation.required'`, `'validation.invalid_number'`, `'validation.invalid_date'`, `'validation.file_required'`.
   - In `SaveDocumentFormUseCase.ts`, validation errors immediately halt execution and return a descriptive `Fail(...)`.
   - Content mutations invalidate prior digital attestations (`signature_data_json = []`), revert status to `'DRAFT'`, and flag `pdf_status = 'STALE'` per BR-27.

## Verification Evidence

1. **Unit Tests Passing (16/16 tests across 3 test suites)**:
   ```
   RUN v3.2.7 D:/coalrrnextjs

   ✓ tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts (7 tests)
   ✓ tests/unit/core/document-requirement/DocumentSignatureRequirementResolver.test.ts (6 tests)
   ✓ tests/unit/core/checklist/MultiTargetContextAdapter.test.ts (3 tests)

   Test Files  3 passed (3)
        Tests  16 passed (16)
     Duration  10.90s
   ```

2. **TypeScript Compilation Clean**:
   `npx tsc --noEmit` exited with code 0 and zero compilation errors across the entire codebase.

## Deviations & In-Scope Bug Fixes

- Fixed Zod issues extraction in `SaveDocumentFormUseCase.ts` to access `parseResult.error.issues || parseResult.error.errors` preventing `TypeError: Cannot read properties of undefined (reading 'map')`.
- Fixed optional field handling in `buildDynamicFormSchema` for `number` and `date` types to ensure `.optional().nullable()` is chained onto the zod schema when not effectively required, preventing false negative validation on omitted optional fields.
- Corrected mock typings in `DocumentSignatureRequirementResolver.test.ts` and `SaveDocumentFormUseCase.test.ts` to match `IDocumentTemplateRepository` and `IDocumentInstanceRepository` contracts.

