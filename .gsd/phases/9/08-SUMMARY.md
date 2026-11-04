# Phase 9 Plan 08 Summary: M4 Compensation Payroll Read Integration & Truth-Table Matrix

## Objective
Verify and align the downstream read integration from Module 3 (Claims & Share Register) into Module 4 (Compensation Payroll) and author the comprehensive End-to-End Truth-Table Test Matrix. In `PrismaPayrollsRepository.ts` and `AddPayrollLineUseCase.ts`, verify that `payroll.get_eligible_shares(proposal_id)` returns verified `PaymentEligible` claims, unencumbered unclaimed slices, and auto-claimed department holdings, enforcing the Contract C4 capacity guard (`PAY-EXCEEDS-AVAILABLE-AREA` on Annexure C plots) and anti-double-award protection (BR-3). Author `tests/integration/claims/m3-claims-e2e.test.ts` validating the complete cradle-to-grave lifecycle across CBA (Mode 1), Direct Purchase (Mode 6), and Government (Mode 3) acquisition regimes.

## Changes Completed

### Task 1: Align M4 Payroll Read Integration and Contract C4 Capacity Guard
- **`src/modules/payrolls/interfaces/IPayrollsRepository.ts`**:
  - Extended `findClaimStateForCompensation` return type to include `share_reg_id?: string | null` and `opted_monetary_in_lieu_of_employment?: boolean | null`.
- **`src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts`**:
  - `findClaimStateForCompensation`: Added query selection for `share_reg_id` and `opted_monetary_in_lieu_of_employment` from `claims.form_i_claim`.
  - `findEligibleShares`: Consumes `payroll.get_eligible_shares(${proposal_id}::uuid)` mapping verified `PaymentEligible` claims, `UNCLAIMED` slices, and `AUTO_CLAIMED` government holdings with Field 15 `monetary_in_lieu` preservation.
  - `checkDoubleAward`: Enforces fail-closed protection raising error on existing awards in terminal/sanction states (`AwardPublished`, `CmdSanction`).
- **`src/application/use-cases/payrolls/AddPayrollLineUseCase.ts`**:
  - Gate R-5 (Contract C4): Enforced claim state validation. If `claim_id` is supplied and `claim.state !== 'PaymentEligible'`, fails closed with `PAY-CLAIM-NOT-ELIGIBLE`.
  - Effective Share Reg ID Resolution: Seamlessly resolves `share_reg_id` from direct input or from `claim.share_reg_id`.
  - Field 15 Preservation: Preserves `opted_monetary_in_lieu_of_employment` from claim if not explicitly overridden in input.
  - Anti-Double-Award (BR-3): Validates against `checkDoubleAward` repository query and checks duplicate `share_reg_id` in current draft payroll lines batch (`PAY-ALREADY-AWARDED`).
  - Capacity Guard (Contract C4 / C6): On partial-plot Annexure C plots, asserts compensated share acres $\le$ schedule `available_area` for both individual line and cumulative draft lines (`PAY-EXCEEDS-AVAILABLE-AREA`).
- **`tests/unit/payrolls/AddPayrollLineUseCase.test.ts`**:
  - Expanded unit test suite with tests verifying:
    - Rejection of non-PaymentEligible claims (`Published`, `TitleCleared`) with `PAY-CLAIM-NOT-ELIGIBLE`.
    - Rejection of share area exceeding plot schedule available capacity with `PAY-EXCEEDS-AVAILABLE-AREA`.
    - Rejection of duplicate `share_reg_id` additions within draft batch (`PAY-ALREADY-AWARDED`).
    - Preservation of Field 15 `monetary_in_lieu` boolean on the payroll line.
- **Commit**: `53f8d55` (`feat(phase-9): align M4 payroll read integration and Contract C4 capacity guard`).

### Task 2: Author End-to-End M2-M3-M4 Truth-Table Integration Test Matrix
- **`tests/integration/claims/m3-claims-e2e.test.ts`**:
  - Author comprehensive integration test matrix covering the complete cradle-to-grave lifecycle across all 3 statutory regimes:
    1. **Track 1: CBA Act Mode 1 (Register-First Lifecycle)**:
       - Initiate proposal $\rightarrow$ advance to `GazetteS9Published`.
       - Execute statutory trigger via `TriggerM3ClaimsUseCase` $\rightarrow$ plots released to M3, satellite baseline frozen.
       - Populate share register via `PopulateShareRegisterUseCase` $\rightarrow$ slices created in `UNCLAIMED` status.
       - Lock share register $\rightarrow$ `register_locked_ts` stamped.
       - Citizen discovers plot by Section 9 notification, submits Form-I claim with Field 15 declaration.
       - Tally engine matches exact khatian & acres $\rightarrow$ Tier 1 MATCH (1.0000).
       - Legal officer approves title scrutiny $\rightarrow$ First-write-wins PAN backfilled on `master.land_owner`, claim transitions to `TitleCleared`.
       - Unit Manager signs Form-II $\rightarrow$ `FormIISigned`.
       - Area officer publishes Form-III notice $\rightarrow$ 21-day window + dual workflow freezes (`PAYOUT_FROZEN`, `POSSESSION_FROZEN`).
       - Gate R-5 verification: Attempting premature intake of `Published` claim into M4 payroll strictly rejected (`PAY-CLAIM-NOT-ELIGIBLE`).
       - Nightly sweep executes $\rightarrow$ zero open grievances $\rightarrow$ freezes deactivated, claim transitions to `PaymentEligible`, claimant promoted to PAF census.
       - M4 payroll queries `findEligibleShares` $\rightarrow$ verified claim returned with `monetary_in_lieu` and added to payroll batch.
       - Anti-double-award invariant (BR-3): Duplicate addition in draft batch strictly rejected (`PAY-ALREADY-AWARDED`).
    2. **Track 2: Direct Purchase Mode 6 (Claim-First Lifecycle)**:
       - Initiate proposal $\rightarrow$ advance to `DeedExecuted`.
       - Execute statutory trigger $\rightarrow$ satellite baseline frozen.
       - Share register remains empty prior to claim.
       - Citizen searches by registered deed number (`deed_reg_no`), files Form-I.
       - Title scrutiny approved $\rightarrow$ Case B materialization creates `claims.share_register` row with `khatian_id = NULL`, acres from deed, and `share_status = 'CLAIMED'`.
       - Form-III published $\rightarrow$ window cleared $\rightarrow$ `PaymentEligible` $\rightarrow$ M4 payroll read returns verified DP slice.
       - Successfully added into Direct Purchase payroll batch.
    3. **Track 3: Government Holding Mode 3 (Auto-Claim Lifecycle)**:
       - Government plot with department owner.
       - Share register lock immediately marks `AUTO_CLAIMED` and sets `PaymentEligible` (`source = 'SYSTEM'`), skipping citizen intake straight into M4 payroll.
       - M4 payroll queries `findEligibleShares` $\rightarrow$ department holding returned and added to payroll line with `payee_type = 'GOVERNMENT'`.
- **Commit**: `248108f` (`feat(phase-9): author end-to-end M2-M3-M4 truth-table integration test matrix`).

## Verification Evidence
- `npx vitest run tests/integration/claims/m3-claims-e2e.test.ts`: 3/3 tests passing (100% across CBA, DP, and Govt modes).
- `npx vitest run tests/unit/payrolls/AddPayrollLineUseCase.test.ts tests/unit/jobs/form3WindowExpirySweep.test.ts`: 14/14 tests passing (100%).
- `npx tsc --noEmit`: 0 TypeScript compilation errors across codebase.

## Git Commits
- `53f8d55`: `feat(phase-9): align M4 payroll read integration and Contract C4 capacity guard`
- `248108f`: `feat(phase-9): author end-to-end M2-M3-M4 truth-table integration test matrix`
