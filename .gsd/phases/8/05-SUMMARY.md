# Phase 8 Plan 05: Terminal Hand-off Gate to Module 3 (Claims & Share Register) & End-to-End Verification Summary

## Execution Overview
Phase 8 Plan 05 implemented and empirically verified the complete terminal hand-off gate linking Module 2 (Land Acquisition Proposals) to Module 3 (Claims & Share Register). When an acquisition proposal traverses its lifecycle to terminal published state (`Published` / `APPROVED`), the `onTransition` lifecycle hook automatically updates unencumbered plot schedules to `acq_status = 'PUBLISHED'`, strictly excludes historical company-owned parcels (Annexure B), and atomically populates and locks `claims.share_register`.

---

## Tasks Completed

| Task | Name | Status | Key Artifacts |
|------|------|--------|---------------|
| 1 | Wire Terminal Transition Hook & Harmonize ReleasePlotsToM3UseCase | Complete | `src/modules/land-acquisition/workflow/index.ts`, `src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts`, `src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts`, `src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts` |
| 2 | Verify M3 Claim Intake Availability Across Endpoints | Complete | `src/app/api/claims/plot-search/route.ts`, `src/app/api/claims/share-register/route.ts`, `src/app/api/citizen/capabilities/route.ts` |
| 3 | Author End-to-End M2 to M3 Integration Test Suite | Complete | `tests/integration/workflow/m2-to-m3-handoff.test.ts` |

---

## Detailed Implementation Breakdown

### 1. Terminal Transition Lifecycle Hook (`src/modules/land-acquisition/workflow/index.ts`)
- **Plugin Integration**: Wired `handleLandAcquisitionTerminalTransition` into `landAcquisitionCbaPlugin`, `landAcquisitionDpPlugin`, and `landAcquisitionRfctlarrPlugin` for actions targeting `toState === 'Published'` or `'APPROVED'`.
- **Plot Schedule Activation**: Queries active plot schedules where `del_ts IS NULL` and `NOT: { annexure_state: 'B' }` with `available_area > 0`. Updates all matching parcels to `acq_status = 'PUBLISHED'` and stamps `updt_ts` with canonical epoch seconds (`nowEpoch()`).
- **Annexure B Strict Exclusion**: Ensures Annexure B plots ($P \ge T$) remain strictly in their current status and are never marked `PUBLISHED` or populated into `claims.share_register`.
- **Atomic Share Register Population & Lock**:
  - Dynamically imports `populateShareRegisterUseCase` and `lockShareRegisterUseCase` to break circular imports.
  - Forwarded existing transaction client `tx` through `PopulateShareRegisterDTO` and `LockShareRegisterDTO`.
  - Stamped `register_locked_ts` with canonical epoch seconds.
  - Skips share register operations when zero eligible plots exist (e.g. proposals with only Annexure B parcels).
- **Proposal Status & Outbox Event**:
  - Updates `acq_proposal.overall_status = 'PUBLISHED'`.
  - Dispatches `PLOTS_RELEASED_TO_M3` transactional outbox event via `EventBus` for downstream subscribers.
- **Workflow Return Invalidation Hook**:
  - Implemented `handleLandAcquisitionReturn` to invoke `workflowReturnInvalidationService.handlePhaseTransition` when returning proposals, marking downstream documents `STALE` while preserving form inputs intact.

### 2. Harmonization of ReleasePlotsToM3UseCase (`src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts`)
- Updated target plot schedule update from intermediate `'CLAIMABLE'` to canonical database enum value `'PUBLISHED'`.
- Ensured `updt_ts` writes strictly use `nowEpoch()` from `@/shared/utils/epoch` per DEC-7.
- Enforced strict Annexure B and dropped plot exclusion.

### 3. Module 3 Intake Verification & Route Fixes
- `src/app/api/claims/plot-search/route.ts`: Fixed invalid import `import type { Prisma } from '@prisma/client'` to `import type { Prisma } from '@/lib/generated/prisma/client'`.
- Verified `/api/claims/share-register` allows inspection and returns locked slices with `share_status = 'UNCLAIMED'` or `'AUTO_CLAIMED'`.
- Verified `/api/citizen/capabilities` surfaces populated entries to authenticated citizens without breaching realm separation (DEC-3, DEC-38).

### 4. Comprehensive End-to-End Integration Test Suite (`tests/integration/workflow/m2-to-m3-handoff.test.ts`)
Author comprehensive integration test covering 3 critical scenarios (all passing 100%):
- **Test 1: Full CBA Proposal Lifecycle to Published**:
  - 3 Plots initialized adhering strictly to BR-9 ($B + C \equiv T$): Plot 1 (Annexure A/C, 2.5 ac), Plot 2 (Annexure B, 1.0 ac), Plot 3 (Annexure C, 1.5 ac available + 0.5 ac prior).
  - Pre-forward drafting gate (`draftingRequirementsCleared`) evaluates fail-closed, verifying plot schedules, cost sheet freeze, and Form-XVI Surveyor digital signature.
  - Multi-tier administrative routing: Drafting $\to$ UnitSubmitted $\to$ AreaVetting $\to$ HqVetting $\to$ DirectorConsentPending $\to$ CmdSanctionPending $\to$ AdministrativeApproval.
  - CBA Statutory Gazette staircase: Sec 4 Pending $\to$ Sec 4 Published $\to$ Sec 7 Preparation $\to$ Sec 7 Published $\to$ Census In Progress $\to$ Sec 9 Published $\to$ Sec 11 Published $\to$ Mutation Pending.
  - Terminal Publication: `MutationPending` $\to$ `Published` via action `PUBLISH`.
  - Asserted Plots 1 & 3 transition to `acq_status = 'PUBLISHED'`.
  - Asserted Plot 2 (Annexure B) strictly preserved and NOT published.
  - Asserted `claims.share_register` populated and locked with `register_locked_ts`.
  - Asserted `PLOTS_RELEASED_TO_M3` outbox event emitted with count = 2.
- **Test 2: Direct Purchase Mode 6 Terminal Gate**:
  - Verified DP claim-first lifecycle: sets `acq_status = 'PUBLISHED'` while keeping share register empty until deed claims are verified.
- **Test 3: Annexure B Strict Exclusion under All Conditions**:
  - Verified proposal containing exclusively Annexure B plots gracefully skips share register operations and maintains dropped plot statuses without error.

---

## Empirical Verification Proof

1. **Integration Test Suite**:
   ```
   npx vitest run tests/integration/workflow/m2-to-m3-handoff.test.ts
   ✓ tests/integration/workflow/m2-to-m3-handoff.test.ts (3 tests)
     ✓ executes full CBA proposal lifecycle from Drafting to Published with terminal M3 hand-off gate
     ✓ executes Direct Purchase Mode 6 terminal gate, setting acq_status=PUBLISHED with claim-first empty register lock
     ✓ strictly preserves Annexure B exclusion under all conditions
   Test Files  1 passed (1)
        Tests  3 passed (3)
   ```

2. **Dossier Seal Spine Regression Suite**:
   ```
   npx vitest run tests/unit/workflow/dossier-seal-spine.test.ts
   ✓ tests/unit/workflow/dossier-seal-spine.test.ts (6 tests)
   Test Files  1 passed (1)
        Tests  6 passed (6)
   ```

3. **Share Register Population Modes Regression Suite**:
   ```
   npx vitest run tests/unit/claims/share-register-population-modes.test.ts
   ✓ tests/unit/claims/share-register-population-modes.test.ts (8 tests)
   Test Files  1 passed (1)
        Tests  8 passed (8)
   ```

4. **Schema Memory Freshness & FK Compliance**:
   ```
   npx vitest run tests/unit/memory/schema-memory-fresh.test.ts
   ✓ tests/unit/memory/schema-memory-fresh.test.ts (9 tests | 1 skipped)
   Test Files  1 passed (1)
        Tests  8 passed | 1 skipped (9)
   ```

5. **Prisma Client Generation**:
   ```
   npx prisma generate
   ✔ Generated Prisma Client (7.10.0) to .\src\lib\generated\prisma in 1.59s
   ```

---

## Architectural Decisions Documented
- Appended **DEC-50** to `.agent-memory/decisions.md`:
  - *Terminal M2 to M3 Hand-off Gate, Annexure B Exclusion Invariant, and Automated Share Register Population and Lock*.
