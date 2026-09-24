# modules/payrolls Module (M4 — Land Compensation Payroll)

## Purpose
This module handles the compilation, statutory calculation, anti-duplication certification, vetting, and award publication for Land Compensation Payrolls (Standard Form 1A Detailed and Form 1B Abstract) under the RFCTLARR Act 2013, CBA (A&D) Act, and Direct Purchase agreements (Migration M34 / Sprint C1).

## Architecture & Responsibilities
1. **Domain Engine (`src/modules/payrolls/services/CompensationCalculationService.ts`)**:
   - Pure, stateless domain math engine operating with `Decimal.js` and `MoneyValue` (arbitrary financial precision).
   - Mode-aware calculation handling:
     - **RFCTLARR 2013:** Base Market Value × Multiplication Factor (MF) × Share Acres + Asset Value + 100% Solatium on (Land + Assets) + 12% p.a. Escalation on Land Base only.
     - **CBA Act:** Base Market Value × Share Acres + Asset Value + 30% Solatium on (Land + Assets) + 12% p.a. Escalation from S.9 date (supports S.14(1) agreed compensation ignoring MF).
     - **Direct Purchase:** Negotiated Land Rate × Share Acres (0% Solatium, 0% Escalation).
   - Generates immutable `rate_snapshot` (JSONB) for legal audit compliance.

2. **Persistence Layer (`src/modules/payrolls/interfaces/IPayrollsRepository.ts` & `src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts`)**:
   - Connects to `payroll.compensation`, `payroll.compensation_line`, and `payroll.award_sequence`.
   - Supports:
     - `findEligibleShares`: Batch picker query against `claims.share_register` (calling `payroll.get_eligible_shares`).
     - `checkDoubleAward`: Anti-double-award verification (calling `payroll.check_double_award`).
     - `allocateAwardNo`: Atomic award number generator (`AWD/<projCd>/<seq>`).

3. **Application Use Cases**:
   - `CreatePayrollUseCase`: Creates new payroll draft with project, proposal, mode, and multiplication factor.
   - `AddPayrollLineUseCase`: Validates against `AddPayrollLineSchema`, enforces anti-double-award checks, performs statutory math, and snapshots rates.
   - `SignAntiDuplicationCertUseCase`: Enforces 4 sequential digital signatures under Checklist CL-1.1(3) (Surveyor $\rightarrow$ Land Officer $\rightarrow$ Mine Manager $\rightarrow$ Project Officer).
   - `PublishAwardUseCase`: CMD award issuance allocating permanent award number and activating the 60-day claim window.
   - `GetEligibleSharesUseCase`: Fetches available shares from `claims.share_register`.

4. **Shared Schemas (`src/shared/schemas/compensation-payroll.schema.ts`)**:
   - Zod validation schemas (`CreatePayrollSchema`, `AddPayrollLineSchema`, `AntiDuplicationSignSchema`).

32: 5. **Fact Adapter (`src/core/flags/adapters/CompensationPayrollFactAdapter.ts`)**:
33:    - Resolves authoritative domain facts (`payroll_type`, `is_rfctlarr`, `is_cba`, `solatium_percentage`, `escalation_percentage`, `valuation_reconciled`, `anti_duplication_signed`, `budget_ceiling`, `requires_board_approval`) for dynamic `show_if` rules and operational checklists.
34: 
35: 6. **UI Composition (12-Column Grid & Reusable Inventory)**:
36:    - **Main View (`src/shared/components/coalrr/views/PayrollBuilderView.tsx`)**: Assembles `<ProcessActionCenter />` at the top, a 5-tab workspace on the left (8 cols), and an approval/timeline/limits sidebar on the right (4 cols).
37:    - **Tabs (`src/modules/payrolls/components/tabs/`)**:
38:      - `PayrollOverviewTab.tsx`: 4 stat cards, statutory rate engine card via `<CollapsibleSectionCard />`, batch summary, and interactive math previewer.
39:      - `PayrollPayeeLinesTab.tsx`: Schedule `<DataTable />`, statutory formula/rate audit inspection drawer, and batch payee picker.
40:      - `PayrollComplianceTab.tsx`: Wraps `<GenericChecklistWorkspace />` with canonical `MODULE_CODES.COMPENSATION_PAYROLL`.
41:      - `PayrollValuationsTab.tsx`: ₹0.00-tolerance reconciliation summary and valuation certificate triggers via `<EntityFileManagerTrigger />`.
42:      - `PayrollAntiDupTab.tsx`: Sequential 4-signature anti-duplication stepper with `<DocumentWorkspaceModal />` integration.
43:    - **Wizard (`src/modules/payrolls/components/CreatePayrollWizard.tsx`)**: 3-step creation wizard featuring `<MasterLookup />` and `<LimitCheckPanel />`.
44: 
45: ## File-by-file breakdown
46: | File | Description |
47: |---|---|
48: | `src/modules/payrolls/interfaces/IPayrollsRepository.ts` | Repository contract defining strongly typed operations for headers, lines, eligible shares, and award numbers. |
49: | `src/modules/payrolls/services/CompensationCalculationService.ts` | Arbitrary precision statutory compensation calculator and rate snapshot generator. |
50: | `src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts` | Prisma and SQL implementation of IPayrollsRepository. |
51: | `src/core/flags/adapters/CompensationPayrollFactAdapter.ts` | Domain fact source adapter for compensation payrolls registered in DI. |
52: | `src/shared/schemas/compensation-payroll.schema.ts` | Shared client-server Zod schemas with i18n translation keys. |
53: | `src/application/use-cases/payrolls/CreatePayrollUseCase.ts` | Use case for initializing payroll batches. |
54: | `src/application/use-cases/payrolls/AddPayrollLineUseCase.ts` | Use case for adding verified share lines with statutory calculations. |
55: | `src/application/use-cases/payrolls/SignAntiDuplicationCertUseCase.ts` | Use case for the 4-role sequential anti-duplication certificate. |
56: | `src/application/use-cases/payrolls/PublishAwardUseCase.ts` | Use case for CMD sanction and award publication. |
57: | `src/application/use-cases/payrolls/GetEligibleSharesUseCase.ts` | Use case for retrieving unawarded shares from the register. |
58: | `src/shared/components/coalrr/views/PayrollBuilderView.tsx` | 12-column workspace coordinating command center, tabs, and sidebar. |
59: | `src/modules/payrolls/components/tabs/PayrollOverviewTab.tsx` | Overview stat tiles, statutory rates breakdown, and live simulator. |
60: | `src/modules/payrolls/components/tabs/PayrollPayeeLinesTab.tsx` | Payee claims schedule table, formula audit drawer, and share picker. |
61: | `src/modules/payrolls/components/tabs/PayrollComplianceTab.tsx` | Wraps GenericChecklistWorkspace with canonical constants. |
62: | `src/modules/payrolls/components/tabs/PayrollValuationsTab.tsx` | Zero-tolerance reconciliation check and certificate triggers. |
63: | `src/modules/payrolls/components/tabs/PayrollAntiDupTab.tsx` | Sequential 4-signature anti-duplication workflow stepper. |
64: | `src/modules/payrolls/components/CreatePayrollWizard.tsx` | 3-step creation wizard with MasterLookup and LimitCheckPanel. |
65: | `db/migrations/M35_land_compensation_payroll.sql` | Idempotent PostgreSQL migration script for the Land Compensation Payroll module (renumbered M34→M35; original M34 is the workflow-code consolidation). |
| `db/migrations/M38_payroll_sql_function_fixes.sql` | Statutory function fixes (2026-09 review): `calculate_award` CBA solatium → (Land + Assets); `get_eligible_shares` LATERAL `schedule_id` join (was `plot_no`); fail-visible goldens. |
| `tests/integration/payroll-fork-join.smoke.test.ts` | Hermetic end-to-end smoke: create → lines → reconcile → anti-dup ×4 → publish → fact adapter `is_published` → M5 unlock gate. |
66: | `tests/unit/payrolls/compensation-math.test.ts` | Automated golden math test suite for RFCTLARR, CBA, and Direct Purchase modes. |
