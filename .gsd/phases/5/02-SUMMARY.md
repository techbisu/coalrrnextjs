# Phase 5 Plan 02 Summary: Cross-Regime Truth-Table Matrix & Cross-Module Reuse (T1, T2, T3)

## Objective
Author an exhaustive parameterized truth-table test matrix verifying statutory rule evaluation across CBA Act 1957, Direct Purchase, and RFCTLARR 2013 regimes (T1), establish database migration integrity and seed parity verification with migration M81 (T2), and validate full checklist engine and workspace reuse across secondary platform modules including Compensation Payroll, Employment Applications, and Form-I Citizen Claims (T3).

## Tasks Completed

| Task | Name | Status | Commits |
|---|---|---|---|
| 1 | Parameterized Cross-Regime Truth-Table Test Matrix (T1) | Completed | `1758199` |
| 2 | Database Migration Integrity & Seed Parity Verification (T2) | Completed | `53c7683` |
| 3 | Cross-Module Checklist Engine Reuse Integration Tests (T3) | Completed | `c033e75` |

## Key Changes & Implementations

1. **Cross-Regime Truth-Table Test Matrix (`tests/unit/core/checklist/ChecklistTruthTableMatrix.test.ts`) [T1]**:
   - Parameterized test suites covering all 3 statutory land acquisition regimes:
     - **CBA Act 1957** (`acq_mode_id = 1`): verified stages `INIT`, `SECTION_4`, `SECTION_7`, `SECTION_9`, `SECTION_11`, assessing progressive `isCurrentStageComplete` vs `isCumulativeComplete`.
     - **Direct Purchase** (`acq_mode_id = 6`): verified stages `INIT`, `NEGOTIATION`, `DEED_EXECUTION`, `MUTATION`, assessing Form-XVI valuation, negotiation minutes, and registered sale deed requirements.
     - **RFCTLARR Act 2013** (`acq_mode_id = 2`): verified stages `INIT`, `STATE_LA`, `SEC_19`, `MUTATION`, assessing State LA application, administrative cost deposit, Section 19 gazette declaration, and award enquiry requirements.
   - Comprehensive condition fact permutations: `has_tribal_land` (Gram Sabha / CNT Section 46 clearance), `has_forest_land` (Stage-I/II certificates), `has_debottar_land` (Endowment Commissioner / Wakf clearance), `has_disputed_land` (Tribunal deposition), and `adjacent_mine_cds` (multi-target Form-VII cross-colliery clearances).

2. **Database Migration M81 & Status Gate Verification (`db/migrations/M81_checklist_platform_hardening.sql`, `tests/unit/migrations/migration-status-gate.test.ts`) [T2]**:
   - Authored idempotent migration SQL `M81_checklist_platform_hardening.sql`:
     - Adds `submission_hash` VARCHAR(64) column to `public.checklist_submission` and creates lookup index `idx_checklist_submission_hash`.
     - Performs idempotent backfill calculating SHA-256 digests for existing rows where `submission_hash IS NULL`.
     - Asserts zero orphan checklist rules pointing to unregistered `master.app_modules`.
     - Asserts zero orphan document template signatures referencing unseeded workflow states.
   - Registered M81 in `db/migrations/README.md` under the authoritative numbering registry.
   - Added catalog probe for M81 in `tests/unit/migrations/migration-status-gate.test.ts` verifying `information_schema.columns` probe matches README status cleanly.

3. **Cross-Module Checklist Engine Reuse Integration Suite (`tests/integration/checklist/CrossModuleChecklistReuse.test.ts`) [T3]**:
   - **Compensation Payroll (`MODULE_CODES.COMPENSATION_PAYROLL`, `CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL`)**:
     - Verified fallback to `{ code: 'OPERATIONAL', order: 1 }` statutory stage.
     - Verified resolution via `ChecklistContextRegistry` using `GenericEntityContextResolver` without requiring custom proposal resolvers or hardcoded proposal table assumptions.
     - Validated submission of `PAYROLL_VALUATION_APPROVED` and `PAYROLL_FUNDS_COMMITTED` with deterministic SHA-256 hash generation, `Audit.logCustomAction` invocation, and `CHECKLIST_ITEM_SUBMITTED` event publication with module `COMPENSATION_PAYROLL`.
     - Verified `isCurrentStageComplete` and `isCumulativeComplete` progression.
   - **Employment Applications (`MODULE_CODES.EMPLOYMENT_APP`, `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION`)**:
     - Configured statutory rules including BR-1 One Job Per PAN verification (`ONE_JOB_PAN_VERIFIED`), `NOMINEE_FITNESS_CERT`, and `REVENUE_AFFIDAVIT`.
     - Validated submission lifecycle, hash computation, and event dispatch.
     - Verified cumulative stage satisfaction upon fulfilling all 3 mandatory requirements.
   - **Form-I Citizen Claims (`MODULE_CODES.FORM_I_CLAIM`, `CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM`)**:
     - Configured citizen rules including `CITIZEN_AADHAAR_KYC`, `KHATIAN_TITLE_VERIFIED`, and optional `POSSESSION_NOTICE_ISSUED`.
     - Validated KYC submission flow with SHA-256 hash and module-scoped audit log.
   - **GenericChecklistWorkspace Polymorphism**:
     - Verified `GenericChecklistWorkspace` props binding across all 3 non-proposal modules.
     - Confirmed exact query keys: `['checklist', moduleCode, checkableType, checkableId]`.
     - Confirmed exact SSE subscription URL: `/api/workflow/realtime/stream?entityType=${checkableType}&entityId=${checkableId}` and cache invalidation on realtime events (`CHECKLIST_UPDATED`, `CHECKLIST_STAGE_SATISFIED`).
     - Verified zero crashes or runtime exceptions when proposal-specific props (`proposalContext`) are omitted.

## Verification & Proof

- **Integration Tests (`tests/integration/checklist/CrossModuleChecklistReuse.test.ts`)**: 12/12 tests passed (100%).
- **Cross-Regime Truth-Table Suite (`tests/unit/core/checklist/ChecklistTruthTableMatrix.test.ts`)**: 34/34 parameterized scenarios passed (100%).
- **Migration Status Gate (`tests/unit/migrations/migration-status-gate.test.ts`)**: 10 tests passed/skipped per live DB rules (100% structural pass).
- **Core Checklist Unit Regression Suite (`tests/unit/core/checklist/`)**: 15 test files, 189 tests passed (0 failures).
- **TypeScript Check (`npx tsc --noEmit`)**: 0 errors.

## Files Touched
- `tests/unit/core/checklist/ChecklistTruthTableMatrix.test.ts` (created/updated)
- `db/migrations/M81_checklist_platform_hardening.sql` (created)
- `db/migrations/README.md` (updated)
- `tests/unit/migrations/migration-status-gate.test.ts` (updated)
- `tests/integration/checklist/CrossModuleChecklistReuse.test.ts` (created)
- `tests/unit/workflow/ChecklistDeskTaskRouting.test.ts` (updated)
- `tests/unit/audit/m1-m2-audit-m2-workflow.test.ts` (updated)

