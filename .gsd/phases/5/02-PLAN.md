---
phase: 5
plan: "02"
wave: 2
depends_on:
  - "01"
files_modified:
  - tests/unit/core/checklist/ChecklistTruthTableMatrix.test.ts
  - db/migrations/M81_checklist_platform_hardening.sql
  - db/migrations/README.md
  - tests/unit/migrations/migration-status-gate.test.ts
  - tests/integration/checklist/CrossModuleChecklistReuse.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Exhaustive parameterized truth-table matrix tests pass across all 3 land acquisition regimes (CBA Act 1957, Direct Purchase, RFCTLARR 2013) across all statutory stages (T1)."
    - "Truth-table matrix exercises all condition fact combinations: tribal land, forest land, debottar/trust land, adjacent colliery boundaries, and tenancy disputes (T1)."
    - "Database migration M81_checklist_platform_hardening.sql provides idempotent schema alignment (submission_hash column and indexes) and passes migration status gating (T2)."
    - "Checklist Engine operates seamlessly for non-proposal modules (COMPENSATION_PAYROLL, EMPLOYMENT_APP, FORM_I_CLAIM) with zero hardcoded proposal assumptions (T3)."
    - "GenericChecklistWorkspace renders and manages state machines polymorphically for all checkable entity types (T3)."
  artifacts:
    - "tests/unit/core/checklist/ChecklistTruthTableMatrix.test.ts covers 30+ parameterized scenarios across CBA, DP, and RFCTLARR regimes."
    - "db/migrations/M81_checklist_platform_hardening.sql defines idempotent schema adjustments and seed parity checks."
    - "db/migrations/README.md registers migration M81."
    - "tests/unit/migrations/migration-status-gate.test.ts asserts M81 catalog probe alignment."
    - "tests/integration/checklist/CrossModuleChecklistReuse.test.ts tests full checklist lifecycle for COMPENSATION_PAYROLL, EMPLOYMENT_APP, and FORM_I_CLAIM."
---

# Plan 5.2: Cross-Regime Truth-Table Matrix & Cross-Module Reuse (T1, T2, T3)

<objective>
Build an exhaustive parameterized truth-table test matrix verifying statutory rule evaluation across CBA Act 1957, Direct Purchase, and RFCTLARR 2013 regimes (T1), establish database migration integrity and seed parity verification (T2), and validate full checklist engine and workspace reuse across secondary platform modules including Compensation Payroll, Employment Applications, and Form-I Claims (T3).

Purpose: Eliminate regime-specific regressions, ensure dev/prod database migration parity, and verify that the checklist service operates as a truly reusable, polymorphic enterprise component.
Output: ChecklistTruthTableMatrix test suite, migration M81 with status gate probe, and CrossModuleChecklistReuse integration test suite.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- src/core/checklist/usecases/GetChecklistStatusUseCase.ts
- src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
- src/core/checklist/registry/ChecklistContextRegistry.ts
- src/core/checklist/services/GenericEntityContextResolver.ts
- src/core/checklist/components/GenericChecklistWorkspace.tsx
- src/core/config/module-codes.config.ts
- db/migrations/README.md
- tests/unit/migrations/migration-status-gate.test.ts
</context>

<tasks>

<task type="auto">
  <name>Parameterized Cross-Regime Truth-Table Test Matrix (T1)</name>
  <files>
    tests/unit/core/checklist/ChecklistTruthTableMatrix.test.ts
  </files>
  <action>
    Author an exhaustive parameterized truth-table regression test suite verifying checklist rule evaluation across all three acquisition modes and statutory condition permutations per T1.

    Steps:
    1. Create `tests/unit/core/checklist/ChecklistTruthTableMatrix.test.ts`:
       - Matrix Dimension 1: Statutory Acquisition Modes:
         - **CBA Act 1957** (`acq_mode_id = 1` / `MODULE_CODES.LAND_SCHEDULE_CBA`):
           - Stages: `INIT`, `SECTION_4`, `SECTION_7`, `SECTION_9`, `SECTION_11`.
           - Progression: verifies `isCurrentStageComplete` vs `isCumulativeComplete` as submissions are populated per stage.
         - **Direct Purchase** (`acq_mode_id = 6` / `MODULE_CODES.LAND_SCHEDULE_DP`):
           - Stages: `INIT`, `NEGOTIATION`, `DEED_EXECUTION`, `MUTATION`.
           - Verifies Form-XVI valuation, negotiation committee minutes, registered sale deed execution requirements.
         - **RFCTLARR Act 2013** (`acq_mode_id = 2` / `MODULE_CODES.LAND_SCHEDULE_RFCTLARR`):
           - Stages: `INIT`, `STATE_LA`, `SEC_19`, `MUTATION`.
           - Verifies State LA application, administrative cost deposit, Section 19 gazette declaration, award enquiry requirements.
       - Matrix Dimension 2: Statutory Condition Facts & Flags:
         - Fact: `has_tribal_land = true | false`
           - When true: Gram Sabha clearance / Chota Nagpur Tenancy (CNT) Act Section 46 clearance items activate as mandatory.
           - When false: tribal items omitted from active checklist.
         - Fact: `has_forest_land = true | false`
           - When true: Forest Clearance Stage-I and Stage-II certificates activate as mandatory.
           - When false: forest clearance items omitted.
         - Fact: `has_debottar_land = true | false`
           - When true: Endowment Commissioner NOC / Board of Wakf clearance items activate.
           - When false: debottar items omitted.
         - Fact: `adjacent_mine_cds = ['CD1', 'CD2'] | []`
           - When non-empty: Form-VII Cross-Colliery Clearance generates separate contextual requirements per adjacent colliery code without collision.
           - When empty: Form-VII not demanded.
         - Fact: `has_disputes = true | false`
           - When true: Section 14 / Section 17 title dispute reference items activate.
       - Parameterization Design:
         - Use `test.each` / `describe.each` across table permutations combining `[acq_mode_id, stage, facts, expectedMandatoryCount, expectedSatisfied]`.
         - Mock `IChecklistRepository` with cached rules from `ConfigCacheService` / `proposal_checklist.seed.ts`.
         - Invoke `GetChecklistStatusUseCase.execute()` for each test scenario.
         - Assert:
           - Rules with matching condition nodes (`evaluateConditionNode`) are correctly included.
           - Non-applicable rules are excluded from `items`.
           - `isCurrentStageComplete` accurately reflects only the current stage's mandatory items.
           - `isCumulativeComplete` evaluates all statutory stages across the regime.

    AVOID: Hardcoding condition logic in test mocks instead of running through `GetChecklistStatusUseCase` and `evaluateConditionNode`.
    USE: Parameterized `test.each` matrix verifying real condition evaluation across all 3 regimes.
  </action>
  <verify>
    npx vitest run tests/unit/core/checklist/ChecklistTruthTableMatrix.test.ts
  </verify>
  <done>
    `ChecklistTruthTableMatrix.test.ts` executes 30+ parameterized scenarios across CBA, DP, and RFCTLARR regimes and fact permutations with 100% pass rate.
  </done>
</task>

<task type="auto">
  <name>Database Migration Integrity & Seed Parity Verification (T2)</name>
  <files>
    db/migrations/M81_checklist_platform_hardening.sql
    db/migrations/README.md
    tests/unit/migrations/migration-status-gate.test.ts
  </files>
  <action>
    Author idempotent migration SQL `M81_checklist_platform_hardening.sql`, register it in the migration registry, and add a catalog probe to `migration-status-gate.test.ts` per T2.

    Steps:
    1. Create `db/migrations/M81_checklist_platform_hardening.sql`:
       - Section 1: Schema Hardening:
         - `ALTER TABLE public.checklist_submission ADD COLUMN IF NOT EXISTS submission_hash VARCHAR(64);`
         - `CREATE INDEX IF NOT EXISTS idx_checklist_submission_hash ON public.checklist_submission(submission_hash);`
       - Section 2: Idempotent Backfill:
         - Backfill existing rows where `submission_hash IS NULL` with SHA-256 hash derived from `chk_id`, `checkable_type`, `checkable_id`, and `coalesce(user_input::text, '')`.
       - Section 3: Seed & Referential Parity Assertions:
         - Assert zero orphan rules: `SELECT count(*) FROM master.checklist_requirement_rule r WHERE NOT EXISTS (SELECT 1 FROM master.app_modules m WHERE m.module_code = r.module_code);` (must be 0).
         - Assert all workflow state codes in `document_template_signature` exist in `public.workflow_states` or canonical state configurations.
       - Wrap in transactional block (`BEGIN; ... COMMIT;`) with idempotent `DO $$ ... $$` guards and fail-visible assertions.
    2. Register M81 in `db/migrations/README.md`:
       - Add entry under "Numbering registry (authoritative)":
         `| M81 | M81_checklist_platform_hardening.sql | ⏳ awaiting manual execution — Phase 5 Plan 5.2: Adds submission_hash column to checklist_submission, backfills legacy hashes, and asserts referential parity between checklist rules and app_modules. | Checklist / Integrity |`
    3. Update `tests/unit/migrations/migration-status-gate.test.ts`:
       - Add probe for M81 in `PROBES` array or register in `PROBE_COVERAGE_GAPS` with clear rationale:
         - Probe checks: `information_schema.columns` has `submission_hash` on `checklist_submission`.
         - Ensures README status matches probe outcome without breaking test suite.

    AVOID: Auto-running `prisma migrate dev` (violates AGENTS.md rule). Deliver reviewed SQL for manual execution.
    USE: Idempotent, fail-visible migration SQL registered in `db/migrations/README.md`.
  </action>
  <verify>
    npx vitest run tests/unit/migrations/migration-status-gate.test.ts
  </verify>
  <done>
    `M81_checklist_platform_hardening.sql` created and registered in `db/migrations/README.md`; `migration-status-gate.test.ts` structural and probe tests pass cleanly.
  </done>
</task>

<task type="auto">
  <name>Cross-Module Checklist Engine Reuse Integration Tests (T3)</name>
  <files>
    tests/integration/checklist/CrossModuleChecklistReuse.test.ts
  </files>
  <action>
    Author cross-module integration tests verifying that `GetChecklistStatusUseCase`, `UpdateChecklistSubmissionUseCase`, and `GenericChecklistWorkspace` operate seamlessly for non-proposal modules per T3.

    Steps:
    1. Create `tests/integration/checklist/CrossModuleChecklistReuse.test.ts`:
       - Module 1: **Compensation Payroll** (`MODULE_CODES.COMPENSATION_PAYROLL`, `CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL`):
         - Set up test payroll entity (`id: 'pay-001'`).
         - Mock or configure rules for `COMPENSATION_PAYROLL` (e.g. `PAYROLL_VALUATION_APPROVED`, `PAYROLL_FUNDS_COMMITTED`, `ANTI_DUPLICATION_CERT_SIGNED`).
         - Test `GetChecklistStatusUseCase.execute({ moduleCode: MODULE_CODES.COMPENSATION_PAYROLL, checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL, checkableId: 'pay-001' })`:
           - Asserts stages fallback to `{ code: 'OPERATIONAL', order: 1 }`.
           - Asserts rules resolve via `ChecklistContextRegistry` without requiring custom proposal resolvers.
         - Test `UpdateChecklistSubmissionUseCase.execute()`:
           - Submits requirement `PAYROLL_VALUATION_APPROVED`.
           - Verifies submission persistence, SHA-256 hash generation, and `CHECKLIST_ITEM_SUBMITTED` event dispatch with `module: MODULE_CODES.COMPENSATION_PAYROLL`.
       - Module 2: **Employment Applications** (`MODULE_CODES.EMPLOYMENT_APP`, `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION`):
         - Set up test employment application (`id: 'app-001'`).
         - Configure rules: `ONE_JOB_PAN_VERIFIED` (BR-1), `NOMINEE_FITNESS_CERT`, `REVENUE_AFFIDAVIT`.
         - Test checklist status and submission flow.
         - Verifies stage satisfaction and event dispatch.
       - Module 3: **Form-I Citizen Claims** (`MODULE_CODES.FORM_I_CLAIM`, `CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM`):
         - Set up test claim entity (`id: 'claim-001'`).
         - Configure rules: `CITIZEN_AADHAAR_KYC`, `KHATIAN_TITLE_VERIFIED`, `POSSESSION_NOTICE_ISSUED`.
         - Test checklist status and submission flow.
       - Module 4: **GenericChecklistWorkspace Polymorphism**:
         - Verify that `GenericChecklistWorkspace` props interface correctly binds for each of the 3 modules:
           - Correct query keys: `['checklist', moduleCode, checkableType, checkableId]`.
           - Correct SSE subscription URL: `/api/workflow/realtime/stream?entityType=${checkableType}&entityId=${checkableId}`.
           - Zero crashes or runtime exceptions when proposal-specific props (`proposalContext`) are omitted.

    AVOID: Relying on hardcoded proposal table columns (`area_cd`, `mine_cd`, `plot_schedule`) when testing secondary modules.
    USE: Generic entity context resolution and canonical `CHECKABLE_ENTITY_TYPES` constants.
  </action>
  <verify>
    npx vitest run tests/integration/checklist/CrossModuleChecklistReuse.test.ts
  </verify>
  <done>
    `CrossModuleChecklistReuse.test.ts` passes 100%, proving full checklist lifecycle and workspace compatibility across `COMPENSATION_PAYROLL`, `EMPLOYMENT_APP`, and `FORM_I_CLAIM`.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `tests/unit/core/checklist/ChecklistTruthTableMatrix.test.ts` passes 100%.
- [ ] `tests/unit/migrations/migration-status-gate.test.ts` passes 100%.
- [ ] `tests/integration/checklist/CrossModuleChecklistReuse.test.ts` passes 100%.
- [ ] TypeScript check passes with zero errors (`npx tsc --noEmit`).
</verification>

<success_criteria>
- [ ] All 3 tasks verified passing.
- [ ] Must-haves confirmed.
- [ ] Zero regressions in existing checklist unit tests (`npx vitest run tests/unit/core/checklist/`).
</success_criteria>
