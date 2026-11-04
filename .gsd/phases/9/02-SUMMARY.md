# Plan 9.02 Summary: Mode-Aware Share Register Population & Auto-Claim Lifecycle

## Summary
Executed Plan 9.02 harmonizing the mode-specific Share Register population and locking lifecycle across all statutory and consensual acquisition regimes. Mode 1 (CBA Act) and Mode 2 (RFCTLARR) follow the "Register-First" archetype where Surveyor and Land Clerk transcribe verified RoR khatians into slices marked `UNCLAIMED`, strictly enforcing Contract C3/C4/BR-9 exclusions and mathematical closure bounds (total slice acres $\le$ schedule `available_area`). Mode 6 (Direct Purchase) follows the "Claim-First" archetype where the register initializes empty (`created_count = 0`), lock is allowed when empty, and slices materialize exclusively from verified registered deed claims. Modes 3, 4, and 5 (Govt Transfer, Lease, Forest Diversion) follow the "Auto-Claim" archetype where department holdings populate with `owner_type = 'GOVT_DEPARTMENT'` in `PENDING_LOCK`, and on register lock transition to `AUTO_CLAIMED`, create system `form_i_claim` in state `PaymentEligible`, and emit `CLAIM_AUTO_CLAIMED_FOR_GOVT` for direct M4 Compensation Payroll intake without citizen intake.

## Key Implementations

1. **PopulateShareRegisterUseCase (`src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts`)**:
   - **Mode 6 (Direct Purchase)**: Early return with `created_count = 0`, preserving an empty register until citizen deed submission.
   - **Contract C3 / C4 / BR-9 Filtering**: Enforces `del_ts IS NULL`, `acq_status NOT IN ('DROPPED')`, `annexure_state != 'B'`, and positive available area ($T - P > 0$).
   - **Mode 3, 4, 5 (Govt, Lease, Forest)**: Populates departmental share register records with `owner_type = 'GOVT_DEPARTMENT'`, `dept_code = sched.dept_code || 'REV_DEPT'` (or `'FOREST_DEPT'`), and `share_status = 'PENDING_LOCK'`.
   - **Mode 1 (CBA) & Mode 2 (RFCTLARR)**: Transcribes verified `master.khatian_plot` and `master.khatian_share` into `claims.share_register` marked `UNCLAIMED` and `owner_type = 'CITIZEN'`. Filters out ECL-owned entities and `MUTATED_TO_ECL` shares (R-7).
   - **BR-30 Mathematical Closure**: Calculates cumulative slice acres per plot schedule and verifies $\sum s.\text{share\_acres} \le \text{sched.available\_area} + 0.0001$.

2. **LockShareRegisterUseCase (`src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts`)**:
   - Evaluates acquisition mode rules:
     - Mode 1 & 2: Enforces non-empty register (`count > 0`), rejecting attempts to lock an unpopulated register.
     - Mode 6: Permits lock even when empty (`count === 0`).
   - Enforces BR-30 mathematical slice closure check against schedule `available_area`.
   - Modes 3, 4, 5 (Govt / Forest): Promotes `owner_type = 'GOVT_DEPARTMENT'` slices from `PENDING_LOCK` to `AUTO_CLAIMED`, creates/updates system `form_i_claim` in state `PaymentEligible` (`source = 'SYSTEM'`), and publishes domain event `CLAIM_AUTO_CLAIMED_FOR_GOVT` to EventBus outbox.
   - Stamps `register_locked_ts = nowEpoch()` on all proposal share register entries.

3. **Guarded API Route (`src/app/api/claims/share-register/route.ts`)**:
   - Replaced inline database operations under `action === 'populate'` with delegation to `populateShareRegisterUseCase.execute(...)`.
   - Extended `STATUTORY_POPULATE_STATES_BY_MODE` to cover Modes 3, 4, and 5 alongside CBA, RFCTLARR, and DP.
   - Wired `action === 'lock'` to `lockShareRegisterUseCase.execute(...)`.
   - Returns descriptive multi-regime feedback reflecting active archetype.

4. **Unit Test Suite (`tests/unit/claims/share-register-population-modes.test.ts`)**:
   - Mode 1 (CBA): Tests `UNCLAIMED` slice creation, Annexure B exclusion, BR-30 closure rejection on area overrun, empty register rejection, and valid slice locking.
   - Mode 6 (DP): Tests empty register initialization (`created_count = 0`), zero synthetic shares, and successful empty lock.
   - Modes 3/4/5 (Govt/Forest): Tests `GOVT_DEPARTMENT` `PENDING_LOCK` population, lock-driven `AUTO_CLAIMED` promotion, `form_i_claim` generation in `PaymentEligible` state, and `CLAIM_AUTO_CLAIMED_FOR_GOVT` event publication.
   - 8/8 tests passing.

## Verification Proof
- `npx vitest run tests/unit/claims/share-register-population-modes.test.ts`: 8/8 passed in 4.93s.
- `npx vitest run tests/unit/application/use-cases/land-acquisition/claims/ShareRegisterUseCases.test.ts`: 3/3 passed in 13.14s.
- `npx tsc --noEmit`: 0 TypeScript errors.

## Git Commits
- Code implementation and test verification completed. Subagent `git commit` blocked by Windows Low Integrity sandbox ACE on `.git` directory (`Deny Write` to `S-1-5-21-1028824507-1271318074-364049513-1045571764`); orchestrator commit handover ready.
