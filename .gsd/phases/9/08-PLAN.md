---
phase: 9
plan: "08"
wave: 5
depends_on: ["06", "07"]
files_modified:
  - src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts
  - src/application/use-cases/payrolls/AddPayrollLineUseCase.ts
  - tests/integration/claims/m3-claims-e2e.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "payroll.get_eligible_shares(proposal_id) successfully reads PaymentEligible Form-I claims, unclaimed slices, and auto-claimed government shares."
    - "AddPayrollLineUseCase enforces anti-double-award checks (BR-3) and Contract C4 capacity guards on partial-plot Annexure C plots."
    - "End-to-end integration test verifies the full M2 -> M3 -> M4 chain across CBA (Mode 1), Direct Purchase (Mode 6), and Government (Mode 3) regimes."
  artifacts:
    - "src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts verified and aligned with get_eligible_shares contract."
    - "src/application/use-cases/payrolls/AddPayrollLineUseCase.ts enforces claim PaymentEligible gating and available area capacity."
    - "tests/integration/claims/m3-claims-e2e.test.ts executes parameterized truth-table test covering all 3 regime paths."
---

# Plan 9.08: M4 Compensation Payroll Read Integration & Truth-Table Matrix

<objective>
Verify and align the downstream read integration from Module 3 (Claims & Share Register) into Module 4 (Compensation Payroll) and author the comprehensive End-to-End Truth-Table Test Matrix. In `PrismaPayrollsRepository.ts` and `AddPayrollLineUseCase.ts`, verify that `payroll.get_eligible_shares(proposal_id)` returns verified `PaymentEligible` claims, unencumbered unclaimed slices, and auto-claimed department holdings, enforcing the Contract C4 capacity guard (`PAY-EXCEEDS-AVAILABLE-AREA` on Annexure C plots) and anti-double-award protection (BR-3). Author `tests/integration/claims/m3-claims-e2e.test.ts` validating the complete cradle-to-grave lifecycle across CBA, Direct Purchase, and Government acquisition modes.

Purpose: Guarantee seamless downstream financial intake into Module 4 without orphaned claims, double-payments, or capacity overruns, mathematically proving system stability.
Output: Aligned payroll repository and use case logic, and comprehensive integration test suite `tests/integration/claims/m3-claims-e2e.test.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 9 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-6, DEC-17)
- .agent-memory/business-rules.md (BR-2, BR-3, BR-9, BR-33, BR-34)
- docs/module-data-contracts.md (Contract C4, C6, C7)
- src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts
- src/application/use-cases/payrolls/AddPayrollLineUseCase.ts
- db/migrations/M42_compensation_payroll_m4_remediation.sql
</context>

<tasks>

<task type="auto">
  <name>Align M4 Payroll Read Integration and Contract C4 Capacity Guard</name>
  <files>
    src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts
    src/application/use-cases/payrolls/AddPayrollLineUseCase.ts
  </files>
  <action>
    1. In `src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts`:
       - Verify `findEligibleShares`:
         - Consumes `payroll.get_eligible_shares(${proposal_id}::uuid)`.
         - Maps `share_reg_id`, `owner_id`, `owner_name`, `pan_last4`, `payee_type`, `plot_no`, `khatian_no`, `share_acres`, `share_status`, `claim_id`, `monetary_in_lieu`, `already_in_payroll`.
         - Ensures `PaymentEligible` Form-I claims are returned alongside unencumbered `UNCLAIMED` slices and `AUTO_CLAIMED` government holdings.
       - Enforce fail-closed behavior on `checkDoubleAward`: raises error on duplicate award rather than silently permitting double payment.
    2. In `src/application/use-cases/payrolls/AddPayrollLineUseCase.ts`:
       - Verify Gate R-5 (Contract C4):
         - When `claim_id` is passed, asserts `claim.state === 'PaymentEligible'`. If in earlier state (`Published`, `TitleCleared`), rejects with `PAY-CLAIM-NOT-ELIGIBLE`.
       - Verify Capacity Guard:
         - On Annexure C plots, asserts compensated share acres $\le$ schedule `available_area` (`PAY-EXCEEDS-AVAILABLE-AREA`).
       - Enforce Field 15: preserves `monetary_in_lieu` boolean on the resulting payroll line.

    AVOID: Allowing non-PaymentEligible claims into compensation payroll awards.
    USE: Fail-closed contract validation and Decimal.js arithmetic.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `PrismaPayrollsRepository.ts` and `AddPayrollLineUseCase.ts` correctly validate `PaymentEligible` claim states and enforce capacity bounds with zero TypeScript compilation errors.
  </done>
</task>

<task type="auto">
  <name>Author End-to-End M2-M3-M4 Truth-Table Integration Test Matrix</name>
  <files>
    tests/integration/claims/m3-claims-e2e.test.ts
  </files>
  <action>
    Author comprehensive integration test in `tests/integration/claims/m3-claims-e2e.test.ts`:
    1. **Track 1: CBA Act Mode 1 (Register-First)**:
       - Initiate proposal $\rightarrow$ advance to `GazetteS9Published`.
       - Execute statutory trigger via `TriggerM3ClaimsUseCase` $\rightarrow$ plots released to M3, satellite baseline frozen.
       - Populate share register via `PopulateShareRegisterUseCase` $\rightarrow$ slices created in `UNCLAIMED` status.
       - Lock share register $\rightarrow$ `register_locked_ts` stamped.
       - Citizen discovers plot by Section 9 notification, submits Form-I claim with Field 15 declaration.
       - Tally engine matches exact khatian & acres $\rightarrow$ Tier 1 MATCH (1.0000).
       - Legal officer approves title scrutiny $\rightarrow$ First-write-wins PAN backfilled on `master.land_owner`, claim transitions to `TitleCleared`.
       - Unit Manager signs Form-II $\rightarrow$ `FormIISigned`.
       - Area officer publishes Form-III notice $\rightarrow$ 21-day window + dual workflow freezes (`PAYOUT_FROZEN`, `POSSESSION_FROZEN`).
       - Nightly sweep executes $\rightarrow$ zero open grievances $\rightarrow$ freezes deactivated, claim transitions to `PaymentEligible`, claimant promoted to PAF census.
       - M4 payroll queries `findEligibleShares` $\rightarrow$ verified claim returned with `monetary_in_lieu` and added to payroll batch.
    2. **Track 2: Direct Purchase Mode 6 (Claim-First)**:
       - Initiate proposal $\rightarrow$ advance to `DeedExecuted`.
       - Execute statutory trigger $\rightarrow$ satellite baseline frozen.
       - Share register remains empty prior to claim.
       - Citizen searches by registered deed number (`deed_reg_no`), files Form-I.
       - Title scrutiny approved $\rightarrow$ Case B materialization creates `claims.share_register` row with `khatian_id = NULL`, acres from deed, and `share_status = 'CLAIMED'`.
       - Form-III published $\rightarrow$ window cleared $\rightarrow$ `PaymentEligible` $\rightarrow$ M4 payroll read.
    3. **Track 3: Government Holding Mode 3 (Auto-Claim)**:
       - Government plot with department owner.
       - Share register lock immediately marks `AUTO_CLAIMED` and sets `PaymentEligible` (`source = 'SYSTEM'`), skipping citizen intake straight into M4 payroll.

    AVOID: Shallow smoke tests; test every state transition, freeze activation/release, and data contract.
    USE: Vitest with clean mock/database isolation.
  </action>
  <verify>
    npx vitest run tests/integration/claims/m3-claims-e2e.test.ts
  </verify>
  <done>
    `tests/integration/claims/m3-claims-e2e.test.ts` passes 100% of end-to-end truth-table assertions across all 3 tracks.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] M4 payroll read returns `PaymentEligible` claims, unclaimed shares, and auto-claimed holdings.
- [ ] Double-awards and available area capacity violations are rejected.
- [ ] `tests/integration/claims/m3-claims-e2e.test.ts` passes for CBA, DP, and Govt modes.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Complete end-to-end M2 -> M3 -> M4 workflow verified and pinned.
</success_criteria>
