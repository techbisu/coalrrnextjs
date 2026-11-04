---
phase: 9
plan: "02"
wave: 2
depends_on: ["01"]
files_modified:
  - src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts
  - src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts
  - src/app/api/claims/share-register/route.ts
  - tests/unit/claims/share-register-population-modes.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Mode 1 (CBA) and Mode 2 (RFCTLARR) populate one slice per khatian share in UNCLAIMED status, ensuring sum of shares <= plot available area (Contract C5)."
    - "Mode 6 (Direct Purchase) initializes with an empty share register; slices are born upon citizen deed claim verification."
    - "Modes 3, 4, 5 (Govt/Forest/Lease) register lock fires AUTO_CLAIMED reaction (source = 'SYSTEM', state = 'PaymentEligible'), directly enabling M4 payroll intake."
  artifacts:
    - "src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts harmonized to branch population behavior strictly by acquisition mode."
    - "src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts executes AUTO_CLAIMED system promotion for government/department holdings."
    - "tests/unit/claims/share-register-population-modes.test.ts verifies all 3 regime archetypes with mathematical closure checks."
---

# Plan 9.02: Mode-Aware Share Register Population & Auto-Claim Lifecycle

<objective>
Implement and harmonize the mode-specific Share Register population and locking patterns across all acquisition regimes. Mode 1 (CBA) and Mode 2 (RFCTLARR) follow the "Register-First" archetype where Surveyor and Land Clerk transcribe RoR khatians into slices marked `UNCLAIMED`, strictly enforcing that total slice acres $\le$ schedule `available_area`. Mode 6 (Direct Purchase) follows the "Claim-First" archetype where the register starts empty and slices materialize upon registered deed claim verification. Modes 3/4/5 (Govt, Forest, Lease) follow the "Auto-Claim" archetype where department holdings automatically transition to `AUTO_CLAIMED` and `PaymentEligible` upon register lock, bypassing citizen intake straight to M4 Compensation Payroll.

Purpose: Eliminate invalid RoR assumptions across Direct Purchase and Government acquisitions, enforce mathematical slice bounds under BR-30, and automate institutional entitlement handoff.
Output: Refactored `PopulateShareRegisterUseCase`, `LockShareRegisterUseCase`, `/api/claims/share-register` route, and unit test suite `tests/unit/claims/share-register-population-modes.test.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 9 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-6, DEC-40)
- .agent-memory/business-rules.md (BR-9, BR-30, BR-31, BR-34)
- docs/module-data-contracts.md (Contract C4, C5, C7)
- src/core/config/module-codes.config.ts (ACQ_MODE_ID)
- src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts
- src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts
</context>

<tasks>

<task type="auto">
  <name>Harmonize PopulateShareRegisterUseCase and LockShareRegisterUseCase for Multi-Regime Lifecycles</name>
  <files>
    src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts
    src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts
    src/app/api/claims/share-register/route.ts
  </files>
  <action>
    1. In `src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts`:
       - Check `proposal.acq_mode_id`:
         - **Mode 6 (Direct Purchase)**: Do NOT auto-generate RoR slices. Set `created_count = 0`, log `DP mode: share register remains empty until deed claims are verified`, and return Ok.
         - **Mode 1 (CBA) & Mode 2 (RFCTLARR)**:
           - Fetch plot schedules where `del_ts IS NULL`, `acq_status NOT IN ('DROPPED')`, `annexure_state != 'B'`, and `available_area > 0`.
           - For each plot, query verified `master.khatian_plot` and `master.khatian_share`.
           - Filter out ECL-owned or mutated shares (`MUTATED_TO_ECL`).
           - Create one `claims.share_register` row per khatian share with `share_status = 'UNCLAIMED'`, `owner_type = 'CITIZEN'`.
           - Enforce mathematical closure check: sum of created share slices for a schedule must not exceed schedule's `available_area` + 0.0001 (BR-30).
         - **Modes 3, 4, 5 (Govt, Lease, Forest)**:
           - Fetch plot schedules; create share register entries for government/department entity with `owner_type = 'GOVT_DEPARTMENT'`, `dept_code = sched.dept_code || 'REV_DEPT'`, `share_status = 'PENDING_LOCK'`.
    2. In `src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts`:
       - Enforce pre-condition: for Mode 1 & 2, verify register is not empty and all schedule slice sums $\le$ `available_area`.
       - For Mode 6 (DP): Allow lock even if empty, or lock dynamically per verified claim.
       - For Modes 3, 4, 5 (Govt/Forest):
         - On lock, update all department shares from `'PENDING_LOCK'` to `'AUTO_CLAIMED'`.
         - Emit domain event `CLAIM_AUTO_CLAIMED_FOR_GOVT` for each slice.
         - Trigger immediate background reaction or status update to `PaymentEligible` (`source = 'SYSTEM'`), enabling direct inclusion in M4 compensation payroll without citizen intake.
       - Stamp `register_locked_ts = nowEpoch()` on `claims.share_register`.
    3. In `src/app/api/claims/share-register/route.ts`:
       - Ensure `action === 'populate'` and `action === 'lock'` consume the updated UseCases and return descriptive feedback reflecting regime archetypes.

    AVOID: Forcing RoR transcription for Direct Purchase proposals.
    USE: Clean mode branching using `ACQ_MODE_ID` constants, transactional atomicity, and event-driven institutional auto-claiming.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `PopulateShareRegisterUseCase` and `LockShareRegisterUseCase` branch correctly across Modes 1, 2, 6, and 3-5, and TypeScript compiles cleanly.
  </done>
</task>

<task type="auto">
  <name>Author Unit Tests for Multi-Regime Share Register Population</name>
  <files>
    tests/unit/claims/share-register-population-modes.test.ts
  </files>
  <action>
    Author unit tests in `tests/unit/claims/share-register-population-modes.test.ts`:
    1. Test Mode 1 (CBA Act):
       - Verifies that `PopulateShareRegisterUseCase` creates `UNCLAIMED` slices from `khatian_share`.
       - Asserts Annexure B plots are excluded.
       - Asserts that when total slice acres exceeds `available_area`, `LockShareRegisterUseCase` rejects with statutory lock error.
       - Asserts valid slices successfully lock and stamp `register_locked_ts`.
    2. Test Mode 6 (Direct Purchase):
       - Verifies that `PopulateShareRegisterUseCase` leaves the share register empty.
       - Asserts zero synthetic shares created.
    3. Test Modes 3/4/5 (Govt/Forest):
       - Verifies department shares are created with `owner_type = 'GOVT_DEPARTMENT'`.
       - Asserts `LockShareRegisterUseCase` transitions status to `AUTO_CLAIMED` and sets `PaymentEligible` eligibility for M4 payroll read.

    AVOID: Relying on unseeded DB data; use mock repositories or transaction rollback fixtures.
    USE: Vitest test runner with isolated mocks.
  </action>
  <verify>
    npx vitest run tests/unit/claims/share-register-population-modes.test.ts
  </verify>
  <done>
    `tests/unit/claims/share-register-population-modes.test.ts` passes 100% of test assertions.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] Mode 1/2 creates UNCLAIMED slices bounded by schedule `available_area`.
- [ ] Mode 6 maintains an empty register until citizen deed filing.
- [ ] Modes 3-5 executes AUTO_CLAIMED promotion to `PaymentEligible` on lock.
- [ ] `npx vitest run tests/unit/claims/share-register-population-modes.test.ts` passes.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Share register multi-regime lifecycles verified compliant with statutory contracts.
</success_criteria>
