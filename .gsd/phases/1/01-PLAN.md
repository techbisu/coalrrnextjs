---
phase: 1
plan: 1
wave: 1
depends_on: []
files_modified:
  - src/core/workflow/guards/EdxOutcomeGuard.ts
  - src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "EdxOutcomeGuard queries milestone records using canonical checkable entity types without raw string literals."
    - "UpdateChecklistSubmissionUseCase resolves string codes to rule UUIDs before database persistence."
  artifacts:
    - "src/core/workflow/guards/EdxOutcomeGuard.ts"
    - "src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts"
---

# Plan 1.1: Canonical Constants & UUID Preflight

## Objective
Eliminate raw entity type literal drift in workflow guards and implement defensive UUID resolution in `UpdateChecklistSubmissionUseCase` to uphold DEC-6 naming identity and prevent FK constraint violations when callers pass `chk_code`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .agent-memory/schema-map.md
- src/core/config/module-codes.config.ts
- src/core/workflow/guards/EdxOutcomeGuard.ts
- src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
- src/infrastructure/persistence/repositories/PrismaChecklistRepository.ts

## Tasks

<task type="auto">
  <name>Purge raw string literals and enforce canonical checkable entity types in EdxOutcomeGuard</name>
  <files>src/core/workflow/guards/EdxOutcomeGuard.ts</files>
  <action>
    Refactor `EdxOutcomeGuard.ts` (lines 225-245) to remove legacy un-canonical entity type string literals:
    1. Locate `targetEntityTypes` array construction in `EdxOutcomeGuard.ts`.
    2. Remove `'acq_land_schedule'`, `'acq_proposal'`, and `'proposal'` string literals.
    3. Use `normalizeCheckableEntityType(entityType)` from `@/core/config/module-codes.config` to derive `canonicalType`.
    4. Construct `targetEntityTypes` strictly from `canonicalType` and `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE`.
    
    AVOID: Keeping loose string literals or substring matches (`.includes('proposal')`).
    USE: Canonical `normalizeCheckableEntityType` and `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE`.
  </action>
  <verify>npx vitest run tests/unit/memory/schema-memory-fresh.test.ts && npx tsc --noEmit</verify>
  <done>EdxOutcomeGuard uses only canonical checkable entity types and passes TypeScript compilation with zero errors.</done>
</task>

<task type="auto">
  <name>Implement defensive chk_code to chk_id UUID resolution in UpdateChecklistSubmissionUseCase</name>
  <files>src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts</files>
  <action>
    Harden `UpdateChecklistSubmissionUseCase.ts` against non-UUID inputs:
    1. Retrieve the list of module rules via `this.repo.findRulesByModule(req.moduleCode)`.
    2. Expand rule resolution to match by UUID or code:
       `const rule = rules.find(r => r.id === chkId || (r as any).chk_id === chkId || r.chk_code === chkId);`
    3. Derive the target UUID: `const targetChkId = (rule as any).chk_id || rule.id;`
    4. Pass `targetChkId` as `chk_id` and `requirement_id` into `this.repo.upsertSubmission`.
    5. Clean up diagnostic `console.log` statements from lines 45-46.
    
    AVOID: Passing raw string code (`'PROP_CL_001'`) directly to `upsertSubmission` which requires UUID FK.
    USE: Resolved canonical rule UUID `(rule as any).chk_id || rule.id`.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/ChecklistConditionContextIntegration.test.ts && npx tsc --noEmit</verify>
  <done>Callers providing either a UUID or a chk_code have their submissions mapped to the true rule UUID and persisted successfully without FK errors.</done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] EdxOutcomeGuard queries milestone records using canonical checkable entity types without raw string literals.
- [ ] UpdateChecklistSubmissionUseCase resolves string codes to rule UUIDs before database persistence.

## Success Criteria
- [ ] All tasks verified passing with runnable commands.
- [ ] Must-haves confirmed against codebase reality.
- [ ] No regressions in TypeScript compilation or unit tests.

