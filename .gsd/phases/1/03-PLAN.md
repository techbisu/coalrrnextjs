---
phase: 1
plan: 3
wave: 2
depends_on:
  - "01"
files_modified:
  - db/migrations/M80_normalize_checklist_ast_rules.sql
  - tests/unit/core/checklist/AstRuleConformance.test.ts
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "Migration M80 standardizes legacy show_if rules in master.checklist_requirement_rule into canonical AST grammar."
    - "AstRuleConformance test suite verifies evaluateConditionNode against all supported AST operators and edge cases."
  artifacts:
    - "db/migrations/M80_normalize_checklist_ast_rules.sql"
    - "tests/unit/core/checklist/AstRuleConformance.test.ts"
---

# Plan 1.3: AST Rule Normalization Migration & Conformance

## Objective
Author database migration M80 to normalize non-standard `show_if` AST expressions in `master.checklist_requirement_rule` into canonical `{ op, field, value }` format and establish an automated test suite verifying AST evaluation conformance against `evaluateConditionNode`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- src/core/rules/ConditionEvaluator.ts
- db/migrations/M59_db_purge_and_reconcile_phase2.sql
- db/migrations/M61_resolver_disposition_manual_upload.sql
- tests/unit/core/checklist/ChecklistConditionContextIntegration.test.ts

## Tasks

<task type="auto">
  <name>Author idempotent migration M80 to normalize checklist show_if AST expressions</name>
  <files>db/migrations/M80_normalize_checklist_ast_rules.sql</files>
  <action>
    Author SQL migration `db/migrations/M80_normalize_checklist_ast_rules.sql`:
    1. Structure as a transactional, idempotent migration script (`BEGIN; ... COMMIT;`).
    2. Convert non-standard operators in `master.checklist_requirement_rule`:
       - Transform `{ "operator": "is_null" }` into `{ "field": ..., "op": "eq", "value": null }`.
       - Transform `{ "operator": "is_not_null" }` into `{ "field": ..., "op": "neq", "value": null }`.
       - Transform `{ "operator": "greater_than" }` into `{ "field": ..., "op": "gt", "value": ... }`.
       - Transform legacy JsonLogic `{ "eq": [{ "var": "acq_mode_id" }, 2] }` into `{ "field": "acq_mode_id", "op": "eq", "value": 2 }`.
       - Transform flat arrays like `{ "acq_mode_id": [1, 2, 6] }` into `{ "field": "acq_mode_id", "op": "in", "value": [1, 2, 6] }`.
    3. Include a post-migration verification `DO $$ ... $$` block checking that zero rules in `master.checklist_requirement_rule` contain legacy keys `operator` or JsonLogic arrays.
    
    AVOID: Running `prisma migrate dev` automatically (per SQL delivery preference in AGENTS.md).
    USE: Idempotent SQL scripts with safe UPDATE and assertion blocks for manual review.
  </action>
  <verify>npx vitest run tests/unit/migrations/migration-status-gate.test.ts</verify>
  <done>M80_normalize_checklist_ast_rules.sql is authored and ready for DBA review, converting 100% of non-standard rules to canonical AST.</done>
</task>

<task type="auto">
  <name>Author AST rule conformance unit test suite in AstRuleConformance.test.ts</name>
  <files>tests/unit/core/checklist/AstRuleConformance.test.ts</files>
  <action>
    Create test suite `tests/unit/core/checklist/AstRuleConformance.test.ts`:
    1. Import `evaluateConditionNode` from `@/core/rules/ConditionEvaluator`.
    2. Cover all AST operators:
       - Equality and inequality (`eq`, `neq`) with type coercion (numeric string `"1"` vs number `1`).
       - Array containment (`in`, `notin`).
       - Numeric comparisons (`gt`, `gte`, `lt`, `lte`).
       - Logical combinations (`and`, `or`) with nested children.
       - Handling of `null`, `undefined`, and missing context fields.
    3. Test real checklist rule payloads from the acquisition, PAF, and payroll regimes to prove compatibility.
    
    AVOID: Writing loose assertions that only test happy path cases without negative conditions.
    USE: Parameterized tests with expected positive and negative outcomes.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/AstRuleConformance.test.ts</verify>
  <done>AstRuleConformance.test.ts executes and passes with 100% coverage of AST rule evaluation operators.</done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] Migration M80 standardizes legacy show_if rules in master.checklist_requirement_rule into canonical AST grammar.
- [ ] AstRuleConformance test suite verifies evaluateConditionNode against all supported AST operators and edge cases.

## Success Criteria
- [ ] All tasks verified passing with runnable commands.
- [ ] Must-haves confirmed against codebase reality.
- [ ] No regressions in TypeScript compilation or unit tests.

