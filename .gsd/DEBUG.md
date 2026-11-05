# Debug Session: M4 Not Showing Any Checklist Items

## Issue
"the M4 not showing any checklist items"

## Root Cause
1. `src/core/flags/adapters/CompensationPayrollFactAdapter.ts`:
   Passing `{ projCd: payroll.project_id, proj_cd: payroll.project_id }` into `db.project.findUnique` threw `Unknown argument proj_cd. Did you mean projCd?`, causing `buildContext()` in `PayrollChecklistResolver.ts` to crash.
2. `master.checklist_requirement_rule` seeded by `M84_compensation_payroll_checklist_rules.sql` and `compensation_payroll_checklist.seed.ts`:
   Each rule had restrictive `show_if` conditions matching only specific single stages (e.g. `UnitSubmitted`, `AreaVetting`, `HqVetting`, `CmdSanction`). When viewing a compensation payroll in `Drafting`, all 5 rules failed AST evaluation and were skipped, rendering 0 checklist items.

## Fix
1. Modified `src/core/flags/adapters/CompensationPayrollFactAdapter.ts` line 40:
   `where: { projCd: String(payroll.project_id) }`
2. Modified `db/migrations/M84_compensation_payroll_checklist_rules.sql` and `prisma/seed/compensation_payroll_checklist.seed.ts`:
   Set `show_if = NULL` so all 5 checklist rules are visible across lifecycle stages.
3. Created unit test `tests/unit/core/checklist/CompensationPayrollChecklist.test.ts` verifying:
   - Fact adapter queries `db.project` using `projCd` without error.
   - All 5 checklist items appear in `Drafting` when `show_if: null`.
   - Bug demonstrated: restrictive `show_if` returned 0 items.

## Verification
- `npx vitest run tests/unit/core/checklist/CompensationPayrollChecklist.test.ts`: 3 passed.
- `npx vitest run tests/unit/workflow/`: 250 passed across 24 test files.
- `npx tsc --noEmit`: zero compilation errors.
