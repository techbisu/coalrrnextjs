# Phase 17 Plan 17.01 Summary — M2 DP Mode 6 Hardening, Flow Hygiene & Milestone Alignment (Wave 1)

**Plan:** `.gsd/phases/17/17-01-PLAN.md`
**Phase:** 17 — M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Safe Cleanup
**Status:** Complete on disk (uncommitted by request; `M117` manual SQL ready for DBA review)

---

## 1. Execution Notes & Tooling Transparency

- **Discovery tooling:** Attempted `codebase-memory` MCP (`list_projects`, `search_graph`); both timed out after 60s waiting on MCP permission prompts in subagent execution. Explicitly fell back to `Select-String` and `read_file` for reuse-check and impact-check across workflow, config, guards, and services.
- **SQL & Git boundary (DEC-1 + caller directive):** `db/migrations/M117_dp_milestone_alignment_and_deps.sql` was authored strictly for manual review and **was NOT executed** against PostgreSQL (`prisma migrate dev` was not run). `git commit` and `git push` were intentionally skipped so the full production slice can be reviewed cleanly first.
- **Translations check (`seed-guard`):** Skipped — no new i18n keys were introduced. Existing milestone UI keys in `prisma/seed/translations.seed.ts` remain unchanged, and seeded milestone display names are stored in `public.milestone_definition.name`.

---

## 2. Changes Implemented

### Task 1 — Land Acquisition Workflow Hygiene, D6, D7 & Milestone Edge Alignment
- **File:** [landAcquisition.flow.ts](file:///d:/coalrrnextjs/src/core/workflow/flows/landAcquisition.flow.ts)
  - **D6 desk assignments & return symmetry:** Fixed `assignedRole` on `LAND_SCHEDULE_DP` for `DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, and `COMPENSATION_PENDING` to `ROLE_NAMES.AREA_LAND_OFFICER`. Updated `DOCKET_ISSUED -> ADMINISTRATIVE_APPROVAL` `RETURN` edge to permit `[ROLE_NAMES.GM_LRE, ROLE_NAMES.AREA_LAND_OFFICER]`, and ensured `UNIT_SUBMITTED -> DRAFTING` `RETURN` edges include `ROLE_NAMES.COLLIERY_MANAGER` and `ROLE_NAMES.PROJECT_AGENT`.
  - **D7 role constants:** Replaced raw `'Area Land Cell Member'` string literals with `ROLE_NAMES.AREA_LAND_CELL_MEMBER` and removed duplicate `ROLE_NAMES.GM_LRE` role array entries on DP and RFCTLARR.
  - **Flow hygiene:** Corrected JSDoc/header state-count comments to `22` (CBA), `18` (DP), and `16` (RFCTLARR). Scoped `REQUEST_REVIEW` self-loops explicitly to the 16 non-terminal DP states and 14 non-terminal RFCTLARR states.
  - **Milestone alignment:** Aligned DP `EXECUTE_DEED` `requiredMilestone` to `'DP_DEED_EXECUTED'` and RFCTLARR `PUBLISH_SEC19` `requiredMilestone` to `'RFT_S19_NOTIFIED'`.

### Task 2 — Milestone Machine Partitioning, Seed Parity, Guards, Fix 1 Progression & Payroll Guard
- **File:** [milestone.config.ts](file:///d:/coalrrnextjs/src/core/config/milestone.config.ts)
  - Partitioned all land acquisition milestone definitions onto canonical per-act workflow module codes:
    - `MODULE_CODES.LAND_SCHEDULE_DP` (5 rows): `DP_DOCKET_ISSUED`, `SALE_DEED_REGISTRATION`, `DP_DEED_EXECUTED` (`requires: ['DP_DOCKET_ISSUED']`), `DP_COMPENSATION_PAID` (`requires: ['DP_DEED_EXECUTED']`), `DP_MUTATION_COMPLETE` (`requires: ['DP_COMPENSATION_PAID']`).
    - `MODULE_CODES.LAND_SCHEDULE_CBA` (10 rows including `BOARD_SANCTION`).
    - `MODULE_CODES.LAND_SCHEDULE_RFCTLARR` (8 M59 rows: `RFT_STATE_LA_APPLIED`, `RFT_COST_DEPOSITED`, `RFT_S19_NOTIFIED`, `RFT_MUTATION_COMPLETE`, `RFCTLARR_SECTION_11_PRELIMINARY`, `RFCTLARR_SECTION_19_DECLARATION`, `RFCTLARR_SECTION_23_AWARD`, `RFCTLARR_SIA_NOTIFICATION`).
  - Zero generic `MODULE_CODES.LAND_SCHEDULE` entries remain in seed definitions.
- **File:** [milestone_definition.seed.ts](file:///d:/coalrrnextjs/prisma/seed/milestone_definition.seed.ts)
  - Registered `LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, and `LAND_SCHEDULE_RFCTLARR` in `appModules` and added a typed `Map<string, ...>` upsert loop so every distinct `def.moduleCode` from `getSeedMilestoneDefinitions()` is upserted into `master.app_modules` prior to `milestone_definition` seeding.
- **File:** [EdxOutcomeGuard.ts](file:///d:/coalrrnextjs/src/core/workflow/guards/EdxOutcomeGuard.ts)
  - Ordered `PHASE_EDX_REQUIREMENTS.DEED_EXECUTED.milestoneCodes` to check `'DP_DEED_EXECUTED'` first: `['DP_DEED_EXECUTED', 'DEED_EXECUTED', 'DP_REGISTERED_SALE_DEED', 'SALE_DEED_REGISTRATION']`.
- **File:** [ProposalMilestoneProgressionService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/ProposalMilestoneProgressionService.ts)
  - **Fix 1 (canonical + legacy matching):** Added `normalizeMilestoneMatchKey`, `MILESTONE_ALIAS_CANONICAL` (mapping `SECTION_4/7/9/11_NOTIFICATION <-> SECTION_*_NOTIFIED <-> SEC_*_NOTIFIED`, `RFT_S19_NOTIFIED <-> SEC_19_NOTIFIED <-> SECTION_19_NOTIFICATION`, `DP_DEED_EXECUTED <-> DEED_EXECUTED`, `BOARD_SANCTION <-> BOARD_RESOLUTION`, `RNR_CMD_SANCTION <-> CMD_SANCTION`, `RNR_DIRECTOR_CONSENT <-> DIRECTOR_CONSENT`), `FREEZE_TRIGGER_BY_CANONICAL` (`'S9_NOTIFIED'`, `'S19_NOTIFIED'`, `'DEED_EXECUTED'`), and `VESTING_TRIGGER_KEYS`.
  - Preserved M4/M7 progression and restored Step 6 (`acq_proposal` vesting/notification projection updates) + Step 7 (`this.eventBus.publish` for `MILESTONE_PROGRESSION_COMPLETED` and `ACQUISITION_NOTIFIED`), forwarding `tx: req.tx, skipTransaction: true` to `freezeAcquisitionBaselineUseCase.execute` and `openClaimsWindowUseCase.execute` (`as any` bridge pending Wave 2 `17-02` DTO expansion).
- **File:** [payroll.guards.ts](file:///d:/coalrrnextjs/src/modules/payrolls/workflow/payroll.guards.ts)
  - Updated `deedExecuted` guard to accept `['DP_DEED_EXECUTED', 'SALE_DEED_REGISTRATION', 'DEED_EXECUTED', 'DEED_REGISTRATION', 'SALE_DEED_EXECUTED', 'SALE_DEED']`, resolve `compensation_payroll.findUnique` (`proposal_id` and `acq_proposal.deed_reg_no`), and check `manual_milestone` on both entity scopes (`COMPENSATION_PAYROLL` / `ACQ_LAND_SCHEDULE`).

### Task 3 — ManualMilestoneService Scoping & Manual SQL `M117`
- **File:** [ManualMilestoneService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/ManualMilestoneService.ts)
  - Added `resolveLookupModuleCodes(canonicalType, entityId)` and `findMilestoneDefinition(canonicalType, entityId, milestoneCode)` used by both `startMilestone` and `recordMilestone`.
  - Expanded `requiresProofDoc` enforcement to require `proof_document_id` on `SECTION_`, `DP_DEED_EXECUTED`, `SALE_DEED_REGISTRATION`, `DP_COMPENSATION_PAID`, `DP_MUTATION_COMPLETE`, `MUTATION_COMPLETED`, and `RFT_MUTATION_COMPLETE`.
  - Scoped `getDefinitionsForModule` strictly to the requested land workflow machine plus shared apex milestones (`CMD_SANCTION`, `BOARD_SANCTION`, `OTHER_MILESTONE`), deduplicating by preferring exact `resolvedCode` match while keeping union fallback only when generic `LAND_SCHEDULE` is requested.
- **File (Created, Not Executed):** [M117_dp_milestone_alignment_and_deps.sql](file:///d:/coalrrnextjs/db/migrations/M117_dp_milestone_alignment_and_deps.sql)
  - Idempotent, transaction-wrapped PostgreSQL migration script for manual DBA review: ensures `master.app_modules` entries, upserts the 5 `LAND_SCHEDULE_DP` `public.milestone_definition` rows (`entity_type = 'acq_land_schedule'`, `is_active = true`), inserts the 3 `public.milestone_dependency` edges, and asserts post-condition counts in a `DO $$` block.
- **File:** [README.md](file:///d:/coalrrnextjs/db/migrations/README.md)
  - Registered `M117_dp_milestone_alignment_and_deps.sql` as `⏳ AWAITING MANUAL EXECUTION (DEC-1)` and documented sequence `M116 → M117`.

---

## 3. Verification Results (Observed After Final `.ts` Edit)

### A. Plan Verify Gates
1. `npx tsc --noEmit --pretty false` -> **Exited with code 1** (`1m35s`):
   - **Zero** errors in any Phase 17.01 file or across `src/`, `prisma/`, and `tests/`.
   - **1 pre-existing untracked out-of-scope root script error:**
     ```text
     query_milestones.ts(1,8): error TS2613: Module '"D:/coalrrnextjs/src/lib/generated/prisma/client"' has no default export. Did you mean to use 'import { PrismaClient } from "D:/coalrrnextjs/src/lib/generated/prisma/client"' instead?
     ```
2. `npx vitest run tests/unit/workflow/flows.test.ts tests/unit/config/module-codes.test.ts` -> **Exited with code 0** (`24.16s`):
   ```text
    ✓ tests/unit/config/module-codes.test.ts (4 tests) 16ms
    ✓ tests/unit/workflow/flows.test.ts (15 tests) 104ms

    Test Files  2 passed (2)
         Tests  19 passed (19)
   ```

### B. Extended Workflow Suites (Observed After Final `.ts` Edit)
3. `npx vitest run tests/unit/config/config-consistency.test.ts tests/unit/workflow/milestone-staircase.test.ts tests/unit/core/workflow/EdxOutcomeGuard.test.ts tests/unit/core/workflow/MilestoneFlow.test.ts tests/unit/workflow/payroll-dp-spine.test.ts tests/unit/workflow/spine-engine.test.ts tests/unit/workflow/milestone-overhaul-phase2.test.ts` -> **Exited with code 1** (`79.66s`):
   - `tests/unit/core/workflow/EdxOutcomeGuard.test.ts`: **17 passed (17)**
   - `tests/unit/workflow/payroll-dp-spine.test.ts`: **10 passed (10)**
   - `tests/unit/workflow/milestone-staircase.test.ts`: **12 passed (12)**
   - `tests/unit/workflow/milestone-overhaul-phase2.test.ts`: **8 passed | 1 failed (9)** (Fix 1 `ACQUISITION_NOTIFIED` & `MILESTONE_PROGRESSION_COMPLETED` passed; 1 failure at L166 asserting legacy `'DEED_EXECUTED'` vs `'DP_DEED_EXECUTED'`, scheduled for update in Plan `17-03` Task 2)
   - `tests/unit/core/workflow/MilestoneFlow.test.ts`: **4 passed | 4 failed (8)** (4 pre-D11 `recordMilestone` mocks omit `proof_document_id` on `SECTION_4_NOTIFICATION`, `SECTION_7_NOTIFICATION`, and `SALE_DEED_REGISTRATION`, hitting the new `PROOF_DOCUMENT_REQUIRED` gate)
   - `tests/unit/config/config-consistency.test.ts`: **8 failed (8)** (`connect EACCES 127.0.0.1:5433` — live DB unavailable in sandbox; verify manually after running `M117`)
   - `tests/unit/workflow/spine-engine.test.ts`: **15 passed | 1 failed (16)** (L941 `deduplicates overlapping attachment file IDs` failed; `spine-engine.test.ts` had pre-existing uncommitted local modifications outside Phase 17.01, and standalone `npx vitest run tests/unit/workflow/spine-engine.test.ts` produced the same `1 failed | 15 passed (16)` result)
   - Combined summary: `Test Files 4 failed | 3 passed (7)`, `Tests 14 failed | 66 passed (80)`

---

## 4. Files Touched

| File | Action | Scope |
|------|--------|-------|
| `src/core/workflow/flows/landAcquisition.flow.ts` | Modified | Task 1 (D6, D7, comments, scoped self-loops, `DP_DEED_EXECUTED` / `RFT_S19_NOTIFIED`) |
| `src/core/config/milestone.config.ts` | Modified | Task 2 (D9 per-act machine partitioning) |
| `prisma/seed/milestone_definition.seed.ts` | Modified | Task 2 (App module seeding + TS fix) |
| `src/core/workflow/guards/EdxOutcomeGuard.ts` | Modified | Task 2 (`DP_DEED_EXECUTED` ordering) |
| `src/core/workflow/services/ProposalMilestoneProgressionService.ts` | Modified | Task 2 (Fix 1 matching + freeze/claims tx + EventBus restore) |
| `src/modules/payrolls/workflow/payroll.guards.ts` | Modified | Task 2 (`deedExecuted` DP parity + payroll check) |
| `src/core/workflow/services/ManualMilestoneService.ts` | Modified | Task 3 (`resolveLookupModuleCodes`, scoped definitions, `requiresProofDoc`) |
| `db/migrations/M117_dp_milestone_alignment_and_deps.sql` | Created | Task 3 (Manual review SQL — **not executed**) |
| `db/migrations/README.md` | Modified | Task 3 (`M117` registry + sequence note) |

---

## 5. Deferred / Out-of-Scope Discoveries

- **Plan `17-02` dependency:** `FreezeAcquisitionBaselineUseCase` and `OpenClaimsWindowUseCase` DTO signatures (`tx`, `skipTransaction`) are scheduled for Wave 2 (`17-02-PLAN.md`); temporary `as any` bridge in `ProposalMilestoneProgressionService.ts` can be removed in Wave 2.
- **Plan `17-03` test alignment:** `tests/unit/workflow/milestone-overhaul-phase2.test.ts` (L166 `'DP_DEED_EXECUTED'`, L172 `'RFT_S19_NOTIFIED'`) is scheduled for update in `17-03-PLAN.md` Task 2.
- **Pre-existing / legacy test fixtures impacted by Phase 17.01 behavior:**
  - `tests/unit/core/workflow/MilestoneFlow.test.ts` (4 tests omit `proof_document_id` against updated `requiresProofDoc` enforcement).
  - `tests/unit/workflow/milestone-claim-validation.test.ts` (L354 asserts legacy `MODULE_CODES.LAND_SCHEDULE` even for `flow_code = 'LAND_SCHEDULE_CBA'`).
  - `tests/unit/application/use-cases/AcquisitionModesDeepReview.test.ts` (references removed legacy `'STAMP_DUTY_CLEARANCE'` and pre-M107 PascalCase stage names).
- **Pre-existing dirty/untracked workspace items (untouched):**
  - `query_milestones.ts(1,8)` TS2613 import error at repo root.
  - Pre-existing local modification in `tests/unit/workflow/spine-engine.test.ts` (L941 failure).
- **Manual DB execution gate (DEC-1):** Execute `db/migrations/M117_dp_milestone_alignment_and_deps.sql` manually after DBA review, then run `npx prisma db pull && npx prisma generate` and `tests/unit/config/config-consistency.test.ts` in an environment with PostgreSQL access.
