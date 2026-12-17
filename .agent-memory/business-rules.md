# COALRR Business Rules & Invariants Registry

> **Protocol**: Append-Only. Rules once recorded are never deleted. If a rule is altered or retired by statutory amendment or PRD revision, record a formal `SUPERSEDED` entry referencing the change request.
> **Authoritative Single Source of Truth (SSoT)** for system business invariants, statutory mandates, calculation precision, and boundary gates.

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

## Active Business Rules (BR-1 through BR-20)

### BR-1: One Job per PAN Lifetime Limit
- **Category**: Statutory Employment / Anti-Fraud Invariant
- **Rule Statement**: A citizen identified by their permanent account number (PAN) is entitled to at most one employment appointment across all CIL subsidiaries, projects, mines, and calendar years for all time.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Table: `disbursement.entitlement_ledger` (`delta_type = 'JOB_CONSUMED'`)
  - Trigger Guard: `disbursement.trg_no_duplicate_job` invoking `chk_no_duplicate_job()`
  - Application Gate: `src/application/use-cases/employment/CheckApplicationGatesUseCase.ts` (Gate ⑥ rejects if `JOB_CONSUMED` count > 0)
  - Stored Procedure: `employment.appoint_nominee`
  - Integration Test: `tests/integration/employment/concurrent-appointment.test.ts`
- **Enforcement Layer**: Triple-layer (PostgreSQL Trigger + Stored Proc + Application Gate)
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-2: Money OR Job Entitlement Burn (XOR Invariant)
- **Category**: Land Entitlement / Statutory Rights Protection
- **Rule Statement**: For any land share, accepting monetary compensation in lieu of employment irrevocably exhausts employment eligibility for that share (XOR: Money $\oplus$ Job). Claimants choosing statutory employment eligibility (`monetary_in_lieu = false`) retain nomination rights untouched upon receiving land valuation compensation.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Table: `disbursement.entitlement_ledger` (`delta_type = 'AREA_EXHAUSTED_MONETARY'`)
  - Share Register: `claims.share_register` (`status = 'EXHAUSTED_MONETARY'`)
  - Stored Procedure: `disbursement.exhaust_for_monetary(p_share_reg_id, p_proposal_id, p_actor, p_amount)`
  - Application Use Case: `src/application/use-cases/disbursement/ExecuteDisbursementPaymentUseCase.ts` (invokes XOR burn strictly on `line.monetary_in_lieu === true`; executed inside `ITransactionManager.runInTransaction` per DEC-17)
  - Unit Test: `tests/unit/employment/xor-revocation.test.ts`
- **Enforcement Layer**: Application Use Case + Entitlement Ledger Trigger + Ambient Transaction Boundary (DEC-17)
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-3: Single Payment per Payroll Line (Double-Pay Prevention)
- **Category**: Financial Anti-Fraud / Ledger Invariant
- **Rule Statement**: A compensation payroll line or R&R payroll line can be paid exactly once. Re-executing an existing line or creating multiple payment orders for the same payee entitlement is rejected at the database level.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Constraint: `disbursement.form_d_ledger` carries `CONSTRAINT form_d_ledger_idempotency_key_key UNIQUE (idempotency_key)`
  - Statutory Certificate: 4-signature anti-duplication certificate signed via `src/application/use-cases/payrolls/SignAntiDuplicationCertUseCase.ts`
  - Unit Test: `tests/unit/payrolls/SignAntiDuplicationCertUseCase.test.ts`
- **Enforcement Layer**: PostgreSQL Unique Constraint + Anti-Duplication Certification Ceremony
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-4: Possession-Before-Payment Sequence & RFCTLARR §38 / Mode 6 Specialization
- **Category**: Acquisition Sequence / Statutory Mandate
- **Rule Statement**: In statutory acquisition modes (CBA Act Mode 1), compensation disbursement cannot be released until physical land possession is formally executed and locked (`SIGNED_LOCKED`) on `possession.record`. For Direct Purchase (Mode 6), possession pre-condition is bypassed in favor of registered sale deed verification (`deed_reg_no IS NOT NULL`); missing deed registration blocks payment. For RFCTLARR (Mode 2), pursuant to Section 38(1) of RFCTLARR Act 2013, compensation and R&R entitlements must be disbursed or deposited into Collector/Treasury Escrow (`COLLECTOR_DEPOSIT` / `TREASURY_ESCROW`) *before* physical possession can be taken; the convergence gate allows statutory escrow deposit orders without requiring prior physical possession, and once settled, satisfies the prerequisite for taking physical possession in Module 9.
- **Verification Status**: **HOLDS** (Enhanced & Verified 2026-11-26)
- **Code & Catalog Evidence**:
  - PostgreSQL Procedure: `disbursement.check_convergence(order_id)` (M80) checks `deed_reg_no` for Mode 6 and allows §38 advance deposit bypass for Mode 2
  - PostgreSQL Procedure: `possession.check_unlock_gate(proposal_id)` (M80) requires `v_payment` (`SECTION_38_DEPOSIT_PENDING`) for Mode 2 possession unlock
  - Application Gate: `src/application/use-cases/disbursement/VerifyDisbursementConvergenceUseCase.ts` & `src/application/use-cases/disbursement/CheckConvergenceUseCase.ts`
  - Domain Entity: `src/domain/entities/disbursement/DisbursementOrder.ts`
  - Workflow Guard: `src/core/workflow/guards/DisbursementConvergenceGuard.ts`
  - Unit Test: `tests/unit/disbursement/VerifyDisbursementConvergenceUseCase.test.ts`
- **Enforcement Layer**: PostgreSQL Convergence Guard + Unlock Gate Procedure + Application Use Cases + Domain Invariants
- **Last Verified**: 2026-11-26

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-5: Per-Payee Convergence Isolation
- **Category**: Disbursement Architecture / Pipeline Resilience
- **Rule Statement**: Payment convergence is evaluated strictly per-order and per-line. An unencumbered landowner's payment is never blocked by an unrelated family's R&R objection, dispute, or incomplete survey.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Query: `disbursement.check_convergence(order_id)` uses JSONB array containment (`plots @> '[{"schedule_id": ...}]'`) to isolate only the target payee's schedules
  - Application Use Case: `src/application/use-cases/disbursement/CheckConvergenceUseCase.ts`
  - Smoke Test: `tests/integration/payroll-fork-join.smoke.test.ts`
- **Enforcement Layer**: Stored Procedure Query Isolation
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-6: Append-Only Immutable Financial Ledger
- **Category**: Accounting Integrity / Statutory Compliance
- **Rule Statement**: Financial ledgers (`disbursement.form_d_ledger` and `disbursement.entitlement_ledger`) are strictly append-only. No UPDATE or DELETE operations are permitted under any operational condition. Corrections require explicit append-only reversal entries with negative values and `REV:` prefixed idempotency keys.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Architecture: `REVOKE UPDATE, DELETE ON disbursement.form_d_ledger`
  - Cryptographic Chain: Trigger `trg_ledger_hash` calls `compute_ledger_hash()` calculating SHA-256 hash chaining `row_hash` from `prev_hash`
  - Application Architecture: Clean repository contracts contain no update/delete methods; atomic writes coordinated via `ITransactionManager` (DEC-17)
  - Unit Test: `tests/unit/documents/audit.test.ts`
- **Enforcement Layer**: PostgreSQL Privilege Grants + Cryptographic Hash Trigger + Application Repository + Ambient Transaction Manager (DEC-17)
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-7: Atomic Job Serial Allocation under Project Row-Lock
- **Category**: Concurrency Control / Quota Integrity
- **Rule Statement**: Allocation of permanent employment serial codes (`JOB/<proj_cd>/<seq>`) must be executed within an atomic database transaction that acquires an exclusive row-level lock (`SELECT ... FOR UPDATE`) on `master.project(proj_cd)` to guarantee sequential numbers without race conditions or quota overruns.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Stored Procedure: `employment.appoint_nominee` acquires `FOR UPDATE` lock on `master.project`
  - Sequence Table: `employment.job_serial_sequence`
  - Concurrency Test: `tests/integration/employment/concurrent-appointment.test.ts`
- **Enforcement Layer**: PostgreSQL Row-Level Lock inside Stored Procedure
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-8: Statutory 21-Day Publication Notice Window
- **Category**: Public Transparency / Due Process
- **Rule Statement**: All land acquisition compensation awards and nominee employment lists must remain published in the public domain for a minimum statutory notice period of 21 days before execution. During this window, `workflow_freeze` blocks premature payment or appointment.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Table: `disbursement.workflow_freeze` (`freeze_type IN ('COMPENSATION_FROZEN', 'EMPLOYMENT_FROZEN')`)
  - Background Jobs: `src/core/jobs/handlers/compensationWindowSweep.job.ts` and `employmentPublicationSweep.job.ts`
  - Unit Test: `tests/unit/employment/nomination-eligibility.test.ts`
- **Enforcement Layer**: Database Workflow Freeze Table + Scheduled Background Sweep Jobs
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-9: Annexure A/B/C Plot Classification & Golden Invariant
- **Category**: Land Acquisition Invariant / Mathematical Precision
- **Rule Statement**: Every plot in a proposal's schedule is classified based on gross RoR area $T$ and prior purchases $P$: Annexure A ($P = 0$), Annexure B ($P > 0$), and Annexure C ($T - P$). Across all statements, the Golden Invariant $\sum \text{Annexure B Area} + \sum \text{Annexure C Area} \equiv \sum \text{Gross RoR Area } (T)$ holds with 0.0000 acre tolerance.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Stored Generated Columns: `acquisition.plot_schedule.available_area` (`is_generated = 'ALWAYS' AS (total_ror_area - previously_purchased_area) STORED`) and `annexure_state` (`is_generated = 'ALWAYS' AS (CASE WHEN previously_purchased_area = 0 THEN 'ANNEXURE_A' WHEN previously_purchased_area >= total_ror_area THEN 'ANNEXURE_B' ELSE 'ANNEXURE_C' END) STORED`)
  - Range Check: `chk_previously_purchased_area_range`
  - Unit Test: `tests/unit/modules/land-acquisition/AnnexureClassification.test.ts`
- **Enforcement Layer**: PostgreSQL Stored Generated Columns + DB CHECK Constraint
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-10: Nominee Pool Threshold Requirement ($\ge 2.0000$ Acres)
- **Category**: Employment Entitlement / Land Pooling
- **Rule Statement**: Small landowners may pool contiguous or project-associated land shares into a collective nominee pool. A nominee application can only transition to `THRESHOLD_MET` when cumulative active pooled acreage reaches or exceeds exactly $2.0000$ acres.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Table: `employment.nominee_pool` (`pooled_acreage`, `status`)
  - Contribution Table: `employment.nominee_pool_contribution` (`share_acres`, `status = 'ACTIVE'`)
  - Trigger: `trg_nominee_pool_progress` auto-aggregates active contribution acreage
  - Unit Test: `tests/unit/employment/pool-threshold.test.ts`
- **Enforcement Layer**: PostgreSQL Trigger + Status Machine Check
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-11: Mandatory Pre-Employment Female Nominee Counselling
- **Category**: Statutory Safeguard / Gender Protection
- **Rule Statement**: Where a nominated candidate for colliery employment is female (`nominee_gender = 'F'`), statutory Form-XXIII counselling by the General Manager must be conducted and documented in `female_counselling_data` before the appointment transaction is permitted.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Column: `employment.application.female_counselling_data`
  - Gate Evaluation: `src/application/use-cases/employment/CheckApplicationGatesUseCase.ts` (Gate ⑤)
  - Stored Procedure: `employment.appoint_nominee` raises `ERR_FEMALE_COUNSELLING_REQUIRED` if female nominee lacks counselling record
  - Unit Test: `tests/unit/employment/nomination-eligibility.test.ts`
- **Enforcement Layer**: PostgreSQL Stored Procedure + Application Gate
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-12: Four-Eyes Dual Control on Payment Execution
- **Category**: Financial Governance / Segregation of Duties
- **Rule Statement**: Execution of disbursement orders strictly requires explicit prior approval from the Area Finance Manager (`status = 'FINANCE_APPROVED'`). Direct execution from `DRAFT`, `CONVERGENCE_VERIFIED`, or `FAILED_EXECUTION` states is rejected.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Application Gate: `src/application/use-cases/disbursement/ExecuteDisbursementPaymentUseCase.ts` enforces `order.status === 'FINANCE_APPROVED'`
  - Approval Use Case: `src/application/use-cases/disbursement/ApproveDisbursementOrderUseCase.ts`
  - Integration Test: `tests/integration/payroll-fork-join.smoke.test.ts`
- **Enforcement Layer**: Application Use Case State Machine Guard
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-13: Tribunal Transformation for Disputed Claims
- **Category**: Dispute Handling / Operations Continuity
- **Rule Statement**: Disputed land claims (e.g. title lawsuits between heirs) must not halt physical possession for coal mining. Disputed orders are transformed to `TRIBUNAL` payee type, stripping personal bank details and routing funds into the District Legal Tribunal court account (`master.court_account`), updating claim status to `'TribunalDeposited'`.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Application Use Case: `src/application/use-cases/disbursement/TransformToTribunalUseCase.ts`
  - Database Table: `disbursement.order` (`payee_type = 'TRIBUNAL'`, `court_id`), `claims.form_i_claim` (`status = 'TribunalDeposited'`)
  - Unit Test: `tests/unit/workflow/WorkflowSnapshotRouteAndService.test.ts`
- **Enforcement Layer**: Application Transformation Service + DB Court Account
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-14: Sensitive PII Encryption & Canonical PAN Hashing
- **Category**: Data Privacy / DPDP Act 2023 Compliance
- **Rule Statement**: Bank account details (account number, IFSC code, branch) must be encrypted using authenticated AES-256-GCM. PAN numbers must never be stored as plaintext; identity derivation is strictly deterministic HMAC-SHA256 (`pan_hash = sha256('PAN:' + upper(trim(pan)))`). PAN hash columns are never foreign-keyed.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Crypto Service: `src/core/security/IdentityCryptoService.ts`
  - Database Columns: `master.land_owner.pan_hash`, `citizen.account.pan_hash`, `disbursement.order.bank_details_enc`
  - Unit Test: `tests/unit/domain/value-objects/PanNumber.test.ts`
- **Enforcement Layer**: Cryptographic Domain Service + Zod Transformers
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-15: Super Administrator Wildcard Privilege Separation
- **Category**: RBAC Security / Least Privilege
- **Rule Statement**: The `'*'` wildcard permission is strictly reserved for the `Super Administrator` system role. Executive roles (including `Director`) hold comprehensive domain authority but are strictly excluded from `'*'` and `'role.manage'`, maintaining strict segregation between operational authority and RBAC security administration.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Role Seed: `prisma/seed/role.seed.ts`
  - Authorization Guards: `src/core/authorization/utils/auth-user-guards.ts` (`isPrivileged`)
  - Unit Test: `tests/unit/core/authorization/rbac-invariants.test.ts`
- **Enforcement Layer**: RBAC Middleware + Seed Invariants
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-16: Form-IV Dual-Signoff Physical Possession Locking
- **Category**: Physical Possession / Statutory Handover
- **Rule Statement**: Handing and taking over physical possession requires dual execution of Form-IV on ₹10 stamp paper: digital endorsement by the Colliery/Mine Manager followed by physical signing by the District Collector/Revenue Authority. Once dual sign-off is complete, `possession.record` transitions to immutable `SIGNED_LOCKED`. Any post-lock boundary corrections or resurveys must proceed through an atomic amendment chain (`SupersedePossessionRecordUseCase`, DEC-17).
- **Verification Status**: **HOLDS** (Re-verified 2026-10-09 post-Module 5 overhaul)
- **Code & Catalog Evidence**:
  - Database Table: `possession.record` (`status = 'SIGNED_LOCKED'`, `collector_signed`, `collector_signed_name`, `collector_signed_date`, `collector_proof_file_id`, `superseded_by`)
  - Application Use Cases: `DispatchPossessionUseCase.ts`, `RecordWebFieldInspectionUseCase.ts`, `VerifyGeotagUseCase.ts`, `RecordCollectorPaperSignUseCase.ts`, `LockPossessionUseCase.ts`, `SupersedePossessionRecordUseCase.ts`
  - UI Modals: `FieldInspectionModal.tsx`, `RecordCollectorSignModal.tsx`, `SignLockPossessionModal.tsx`
  - Unit Tests: `tests/unit/possession/lock-possession.test.ts` (6 tests), `tests/unit/possession/m5-usecases.test.ts` (12 tests)
- **Enforcement Layer**: Possession Record State Machine + Signature Audit (`Audit.logCustomAction`) + PostgreSQL Immutability Trigger (`on_possession_locked`)
- **Last Verified**: 2026-10-09

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-17: Satellite Baseline Freeze Anti-Fraud Gate
- **Category**: Anti-Fraud / Valuation & Possession Integrity
- **Rule Statement**: High-resolution satellite imagery captured at the Section 9/19 statutory notification date establishes the immovable baseline in `master.satellite_freeze`. Any physical structures erected after this freeze date detected via GIS differential analysis are disqualified from compensation. In Module 5 field inspection, on-ground PAF census structures are cross-referenced against `master.satellite_freeze` via PostGIS-free in-memory ray-casting; unvacated standing structures transition the record to `INCOMPLETE`, blocking Form-IV execution.
- **Verification Status**: **HOLDS** (Re-verified 2026-10-09 post-Module 5 overhaul)
- **Code & Catalog Evidence**:
  - Database Table: `master.satellite_freeze`, `possession.record` (`structure_check`, `freeze_diff`, `status`)
  - Repository & Use Cases: `PrismaPossessionRepository.checkFreezeDiff`, `RecordWebFieldInspectionUseCase.ts`, `LockPossessionUseCase.ts`
  - Unit Tests: `tests/unit/possession/possession-gate.test.ts` (14 tests), `tests/unit/possession/lock-possession.test.ts` (6 tests), `tests/unit/possession/m5-usecases.test.ts` (12 tests)
- **Enforcement Layer**: In-Memory Polygon Ray-Casting + Possession Record State Machine Guard + Valuation Checklist
- **Last Verified**: 2026-10-09

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-18: PAF Family Census Lock Prerequisite for R&R Payroll
- **Category**: Rehabilitation & Resettlement / Census Integrity
- **Rule Statement**: R&R compensation and entitlement lines can only be calculated and approved when the corresponding Project Affected Family record in `paf.paf_family` is in `LOCKED` status with verified family member census.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Table: `paf.paf_family` (`status = 'LOCKED'`), `paf.paf_card`
  - Application Use Case: `src/application/use-cases/rnr-payrolls/CreateRnrPayrollUseCase.ts`
  - Unit Test: `tests/unit/rnr-payrolls/rnr-calculation.test.ts`
- **Enforcement Layer**: R&R Payroll Use Case Validation
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-19: Foreign Key Column Name Identity Convention
- **Category**: Database Architecture / Schema Consistency
- **Rule Statement**: Every foreign key column in the PostgreSQL catalog must identically match the column name of the target primary key it references: $\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$. Bare `id` primary keys are forbidden; approved exceptions are strictly limited to self-referential hierarchies (`parent_id`, `superseded_by`) and actor tracking (`entry_by`, `updt_by`).
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Architectural Standard: `docs/database-naming-convention.md`
  - Migration Alignment: `db/migrations/M52_fk_name_identity_alignment.sql`
  - Catalog Verification: `.agent-memory/schema-map.md` Appendix A
  - Freshness Guard: `tests/unit/memory/schema-memory-fresh.test.ts`
- **Enforcement Layer**: Automated Schema Memory Freshness CI Test
- **Last Verified**: 2026-09-28

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-20: Mode-Specific State Machines as DB-Seeded SSoT\n- **Category**: Process Platform / Workflow Engine\n- **Rule Statement**: Workflow states and transitions are managed by the WorkflowSpineEngine, which utilizes the database as the SSoT (public.workflow_states and public.workflow_transitions). The engine operates on a single-writer spine pattern where domain services (e.g., LandAcqWorkflowService) publish events to an EventBus, and the spine engine reacts to execute state transitions via a standardized routing pipeline (public.workflow_routing_action). Hardcoded workflow logic or manual manipulation of state/step groups is strictly forbidden.\n- **Verification Status**: **HOLDS** (Verified 2026-11-19)\n- **Code & Catalog Evidence**:\n  - Engine: src/core/workflow/TaskWorkflowEngine.ts\n  - Integration: src/modules/land-acquisition/services/LandAcqWorkflowService.ts\n  - Routing: public.workflow_routing_action\n- **Enforcement Layer**: Workflow Spine Engine Dynamic Engine Execution\n- **Last Verified**: 2026-11-19\n\n---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-23: Statutory Organization Scope Isolation Gate
- **Category**: Security / Multi-Tier Organizational Scope Isolation
- **Rule Statement**: Every non-privileged operational action and digital mutation on domain entities (`acq_proposal`, `acq_land_schedule`, `project`, `compensation_payroll`, `form_i_claim`, `document_instance`) is strictly gated by the actor's active organizational scope in `public.user_org_scope` (`HQ`, `AREA`, `UNIT`). Scope holding is evaluated dynamically via `UserScopeService`:
  1. **HQ Tier**: Grants enterprise-wide operational scope across all subsidiaries, areas, and colliery units.
  2. **Area Tier**: Confined strictly to entities matching the actor's active `area_cd` set (`scope.areaIds`).
  3. **Unit Tier**: Confined strictly to entities matching the actor's active colliery assignments (`unitsByArea[area_cd]`), including adjacent collieries declared in statutory `cross_colliery_cds` for cross-colliery workflows, or area-wide unit assignments (`mine_cd IS NULL`).
  4. Non-privileged actions on entities outside scope must fail loud with `Forbidden: entity is outside user's organization scope (BR-23)`. Wildcard privilege (`*`) bypasses scope enforcement.
- **Verification Status**: **HOLDS** (Verified 2026-11-02)
- **Code & Catalog Evidence**:
  - Database Table: `public.user_org_scope` (active rows where `effective_to IS NULL`)
  - Domain Service: `src/core/authorization/services/UserScopeService.ts` (`buildEffectiveScope`, `scopeToWhere`)
  - Gate Enforcement: `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts` (lines 145–284)
  - Unit Tests: `tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts` (BR-23 test suite)
- **Enforcement Layer**: Clean Architecture Application Use Case Scope Gate + UserScopeService
- **Last Verified**: 2026-11-02

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-26: Database Configuration Consistency & Purge Invariants
- **Category**: Database Architecture / Configuration Consistency
- **Rule Statement**: The database configuration spine must remain 100% purged, canonicalized, and aligned across all 9 workflow machines:
  1. `workflow_state_code` on `public.process_step_group` must be non-null and resolve to a valid state in `public.workflow_states` (2-Level Hierarchical State/Phase Model).
  2. `required_permission` on `public.workflow_transitions` must be non-null and resolve to a valid permission in `public.permission`.
  3. Every step definition's `required_role` must identically match Title Case `public.role.name` (A8 tripwire).
  4. Milestone definitions must be partitioned by canonical machine codes (`LAND_SCHEDULE_CBA`, `_DP`, `_RFCTLARR`) with zero generic `LAND_SCHEDULE` or synonym duplicates.
  5. `document_template_signature.workflow_state` must reference canonical `workflow_states.state_code` rather than process step group codes.
  6. Checklist requirement rules must use standard AST grammar (`op`, `field`, `value`), and owning process definitions must declare all evaluated context fields in `config_json.context_fields`.
  7. Legacy remnants (`master.checklist`, obsolete step groups, duplicate synonym milestones) are permanently purged with zero dead rows.
- **Verification Status**: **HOLDS** (Verified 2026-09-29)
- **Code & Catalog Evidence**:
  - Migration: `db/migrations/M59_db_purge_and_reconcile_phase2.sql`
  - Automated CI Guard: `tests/unit/config/config-consistency.test.ts` (15/15 tests passing)
  - Baseline Snapshot: `scripts/audit/out/config-baseline.json`
- **Enforcement Layer**: Automated Config Consistency CI Guard (`tests/unit/config/config-consistency.test.ts`)
- **Last Verified**: 2026-09-29 (BR-26 baseline)

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-27: PAF Identifier Sequence Keyed by Project Code
- **Category**: Database Architecture / Identifier Allocation
- **Rule Statement**: PAF identifier uniqueness is scoped to the **project code**: `paf.paf_id_sequence` MUST be keyed by `proj_cd` (PK + FK → `master.project`) and `allocatePafId` MUST accept `proj_cd` only. Keying the counter by `proposal_id` re-opens `PAF/<PROJ_CD>/<SEQ>` collisions whenever two proposals share one project code. `paf.paf_family.proposal_id` and `paf.paf_family.proj_cd` MUST carry FKs (`fk_paf_family_proposal`, `fk_paf_family_project`, both `ON DELETE RESTRICT`) — orphan PAF families are invalid state.
- **Verification Status**: **HOLDS** (M62/M63 APPLIED 2026-09-29; verified live — `paf.paf_id_sequence` keyed by `proj_cd`, `fk_paf_family_proposal` + `fk_paf_family_project` present RESTRICT)
- **Code & Catalog Evidence**:
  - Migrations: `db/migrations/M62_paf_family_fk_remediation.sql`, `db/migrations/M63_paf_id_sequence_rekey.sql`
  - Code: `PrismaPafFamilyRepository.allocatePafId()` (`ON CONFLICT (proj_cd)`, `pg_advisory_xact_lock(hashtextextended(proj_cd, 0))`)
  - Model: `prisma/schema.prisma` `paf_id_sequence` (`proj_cd String @id @db.VarChar(30)`)
- **Enforcement Layer**: PK uniqueness + FK integrity post-M63; ADR DEC-8
- **Last Verified**: 2026-09-29 (M62/M63 applied + verified live; snapshot 133 tables / 9 views / 100 FKs)

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-28: PDF Primary Viewing Artifact & Statutory Signature Integrity Gate (Plan Ref: BR-27)
- **Category**: Document Platform / Statutory Security & Artifact Immutability
- **Rule Statement**: 
  1. **Immutable Version-Keyed Viewing Artifact**: The PDF is the primary viewing artifact, generated once per content version, stored in `file_record` via `public.document_instance.pdf_file_id`, and served directly from storage on every open. DOCX remains the editable, templated source artifact.
  2. **Content Fingerprint on Open**: Document correctness is derived from a canonical content fingerprint computed via `DocumentFingerprintService.computeFingerprint(...)` over template code, template version, form data, signatures, reviews, lifecycle status, and resolver payload. Open never blocks and never 404s: on fingerprint mismatch or pending generation, the stale PDF is returned immediately alongside the `X-Coalrr-Doc-Status: REGENERATING` header while background generation completes.
  3. **Statutory Signature Integrity Gate**: Any content mutation post-attestation invalidates digital signatures (`signature_data_json = []`), resets lifecycle status to `DRAFT`, and invalidates prior approvals (`review_data_json`), preventing digital forgery.
  4. **Headless Conversion Isolation**: PDF conversion runs via `LibreOfficeConversionAdapter` with isolated temporary profiles (`-env:UserInstallation=...`), concurrency throttled to max 2 concurrent jobs, and fail-loud executable path detection. Watermarks (`DRAFT` vs `APPROVED` / `SIGNED`) and verification QR codes are baked into the PDF artifact at generation time.
- **Verification Status**: **HOLDS** (Verified 2026-10-05)
- **Code & Catalog Evidence**:
  - Database Migration: `db/migrations/M65_document_instance_pdf_pipeline.sql` (`pdf_file_id`, `pdf_fingerprint`, `pdf_status`, `pdf_generated_ts`, `pdf_error_details`)
  - Domain Services: `src/modules/document-engine/domain/services/DocumentFingerprintService.ts`, `src/lib/engines/pdf/WatermarkQrBakingService.ts`, `src/lib/engines/pdf/LibreOfficeConversionAdapter.ts`
  - Generator & Use Case: `src/modules/document-engine/application/use-cases/GenerateDocumentUseCase.ts`
  - Preview & Save Routes: `src/app/api/document-engine/instances/[instanceId]/preview/route.ts`, `src/app/api/document-engine/save-form/route.ts`, `src/app/api/files/[fileId]/download/route.ts`
  - Unit Tests: `tests/unit/document-engine/signature-integrity-gate.test.ts` (7 passing tests)
- **Enforcement Layer**: PostgreSQL Schema + Domain Gate + Dedicated Preview Route + Realtime SSE
- **Last Verified**: 2026-10-05

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-21: Dossier Sealing at Apex Entry & On-Demand Polymorphic Working Docket Export
- **Category**: Statutory Integrity / Case Docket Security & Auditability
- **Rule Statement**:
  1. **Apex Entry Sealing Gate**: When an acquisition proposal enters an apex sanction state (`CmdSanctionPending` for DP/RFCTLARR or `AdministrativeApproval` for CBA), `SealDossierUseCase` automatically compiles and cryptographically seals the case docket. Sealing embeds the byte-carrying zip into `file_record` (`dossier-seal-<id>.zip`) with SHA-256 manifests, logged on the proposal timeline (`DOSSIER_SEALED`). An empty docket refuses to seal (fail-loud).
  2. **Whitelist-Only Post-Seal Mutation**: Once sealed, the docket strictly prohibits modifications outside whitelisted operations (`assertMutationAllowed`), with tampering attempts recorded as `BROKEN`.
  3. **Universal Working Docket Export**: Before apex entry (any stage where `state !== 'Drafting'`), reviewing officers across any workflow tier can download the complete working docket (`dossier-working-<code/ref>.zip`) on demand via polymorphic route `GET /api/dossier/[entityType]/[entityId]/download` and reusable component `<DownloadDossierButton>`. Prior seal artifacts are excluded from input collections to prevent recursive bloat.
- **Verification Status**: **HOLDS** (Verified 2026-10-06)
- **Code & Catalog Evidence**:
  - Application Service: `src/core/workflow/services/SealDossierUseCase.ts`
  - Universal Route: `src/app/api/dossier/[entityType]/[entityId]/download/route.ts`
  - Reusable UI Component: `src/shared/components/coalrr/dossier/DownloadDossierButton.tsx`
  - Unit Tests: `tests/unit/workflow/dossier-seal.test.ts` (13/13 passing tests)
- **Enforcement Layer**: Clean Architecture Workflow Use Case + Zod Route Validator + UserScopeService (BR-23)
- **Last Verified**: 2026-10-06

### BR-29: Mandatory Justification Comment on Every Workflow Forward/Return (Hardened: ≥20 Non-Whitespace Characters)
- **Category**: Workflow Auditability / Timeline Integrity
- **Rule Statement**:
  1. **Minimum 20-Character Justification**: Every workflow action (forward, return, review request, closure) executed through `WorkflowSpineEngine.route()` or API route handlers must carry a meaningful justification containing at least 20 non-whitespace characters ($\text{length}(\text{btrim}(\text{justification})) \ge 20$). Trivial comments (e.g. "ok", "approved", "done", "forwarded") are strictly rejected.
  2. **Dual-Layer Enforcement**:
     - *PostgreSQL DDL CHECK Constraint*: Enforced at the database catalog level on `public.workflow_action` via:
       $$\text{CONSTRAINT chk\_workflow\_action\_justification CHECK (length(btrim(justification)) >= 20)}$$
     - *Engine & Zod Boundary Validation*: Enforced in `WorkflowSpineEngine.route()` fail-closed before transaction commit and via Zod schema (`z.string().trim().min(20, 'validation.justification_min_length')`).
  3. **Attachment & Audit Preservation**:
     An optional `supportingFileId` / `meta` may accompany the action. Every action is immutably appended to `public.workflow_action` with `from_state`, `to_state`, `actor_id`, `justification`, `recommendation`, and `in_reply_to`.
  4. In Module 5 (Physical Possession), statutory amendments on locked records (`SupersedePossessionRecordUseCase`) and administrative boundary overrides (`VerifyGeotagUseCase`) strictly require justification comments meeting this standard.
- **Verification Status**: **HOLDS** (Hardened 2026-10-30 for Phase 7 Workflow Spine Rebuild)
- **Code & Catalog Evidence**:
  - DDL CHECK Constraint: `db/migrations/M80_workflow_spine.sql` (`chk_workflow_action_justification`)
  - Workflow Spine Engine: `src/core/workflow/spine/engine.ts` (`route()`)
  - Route & Schema: `src/app/api/workflow/transition/route.ts` (`WorkflowTransitionSchema.comments`)
  - Possession Use Cases: `SupersedePossessionRecordUseCase.ts`, `VerifyGeotagUseCase.ts`
  - Unit Tests: `tests/unit/workflow/spine-engine.test.ts`
- **Enforcement Layer**: PostgreSQL DDL CHECK Constraint + Workflow Spine Engine + Zod Boundary Validation
- **Last Verified**: 2026-10-30

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-30: RoR Ownership Mathematical Closure Invariant & Pin-to-Desk Working Claim
- **Category**: Master Data / Mathematical Integrity & Workflow Working Desk Claim
- **Rule Statement**:
  1. For any verified RoR schedule import or manual milestone intake on `master.khatian_plot`, the sum of all individual owner shares on `master.khatian_share` under that plot extent MUST equal the declared extent area:
     $$\sum_{s \in \text{Shares}(kp)} s.\text{share\_acres} \equiv kp.\text{plot\_share\_acres}$$
     Any deviation $> 0.0001$ acres causes immediate rejection of the ingestion batch (`ImportRorScheduleUseCase`).
  2. Prior to locking the share register (`LockShareRegisterUseCase`), the sum of registered slice acreages for any schedule in the proposal must not exceed the schedule's `available_area`.
  3. **Pin-to-Desk Working Claim & Auto-Release on State Hop**:
     In the workflow spine (`public.process`), an officer may claim an active process instance (`claimed_by = user_id`) to pin it to their working desk, preventing concurrent conflicting reviews by peer officers within the same desk role. Crucially, upon any workflow state hop (`WorkflowSpineEngine.route()`), the working claim is automatically released (`claimed_by = NULL`), returning the process to the unassigned pool of the destination state for the next tier/desk officer to claim.
- **Verification Status**: **HOLDS** (Amended 2026-10-30 with Workflow Spine working desk claim)
- **Code & Catalog Evidence**:
  - Workflow Spine Engine: `src/core/workflow/spine/engine.ts` (`claim()`, `releaseClaim()`, auto-reset in `route()`)
  - Database Table: `public.process` (`claimed_by` FK to `public."user"(user_id)`)
  - Application Use Cases: `src/application/use-cases/land-acquisition/ImportRorScheduleUseCase.ts`, `src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts`
  - Unit Tests: `tests/unit/workflow/spine-engine.test.ts`, `tests/unit/modules/land-acquisition/ImportRorScheduleUseCase.test.ts`
- **Enforcement Layer**: Workflow Spine Engine + PostgreSQL FK Constraint + Use Case Application Gates
- **Last Verified**: 2026-10-30

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-31: First-Write-Wins Title Scrutiny & Share Tally Invariant
- **Category**: Claims & Title Verification / Identity Integrity
- **Rule Statement**:
  1. **Tally Matching Engine**: Claims declared against pre-populated `claims.share_register` slices are evaluated by `ClaimTallyService`. Matching hard keys (`declared_khatian == slice.khatian_no` AND `declared_acres == slice.share_acres`) evaluates to Tier 1 `MATCH` with score $1.0000$. Inherited claims (`ownership_source = 'INHERITED'`) or fractional acreages route to Tier 2 `PENDING_REVIEW`.
  2. **First-Write-Wins Identity Backfill**: Upon legal title scrutiny clearance (`ApproveClaimUseCase`), the unverified RoR `master.land_owner` row (which was born with `pan_hash IS NULL`) is updated in place with the claimant's verified PAN (`pan_hash` and `pan_last4`), without minting duplicate `master.land_owner` entities. If the recorded owner already carries a different verified `pan_hash`, title scrutiny fails loud on identity conflict.
  3. **Case B Direct Purchase Materialization**: Claims submitted without prior RoR schedule (`share_reg_id IS NULL`) are atomically materialized into `master.land_plot`, `master.khatian`, `master.khatian_plot`, `master.khatian_share`, and `claims.share_register` upon title clearance (`MaterializeClaimUseCase`).
  4. **Heir Scrutiny Guard**: Inherited claims strictly require registered legal heir succession certificate or BL&LRO genealogical authorization before title clearance.
- **Verification Status**: **HOLDS** (Verified 2026-10-13)
- **Code & Catalog Evidence**:
  - Domain Service: `src/domain/services/claims/ClaimTallyService.ts`
  - Use Cases: `src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts`, `src/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase.ts`, `src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts`
  - Unit Tests: `tests/unit/domain/services/ClaimTallyService.test.ts`, `tests/unit/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.test.ts`, `tests/unit/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.test.ts`
- **Enforcement Layer**: Domain Engine + Use Case + Database Constraints (`chk_fic_ownership`, `uq_share_register_proposal_slice`)
- **Last Verified**: 2026-10-13

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-32: Land Plot Composite BigInt & Clean Plot Numbering / Khatian ID Formula Invariant
- **Category**: Master Data / Spatial & Record of Rights Identification
- **Rule Statement**:
  1. **Plot Primary Key Representation**: In `master.land_plot`, `plot_id` (BIGINT) stores the 64-bit integer composite code formed by `state_lgd + mouza_lgd + plot_ty + plot_number + bata_no` (e.g. `1928190521101n`), resolved via `resolveCompositePlotId()`.
  2. **Clean Plot Numbering**: In `master.land_plot`, `plot_number` (VARCHAR(15)) stores exclusively the pure filtered plot number (e.g. `'101'`), derived via `extractCleanPlotNumber()` by stripping state LGD, mouza LGD, and type prefixes.
  3. **Khatian Identification Formula**: In `master.khatian`, the primary key `khatian_id` is deterministically computed as:
     $$\text{khatian\_id} = \text{mouza\_lgd} + \text{khatian\_type} + \text{khatian\_number}$$
     (e.g. mouza `2819052` + type `'1'` + khatian `'87'` $\implies$ `'2819052187'`).
  4. **Khatian Type Numeric Coding**: In `master.khatian`, `khatian_type` stores the standard numeric tenancy classification code (`'1'` = LR, `'2'` = RS, `'3'` = CS), sourced directly from `claims.form_i_claim_plot.khatian_type` (normalized via `getPlotTypeCode()`).
- **Verification Status**: **HOLDS** (Verified 2026-10-13)
- **Code & Catalog Evidence**:
  - Utility Functions: `src/shared/utils/plot.utils.ts` (`extractCleanPlotNumber`, `resolveCompositePlotId`, `getPlotTypeCode`)
  - Repository: `src/infrastructure/persistence/repositories/PrismaKhatianRepository.ts` (`getOrCreate`, `findByMouzaAndNo`)
  - Use Cases: `src/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase.ts`, `src/application/use-cases/land-acquisition/ImportRorScheduleUseCase.ts`, `src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts`
  - Unit Tests: `tests/unit/shared/utils/plot-khatian.test.ts` (10/10 passing tests)
- **Enforcement Layer**: Clean Architecture Repositories + Shared Plot Utilities + Use Cases
- **Last Verified**: 2026-10-13

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-33: Single Possession-Taken Writer Invariant & Downstream Plot Usability Gate Topology
- **Category**: Statutory Land Usability / Inter-Module Gate Invariants (M2–M10)
- **Rule Statement**:
  1. **Single-Writer Invariant for Physical Possession (`poss_status = 'TAKEN'`)**:
     The physical possession status `acquisition.plot_schedule.poss_status = 'TAKEN'` must be written **EXCLUSIVELY** by the PostgreSQL database trigger `possession.on_possession_locked()` upon `possession.record.status = 'SIGNED_LOCKED'`. No application route, seeder, background job, or repair service may write `'TAKEN'` directly. Annexure-B plots carry `'N/A'`.
  2. **Canonical Foreign Key Join for M10 Gate 8**:
     Physical land possession verification for Patta land plots in Nominee Pool contributions must strictly join `acquisition.plot_schedule.schedule_id = claims.share_register.schedule_id`. Joining on `plot_no` is strictly forbidden because `claims.share_register` does not possess a `plot_no` column.
  3. **Fail-Loud Possession Verification (BR-21)**:
     `CheckApplicationGatesUseCase` must fail loud and report `FAILED` if the physical possession query encounters a database error; silent error catching (`catch { gate8Passed = true }`) is strictly forbidden.
  4. **M5 Dispatch Plot Schedule Gating**:
     `DispatchPossessionUseCase` must verify that every requested plot schedule currently has `poss_status = 'PENDING'` and `acq_status != 'DROPPED'`, and is not marked as Annexure B (`annexure_state != 'B'`).
  5. **M4 Partial Plot Capacity Guard**:
     `AddPayrollLineUseCase` must enforce that on partial-plot Annexure C plots ($0 < P < T$), the compensated share acres do not exceed the stored generated capacity `plot_schedule.available_area` (`PAY-EXCEEDS-AVAILABLE-AREA`).
  6. **M9 Contribution Gate Integration**:
     All nominee contribution paths (`SubmitFormAUseCase`, `InternalNominateUseCase`) must execute `CheckNominationEligibilityUseCase`, verifying that `share_register.share_status IN ('CONFIRMED', 'PAID')` and the contributing plot schedule has `poss_status = 'TAKEN'`.
- **Verification Status**: **HOLDS** (Empirically pinned 2026-10-14)
- **Code & Catalog Evidence**:
  - Database Trigger: `possession.on_possession_locked()` (`db/migrations/M35_physical_possession.sql`)
  - Database Migration: `db/migrations/M73_fix_gate8_patta_possession_join.sql`
  - Canonical Reference Matrix: `docs/m2-plot-usability-matrix.md`
  - Application Gate Use Cases: `CheckApplicationGatesUseCase.ts`, `DispatchPossessionUseCase.ts`, `AddPayrollLineUseCase.ts`, `CheckNominationEligibilityUseCase.ts`, `SubmitFormAUseCase.ts`, `InternalNominateUseCase.ts`
  - Repositories: `PrismaPossessionRepository.ts`, `PrismaPayrollsRepository.ts`
  - Unit Tests: `tests/unit/gates/plot-usability-gate-matrix.test.ts` (10/10 passing tests)
- **Enforcement Layer**: PostgreSQL DB Triggers & Generated Columns + Application Use Case Guards + Automated Test Suite
- **Last Verified**: 2026-10-14

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-34: Inter-Module Data Availability Contracts (Single Source of Truth)
- **Category**: Inter-Module Architecture / Data Availability Contracts (M1–M10)
- **Rule Statement**:
  1. **Contract-Driven Availability**: Inter-module data availability across all 10 COALRR modules (M1 through M10) is strictly contract-driven. No downstream module may query or consume another module's database tables except through the explicit, verified status contract published in `docs/module-data-contracts.md` and referenced in `docs/prd.md §X.9`.
  2. **Zero Ad-Hoc Joins**: Downstream entry use cases (e.g., `CreateProposalUseCase`, `share-register/route.ts`, `get_eligible_shares`, `check_unlock_gate`, `check_convergence`, `CheckApplicationGatesUseCase`, `PriorPurchaseResolutionService`) must evaluate the exact load-bearing columns and FSM/ledger statuses defined in the contract matrix. Fabricating ad-hoc table joins or bypassing upstream administrative locks is strictly forbidden.
  3. **Mandatory Handoff Governance**: Any newly introduced cross-module data handoff or schema integration requires authoring a corresponding verified contract row in `docs/module-data-contracts.md` with explicit writer, trigger, mode exceptions, and code citations before the consuming feature may merge.
  4. **Unbroken Lifecycle Chain**: The platform enforces an unbroken cradle-to-grave lifecycle chain: Project Baseline Locked ($M1$) $\rightarrow$ Acquisition Notified ($M2$) $\rightarrow$ Share Register Pre-Locked ($M3$) $\rightarrow$ Compensation Award Published ($M4$) $\rightarrow$ Physical Possession Locked / `poss_status = 'TAKEN'` ($M5$) $\rightarrow$ PAF Census Locked ($M6$) $\rightarrow$ R&R Award Approved ($M7$) $\rightarrow$ Convergence & Form-D Ledger Sealed ($M8$) $\rightarrow$ Nominee Pool Threshold Met ($\ge 2.0000$ ac) ($M9$) $\rightarrow$ Employment Appointed & Quota Allocated ($M10$) $\rightarrow$ Land Mutation & Prior Purchase Recirculation ($M10 \rightarrow M2$).
- **Verification Status**: **AUDITED & RATIFIED** (Empirically audited 2026-10-22 across 16 contract boundaries: 9 VERIFIED, 4 PARTIAL, 2 DOCS-ONLY, 1 MISSING; complete findings, sole-writer census, obituary list, and prioritized backlog recorded in `docs/contract-implementation-audit.md`)
- **Code & Catalog Evidence**:
  - Master Reference Matrix: `docs/module-data-contracts.md` (Rows C1 through C15)
  - Canonical Implementation Audit: `docs/contract-implementation-audit.md` (2026-10-22)
  - Canonical PRD References: `docs/prd.md` (§5–§14)
  - Upstream Gates & Stored Procedures: `CreateProposalUseCase.ts`, `ManualMilestoneService.ts`, `share-register/route.ts`, `SubmitClaimUseCase.ts`, `AddPayrollLineUseCase.ts`, `PrismaPossessionRepository.ts` (`check_unlock_gate`), `LockPafCensusUseCase.ts`, `AddRnrPayrollLineUseCase.ts`, `PrismaDisbursementRepository.ts` (`check_convergence`), `ExecuteDisbursementPaymentUseCase.ts`, `CheckApplicationGatesUseCase.ts`, `appoint_nominee` (`M46`/`M73`), `PriorPurchaseResolutionService.ts`, `onClaimPaymentEligible.reaction.ts`
- **Enforcement Layer**: Clean Architecture Application Use Cases + PostgreSQL Triggers/Stored Procedures + Permanent Append-Only Ledgers
- **Last Verified**: 2026-10-22

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-36: PAF Identifier 16-Digit Verhoeff-Checked Numeric Code (Single Stored Form)
- **Category**: Entity Identity / Cryptographic Validation / PAF Lifecycle (M6)
- **Rule Statement**:
  1. **Canonical 16-Digit Numeric Contract (`4-11-1`)**:
     Every Project Affected Family identifier (`paf_id`) across the entire platform must be a 16-digit string consisting of:
     - Digits 1–4: `area_cd`, zero-padded to 4 digits (e.g. `'4101'` for Bankola Area).
     - Digits 5–15: 11 cryptographically secure pseudorandom decimal digits generated via `crypto.randomInt(0, 10)`.
     - Digit 16: Verhoeff check digit computed over digits 1–15 via Dihedral group $D_5$ multiplication/permutation tables.
  2. **Single Stored Form Invariant**:
     The pure unspaced 16-digit numeric string (e.g. `'4101847293051647'`) is the sole format permitted in the database (`paf.paf_family.paf_id`), API request/response paths, query parameters, timeline events, and QR payloads.
  3. **Presentation-Only Aadhaar Spacing**:
     Grouped 4-4-4-4 spacing (`'4101 8472 9305 1647'`) is strictly render-only, produced exclusively by `PafCardFormatter.formatDisplay()`. Spacing and hyphens must never be stored in persistent storage or route payloads.
  4. **String-Type Invariant**:
     `paf_id` must remain typed strictly as `string` throughout the entire codebase. Converting `paf_id` via `Number()` or `parseInt()` is strictly forbidden due to JavaScript 53-bit IEEE 754 precision overflow ($10^{16} > 2^{53} - 1$).
  5. **Validation & Fail-Loud Contract**:
     All API routes and form inputs must validate incoming IDs using `PafCodeSchema.safeParse()`. Checksum failure immediately returns HTTP 400 (`validation.paf_code_checksum`). Legacy slash or hex formats immediately return HTTP 400 (`validation.paf_code_unsupported_format`). Generating an ID without an area code fails loud with `PAF_ID_AREA_REQUIRED`.
  6. **Obituary of Legacy Slash Workarounds**:
     The legacy slash format (`PAF/<PROJ_CD>/<SEQ>`) and interim §75 hex sample format (`XXXX-AAAA-XXXX-XXXX`) are fully superseded and decommissioned. All URL `decodeURIComponent` workarounds on PAF routes and Next.js catch-all routes (`[...pafId]`) are permanently excised.
  7. **Multi-Layer Uniqueness Protections**:
     - *Layer 1 (Entropy)*: $10^{11}$ combinations per area code via CSPRNG `crypto.randomInt(0, 10)`.
     - *Layer 2 (Lookahead)*: `allocatePafId` verifies candidate non-existence in database before issuing.
     - *Layer 3 (Atomic Insert Retry)*: `PrismaPafFamilyRepository.create` retries up to 3 times with a fresh re-allocated ID on `paf_family_pkey` / `P2002` collisions on `paf_id`, cleanly distinguished from PAN uniqueness violations (`duplicate_pan_in_proposal`).
     - *Layer 4 (In-Batch Deduplication)*: `importAgencyCensus.job.ts` tracks `seenPafIdsInBatch`, rejecting duplicate IDs via `validation.duplicate_paf_id_in_batch` and preventing intra-batch collisions.
- **Verification Status**: **HOLDS** (Empirically verified across 7 test suites / 78 passing tests)
- **Code & Catalog Evidence**:
  - Value Object & Generator: `src/domain/value-objects/PafId.ts` (`PafId.generate`, `PafId.validate`, `PafId.areaOf`)
  - Verhoeff Utility: `src/lib/utils/verhoeff.ts` (`verhoeffCheckDigit`, `verhoeffValidate`)
  - Canonical Zod Schema: `src/shared/schemas/paf-code.schema.ts` (`PafCodeSchema`)
  - Card Formatter: `src/modules/paf/services/PafCardFormatter.ts` (`formatDisplay`, `deriveSecurityIdentifier`)
  - Repository Allocation & Atomic Retry: `src/infrastructure/persistence/repositories/PrismaPafFamilyRepository.ts` (`allocatePafId`, `create`)
  - Background Job Ingestion: `src/core/jobs/handlers/importAgencyCensus.job.ts` (`seenPafIdsInBatch`)
  - Route Handlers: `src/app/api/paf/family/[id]/*` (strictly validated via `PafCodeSchema`)
  - Unit & Property Tests: `tests/unit/utils/verhoeff.test.ts`, `tests/unit/domain/PafId.test.ts`, `tests/unit/domain/PafId-property.test.ts` (10,000 property checks), `tests/unit/paf/paf-digital-card.test.ts`, `tests/unit/application/use-cases/paf/importAgencyCensus.job.test.ts`, `tests/unit/application/use-cases/paf/PafApiAndSecurity.test.ts`, `tests/unit/paf/paf-format-guarantee.test.ts` (includes atomic retry tests & static codebase AST grep for 0 Number/parseInt violations)
- **Enforcement Layer**: Domain Value Objects + Zod Schema Boundary Validation + Verhoeff Cryptographic Arithmetic + Static AST Codebase Scanners + Atomic Repository Insert Retry
- **Last Verified**: 2026-10-14

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-35: Routing Action Invariants & Mandatory Justification Gate
- **Category**: Workflow Engine / Audit Traceability / Justification Boundary
- **Rule Statement**:
  1. **Canonical Action Types**: Every routing transition must specify an action type from the closed set: `FORWARD`, `RETURN`, `ESCALATE`, `REVIEW_REQUEST`, `REVIEW_RESPONSE`, or `RE_EXECUTE`.
  2. **Mandatory Non-Empty Justification ($\ge 20$ chars)**: Every routing action requires a justification comment containing at least 20 non-whitespace characters (`validation.justification_min_length`). Whitespace-only or shorter remarks fail-closed.
  3. **Append-Only Immutability**: All routing decisions are appended to `public.workflow_routing_action`. History rows are never updated or deleted; amendments are recorded via `supersedes_id` linking the prior record.
  4. **Review-Only Non-Advancement**: `REVIEW_REQUEST` and `REVIEW_RESPONSE` actions provide consultative review without altering `process_instance.current_phase` or advancing the statutory workflow state.
- **Verification Status**: **HOLDS** (Empirically verified in `tests/unit/workflow/simplification/routing-action.test.ts` & `review-only-non-advancement.test.ts`)
- **Code & Catalog Evidence**:
  - DDL: `db/migrations/M75_workflow_routing_action.sql` (`chk_wra_action_type`, `chk_wra_mode`, `chk_wra_status`)
  - Schema: `src/shared/schemas/routing-action.schema.ts` (`ExecuteRoutingActionSchema`)
  - Service: `src/core/workflow/services/RoutingActionService.ts` (`executeAction`)
  - Tests: `tests/unit/workflow/simplification/routing-action.test.ts`, `tests/unit/workflow/simplification/review-only-non-advancement.test.ts`
- **Enforcement Layer**: PostgreSQL CHECK Constraints + Zod Schema Boundary + RoutingActionService Pre-Condition Guards
- **Last Verified**: 2026-10-15

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-37: Complete-Task Assignment Pinning & Safe Re-Execution Protocol
- **Category**: Workflow Security / Task Claim Pinning / Re-Execution Boundary
- **Rule Statement**:
  1. **Assignment Pinning**: A task can only be completed by:
     - The officer explicitly assigned to the task (`assigned_user_id === user.id`), OR
     - An officer holding `assigned_role` matching the entity scope, OR
     - A privileged administrator holding wildcard `*` permission (`isPrivileged(user)`).
     Any unassigned, non-scoped officer attempting completion is rejected fail-loud with HTTP 403 naming the desk and holder.
  2. **Privileged Override Auditing**: When a privileged administrator completes a task on behalf of an officer, the action is recorded with `eventType: 'TIMELINE_OVERRIDE'` capturing both the actor and original assignee.
  3. **Safe Re-Execution Pre-Conditions**:
     - Zero tasks have been completed in the target phase (`completedTasksInTarget === 0`).
     - No subsequent checklist or EDX submission has occurred.
     - The actor must be the original actioner or a privileged administrator.
  4. **Atomic Re-Execution**:
     - Marks previous action `SUPERSEDED`.
     - Reverts workflow phase on `process_instance`.
     - Cancels pending tasks in target phase (`status = 'CANCELLED'`).
     - Appends new routing action with `supersedes_id` referencing the superseded record.
- **Verification Status**: **HOLDS** (Empirically verified in `tests/unit/workflow/simplification/assignee-only-completion.test.ts` & `routing-action.test.ts`)
- **Code & Catalog Evidence**:
  - Engine: `src/core/workflow/TaskWorkflowEngine.ts` (`completeTask` Assignment Pin)
  - Service: `src/core/workflow/services/RoutingActionService.ts` (`reExecuteAction`)
  - Routes: `src/app/api/workflow/routing-action/[id]/re-execute/route.ts`
  - Tests: `tests/unit/workflow/simplification/assignee-only-completion.test.ts`
- **Enforcement Layer**: TaskWorkflowEngine Atomic Claim + RoutingActionService Pre-Conditions + TimelineService Audit
- **Last Verified**: 2026-10-15

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-38: One-Owner Architecture Table (SSoT State Resolution)
- **Category**: Workflow Architecture / Single Source of Truth
- **Rule Statement**: Every critical workflow question across the platform has exactly ONE owning table and resolution mechanism. Competing dual spines, redundant boolean columns, and static heuristic sets are strictly forbidden.
  | Question | Single Owner / SSoT | Resolution Mechanism |
  |---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17|---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17|---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17|
  | **Where is this entity?** | `public.process_instance.current_phase` | Resolved via `resolveCurrentState(entityId)` (macro status reflected on `overall_status`) |
  | **Can I edit?** | `public.workflow_states.allows_edit` | Resolved via `workflowStateService.allowsEdit(workflowCode, state)` |
  | **What's next?** | `public.workflow_transitions` | Dynamic routing query via `TransitionRouter.resolveRoute(...)` |
  | **Did this action happen?** | `public.workflow_routing_action` | Canonical immutable ledger of every forward, return, and review hop |
  | **Is this section done?** | `SectionRegistry` | Pure derived evaluator from live domain facts, never stored as static boolean |
  | **Whose scope?** | `UserScopeService.scopeToWhere` | Joined through user organization scopes (Mine / Area / HQ) |
  | **Who knows?** | `TimelineService` & `EventBus` | Transactional outbox events (`WORKFLOW_ROUTE_CHANGED`, `SECTION_COMPLETED`) |
- **Verification Status**: **HOLDS** (Verified across Phase 8 CI Guard suites)
- **Code & Catalog Evidence**:
  - `src/core/workflow/services/resolveCurrentState.ts`
  - `src/core/workflow/services/WorkflowStateService.ts`
  - `src/core/workflow/sections/SectionRegistry.ts`
  - `src/core/workflow/services/RoutingActionService.ts`
- **Enforcement Layer**: Single-Writer Invariant (`TaskWorkflowEngine`) + Single Source of Truth Services
- **Last Verified**: 2026-10-17

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-39: Routing Action Immutability & Supersede-Only Correction
- **Category**: Audit Integrity / Statutory Traceability
- **Rule Statement**: Records in `public.workflow_routing_action` are strictly append-only and immutable. UPDATE and DELETE operations are prohibited. When a routing error must be corrected before downstream work begins:
  1. The pre-conditions for safe re-execution must be met (zero completed tasks in target phase, zero subsequent submissions, actor is original initiator or privileged supervisor).
  2. The previous action is marked `status = 'SUPERSEDED'`.
  3. A new routing action is appended with `supersedes_id` pointing to the previous record, maintaining an unbroken cryptographic and statutory audit trail.
- **Verification Status**: **HOLDS** (Verified in `tests/unit/workflow/simplification/routing-action.test.ts`)
- **Code & Catalog Evidence**:
  - Database Table: `public.workflow_routing_action` (`supersedes_id` self-FK)
  - Service: `src/core/workflow/services/RoutingActionService.ts` (`reExecuteAction`)
  - Route: `src/app/api/workflow/routing-action/[id]/re-execute/route.ts`
- **Enforcement Layer**: PostgreSQL Schema Constraints + RoutingActionService Pre-Condition Gates
- **Last Verified**: 2026-10-17

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-40: Review-Only Never Advances State
- **Category**: Consultation Protocol / State Machine Boundary
- **Rule Statement**: Consultative advisory actions (`action_type = 'REVIEW_REQUEST'` and `'REVIEW_RESPONSE'`) must NEVER advance `process_instance.current_phase` or alter `acquisition.acq_proposal.overall_status`.
  - Advisory tasks spawned for review are non-blocking (`is_blocking = false`).
  - The entity remains in its active statutory state, and editing permissions (`allows_edit`) remain governed exclusively by that state.
  - Location projection displays `{current_phase} (out for review with {reviewer})`.
  - `REVIEW_RESPONSE` completes the advisory task and links back to the originating request via `parent_return_id` without triggering FSM transition guards.
- **Verification Status**: **HOLDS** (Verified in `tests/unit/workflow/simplification/review-only-non-advancement.test.ts`)
- **Code & Catalog Evidence**:
  - Service: `src/core/workflow/services/RoutingActionService.ts` (`handleReviewRequest`, `handleReviewResponse`)
  - Component: `src/shared/components/coalrr/workflow/ReviewAdvisoryTaskCard.tsx`
  - Tests: `tests/unit/workflow/simplification/review-only-non-advancement.test.ts`
- **Enforcement Layer**: RoutingActionService Isolation + Non-Blocking Task Engine Flags
- **Last Verified**: 2026-10-17

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-41: Section Completion is Derived, Never Stored
- **Category**: Domain State Derivation / Mutability Boundary
- **Rule Statement**: Completion status of entity subsections (e.g. `PLOT_SCHEDULE`, `RATES`, `CHECKLIST`, `DOCUMENTS`, `SOCIO_ECONOMIC`) must be computed dynamically on demand from domain tables via `SectionRegistry` evaluators. Persisting static boolean completion flags (such as `plots_locked`, `rates_completed`, `checklist_done`) on the parent proposal record is strictly forbidden to eliminate synchronization drift.
  - Forward transition gates evaluate section completeness dynamically via `SectionRegistry.evaluateAll()`.
  - Transitions fail-closed with HTTP 409 naming the failing sections if mandatory sections are incomplete.
- **Verification Status**: **HOLDS** (Verified in `tests/unit/workflow/simplification/section-resolution.test.ts`)
- **Code & Catalog Evidence**:
  - Registry: `src/core/workflow/sections/SectionRegistry.ts`
  - Service: `src/core/workflow/services/RoutingActionService.ts` (section gate check)
  - UI Component: `src/modules/land-acquisition/components/sections/SectionStatusCards.tsx`
  - Tests: `tests/unit/workflow/simplification/section-resolution.test.ts`
- **Enforcement Layer**: SectionRegistry Pure Evaluator Functions + Forward Transition Boundary Gates
- **Last Verified**: 2026-10-17

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-42 (Statutory Invariant BR-37): Statutory Compensation Calculation Engine, CBA/RFCTLARR Award Precision & Banker's Rounding (HALF_EVEN)
- **Category**: Financial Calculation / Statutory Compensation / Mathematical Precision (M4)
- **Rule Statement**:
  1. **Mode-Specific Compensation Formulations**:
     - **RFCTLARR 2013**: Land Base Value $= \text{Circle Rate} \times \text{Multiplication Factor} \times \text{Acres}$. Solatium $= 100\%$ on $(\text{Land Base} + \text{Valuation Assets})$. Escalation $= 12\%$ per annum on Land Base only, from Section 19 notification date up to award date.
     - **CBA Act 1957 (Standard)**: Land Base Value $= \text{Market Value at S.9 Date} \times \text{Acres}$. Solatium $= 30\%$ on $(\text{Land Base} + \text{Valuation Assets})$. Escalation $= 12\%$ per annum on Land Base only, from Section 9 Gazette publication date up to award date.
     - **CBA Act 1957 (Section 14(1) Agreed)**: Land Base Value $= \text{Agreed Rate} \times \text{Acres}$. Implements Additive Interpretation (30% solatium and 12% p.a. escalation on agreed base) pending final statutory determination.
     - **Direct Purchase (Mode 6)**: Negotiated Rate $\times$ Acres. 0% solatium, 0% escalation.
  2. **Multiplication Factor Scope**:
     Multiplication factor ($1.00$ to $2.00$) applies strictly and exclusively to RFCTLARR 2013. Bypassed ($1.00$) for CBA and Direct Purchase by statute.
  3. **Escalation Precision**:
     Escalation is calculated strictly on Land Base Value. Accrues at $0.12 \times \text{Years}$ from statutory notification date, computed using exact calendar day math without floating-point degradation.
  4. **Banker's Rounding (`HALF_EVEN`)**:
     All currency amounts, intermediate values, and line item awards are computed with arbitrary precision via `decimal.js` and rounded to 2 decimal places using Banker's Rounding (`roundToBankers(amount, 2)` / IEEE 754-2008 `HALF_EVEN`). Truncation bias is strictly eliminated to maintain exact $₹0.00$ valuation reconciliation.
  5. **Immutable Rate Snapshot**:
     Every compensation line item persists a complete JSONB `rate_snapshot` capturing base rates, circle rates, solatium percentage, escalation years, and timestamp for perpetual audit defense.
- **Verification Status**: **HOLDS** (Empirically verified in `tests/unit/payrolls/compensation-math.test.ts`)
- **Code & Catalog Evidence**:
  - Calculation Service: `src/modules/payrolls/services/CompensationCalculationService.ts`
  - Formatter / Rounder: `src/lib/utils/formatters.ts` (`roundToBankers`, `formatINR`)
  - SQL Routine: `payroll.calculate_award` (M38 parity)
  - Unit Tests: `tests/unit/payrolls/compensation-math.test.ts`
- **Enforcement Layer**: Pure Domain Service (`decimal.js`) + Banker's Rounding SSoT + PostgreSQL Stored Routine
- **Last Verified**: 2026-10-27

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-43 (Statutory Invariant BR-38): Statutory 4-Way Convergence Gate Verification Join before Payment Allocation
- **Category**: Statutory Disbursement / Inter-Module Boundary / Convergence Gate (M8 / C8)
- **Rule Statement**:
  1. **Mandatory 4-Way Convergence Invariant**:
     No compensation payment order, disbursement batch, or RTGS transmission file may be generated or released unless all 4 statutory tracks have converged for every payee line:
     $$\text{Convergence} \iff \text{AwardPublished} \land \text{PaymentEligible} \land (\text{Possession TAKEN} \lor \text{Mode 6 DP Bypass}) \land \text{PAF Census LOCKED}$$
  2. **The Four Statutory Pillars**:
     - **Pillar 1 (Award Published)**: `payroll.compensation_payroll.state = 'AwardPublished'` (or `status = 'AWARD_GENERATED'`). CMD sanction must be complete and 21-day statutory notice cleared.
     - **Pillar 2 (Claim Payment-Eligible)**: `claims.form_i_claim.claim_state = 'PaymentEligible'` (or `TribunalDeposited` for disputed claims). Title scrutiny, khatian shares, and PAN verification confirmed.
     - **Pillar 3 (Possession Taken or DP Bypass)**:
       - *CBA (Mode 1) & RFCTLARR (Mode 2)*: Physical possession must be proven on the specific schedules (`poss_status = 'TAKEN'` or `'SIGNED_LOCKED'`) verified via per-payee schedule containment (`@>`).
       - *Direct Purchase (Mode 6)*: Physical possession pre-payment is statutorily bypassed per BR-4; registered private sale deed (`deed_reg_no IS NOT NULL`) legally permits consideration payout.
     - **Pillar 4 (PAF Census Locked)**: `paf.paf_family.census_state = 'LOCKED'` with `pan_verified = true` and zero unresolved flagged assets.
  3. **Fail-Closed Diagnostics**:
     Evaluation via `ConvergenceGate.evaluate()` returns `ConvergenceDiagnosis` with `missing_pillars` (`AWARD_NOT_PUBLISHED`, `CLAIM_NOT_PAYMENT_ELIGIBLE`, `POSSESSION_NOT_TAKEN`, `CENSUS_NOT_LOCKED`). `ConvergenceGate.assertConverged()` aborts fail-closed on any unsatisfied pillar.
- **Verification Status**: **HOLDS** (Empirically verified in `tests/integration/contracts/c8-convergence-join.test.ts` & `tests/unit/disbursement/convergence-gate.test.ts`)
- **Code & Catalog Evidence**:
  - Gate: `src/modules/disbursement/services/ConvergenceGate.ts`
  - Engine: `src/modules/disbursement/services/ConvergenceService.ts`
  - Repository: `src/infrastructure/persistence/repositories/PrismaConvergenceRepository.ts`
  - SQL Procedure: `disbursement.check_convergence`
- **Enforcement Layer**: ConvergenceGate Boundary Validator + Stored Procedure + Ambient Transaction Manager (DEC-17)
- **Last Verified**: 2026-10-27

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-44 (Financial Invariant BR-39): Form-D Append-Only Financial Ledger Immutability & Cryptographic Idempotency Key ($C9$)
- **Category**: Financial Audit / Ledger Immutability / Double-Pay Prevention (M8 / C9)
- **Rule Statement**:
  1. **Append-Only Immutability**:
     `disbursement.form_d_ledger` is strictly append-only. UPDATE and DELETE privileges are permanently revoked at the PostgreSQL database grant level. Financial corrections require append-only reversal entries with negative amounts and `REV:` prefixed keys.
  2. **Authoritative SHA-256 Idempotency Key**:
     Every financial ledger transaction MUST compute a cryptographic SHA-256 idempotency key:
     $$\text{IdempotencyKey} = \text{SHA-256}(\text{batchId} : \text{lineId} : \text{claimId} : \text{amount.toFixed(2)} : \text{ifsc})$$
     Backed by PostgreSQL unique constraint `UNIQUE (idempotency_key)`. Duplicate release requests return the existing ledger record idempotently (`already_existed = true`), guaranteeing zero duplicate payments.
  3. **Batch Lifecycle Progression**:
     Batches progress strictly through $\text{DRAFT} \to \text{RELEASED} \to \text{SETTLED}$.
     - *Release* (`releaseDisbursementBatchUseCase`): Authorizes batch release, sets Form-D records to `RELEASED`, generates bank transmission file, and records whole-batch SHA-256 `batch_hash`.
     - *Settle* (`settleDisbursementBatchUseCase`): Enforces bank UTR reference recording, sets Form-D records and batch to `SETTLED`, and automatically promotes linked `claims.form_i_claim` to `Paid` status.
  4. **RFC 4180 Banking File Export**:
     Bank transmission files conform strictly to RFC 4180 CSV specifications with a 7-column layout (Line Seq, Beneficiary Name, Account Number, IFSC, Banker's rounded Amount, Transaction Reference, Narration) and a whole-batch SHA-256 checksum for banking portal validation.
- **Verification Status**: **HOLDS** (Empirically verified in `tests/unit/disbursement/FormDLedgerService.test.ts` & `tests/unit/disbursement/BankBatchFileGenerator.test.ts`)
- **Code & Catalog Evidence**:
  - Service: `src/modules/disbursement/services/FormDLedgerService.ts`
  - Generator: `src/modules/disbursement/services/BankBatchFileGenerator.ts`
  - Use Cases: `src/application/use-cases/disbursement/ReleaseDisbursementBatchUseCase.ts`, `SettleDisbursementBatchUseCase.ts`
  - Database Table: `disbursement.form_d_ledger` (`form_d_ledger_idempotency_key_key`)
- **Enforcement Layer**: PostgreSQL Schema Unique Constraints + Cryptographic SHA-256 Hasher + SettleDisbursementBatchUseCase Atomic Transaction
- **Last Verified**: 2026-10-27

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-45: Boundary Demarcation Perimeter Closure Tolerance (≤ 0.50 m) & GPS Positional Accuracy (≤ 3.0 m)
- **Category**: Physical Possession / Geodetic Boundary Invariant
- **Rule Statement**:
  1. **Traverse Sequence & Minimum Pillars**:
     Boundary demarcation requires a closed traverse of at least 3 non-collinear pillars ($P_1, P_2, \dots, P_n$) enclosing the acquired land parcel.
  2. **GPS Positional Accuracy**:
     Every boundary demarcation GPS coordinate must satisfy an accuracy threshold of $\le 3.0\text{ m}$ (`MAX_ACCURACY_THRESHOLD_METERS = 3.0`). Any pillar exceeding $3.0\text{ m}$ positional uncertainty halts certification.
  3. **Strict Perimeter Closure Error**:
     Calculated using the great-circle Haversine formula on the WGS84 ellipsoid ($R = 6,371,000\text{ m}$). The perimeter closure error (geodesic distance between the final pillar $P_n$ and the origin pillar $P_1$) must satisfy:
     $$\Delta_{\text{closure}} = d(P_n, P_1) \le 0.50\text{ m} \quad (\text{`MAX_CLOSURE_ERROR_METERS = 0.5`})$$
     Demarcations with closure error $> 0.50\text{ m}$ are rejected fail-closed with `CLOSURE_ERROR_EXCEEDS_TOLERANCE`.
  4. **Pillar Structural Integrity**:
     All demarcation pillars must be in `INSTALLED_INTACT` condition. Pillars marked `DAMAGED`, `DISPLACED`, or `MISSING` immediately halt statutory Form-IV generation.
- **Verification Status**: **HOLDS** (Empirically verified in `tests/unit/possession/boundary-demarcation.test.ts` & `tests/unit/possession/generate-form-iv.test.ts`)
- **Code & Catalog Evidence**:
  - Domain Service: `src/domain/services/possession/BoundaryDemarcationService.ts`
  - Resolver: `src/modules/document-engine/application/resolvers/FormIVPossessionResolver.ts`
  - Use Case: `src/application/use-cases/possession/GenerateFormIvCertificateUseCase.ts`
  - Database Table: `possession.record` (`pillars`, `gps_trace`, `geofence_valid`)
- **Enforcement Layer**: Pure Domain Service (`BoundaryDemarcationService`) + Form-IV Resolver + Use Case Boundary Gate
- **Last Verified**: 2026-10-27

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-46: Displaced Family Homestead Loss Invariant & 1-Plot-per-Displaced-PAF Resettlement Colony Allotment Invariant
- **Category**: Statutory R&R / Entitlement Invariant
- **Rule Statement**:
  1. **Displaced Family Classification (Residential Dwelling Invariant)**:
     A Project Affected Family (PAF) is classified as **Displaced** strictly upon verified active loss of a residential dwelling or homestead structure (active asset in asset class `STRUCTURE` or `HOMESTEAD` matching residential dwelling patterns: pucca/kutcha house, residential building, dwelling). Families losing only agricultural farmland, crops, or trees are strictly classified as **Affected** (`isDisplaced = false`) regardless of any metadata flags or self-reported category, and are statutorily barred from housing packages, shifting allowances, and the `RNR_ALLOTMENT` housing queue (`PAF_NOT_DISPLACED`).
  2. **Statutory Housing Entitlement Scale**:
     Displaced families receive:
     - Developed Resettlement Colony House Plot: $100\text{ m}^2$ in rural areas, $50\text{ m}^2$ in urban areas, OR
     - Cash-in-Lieu of House: ₹3,00,000 in rural areas, ₹5,00,000 in urban areas.
  3. **Statutory Allowances**:
     - Transportation / Shifting Allowance: Flat ₹50,000 per displaced family.
     - Subsistence Allowance: Flat ₹36,000 (₹3,000/month for 12 months) per displaced family.
     - Cattle Shed / Artisan Grant: ₹25,000 for families owning livestock, dairy, cattle shed, or artisan equipment.
     - Additional Vulnerability Grant: ₹50,000 for SC, ST, BPL, female-headed, or disabled families.
  4. **Strict 1-Plot-per-Displaced-PAF Colony Allotment Invariant**:
     Exactly one developed resettlement colony plot (`rnr.colony_plot`) may be allotted per displaced PAF family head (`paf_id`). Re-allotment attempts fail closed with `ALREADY_ALLOTTED`.
  5. **Banker's Rounding (`HALF_EVEN`)**:
     All cash entitlements materialize into `rnr.payroll_line` computed via arbitrary-precision `decimal.js` with Banker's Rounding (`ROUND_HALF_EVEN`) to exactly 2 decimal places.
  6. **Workflow Guard Enforcement**:
     In `rnr.flow.ts`, the `pafEligibilityVerified` guard is bound to `CONFIRM_DISPLACED` and `SANCTION` transitions, failing closed if `ctx.meta?.isDisplaced !== true`.
- **Verification Status**: **HOLDS** (Empirically verified in `tests/unit/rnr-payrolls/rnr-calculation.test.ts`, `colony-plot-allotment.test.ts`, `populate-rnr-payroll-lines.test.ts`, `rnr-entitlement-calculation.test.ts`)
- **Code & Catalog Evidence**:
  - Domain Service: `src/domain/services/rnr/RnrEntitlementCalculationService.ts` (`isDisplaced`)
  - Workflow Guards: `src/modules/rnr-payrolls/workflow/rnr.guards.ts` (`pafEligibilityVerified`), `src/core/workflow/flows/rnr.flow.ts`
  - Use Cases: `src/application/use-cases/rnr-payrolls/AllotColonyPlotUseCase.ts`, `PopulateRnrPayrollLinesUseCase.ts`
  - Database Table: `rnr.colony_plot` (`uq_colony_plot_allotment`), `rnr.payroll_line`
- **Enforcement Layer**: Domain Entitlement Engine + Use Case Verification Gate + Database Unique Constraints
- **Last Verified**: 2026-11-04

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-47: Encroachment Zero-Tolerance Blocker on Pillar 3 Physical Possession in 4-Way Convergence Join
- **Category**: Statutory Disbursement / Convergence Gate Invariant
- **Rule Statement**:
  1. **Zero-Tolerance Active Encroachment Invariant**:
     Any candidate plot carrying an active encroachment under the Public Premises (Eviction of Unauthorised Occupants) Act 1971 / CBA Act Section 10 immediately fails Pillar 3 (Physical Possession) in the statutory 4-Way Convergence Gate Join with error code `ENCROACHMENT_ACTIVE_BLOCKER`:
     $$\text{Active Encroachment} \implies \text{Pillar 3 FAILS} \implies \text{Convergence BLOCKED}$$
  2. **Active vs Resolved Encroachment Statuses**:
     - **Active Statuses** (Statutory Blockers): `DETECTED`, `PP_ACT_NOTICE_1_SERVED`, `EVICTION_ORDERED`, `POLICE_REQUISITIONED`.
     - **Resolved Statuses** (Clear Possession): `DEMOLISHED_VACATED`, `CLOSED`.
  3. **Direct Purchase (Mode 6) Bypass**:
     In accordance with statutory private land conveyance, Direct Purchase bypasses physical possession and encroachment blockers upon verified registered sale deed execution (`deed_reg_no IS NOT NULL`).
- **Verification Status**: **HOLDS** (Empirically verified in `tests/unit/possession/convergence-encroachment-gate.test.ts` & `tests/unit/possession/encroachment-management.test.ts`)
- **Code & Catalog Evidence**:
  - Gate: `src/modules/disbursement/services/ConvergenceGate.ts`
  - Join Engine: `src/modules/disbursement/services/ConvergenceService.ts`
  - Repository: `src/infrastructure/persistence/repositories/PrismaEncroachmentRepository.ts`
  - Use Cases: `RecordEncroachmentUseCase.ts`, `IssueEvictionNoticeUseCase.ts`, `ResolveEncroachmentUseCase.ts`
- **Enforcement Layer**: ConvergenceGate Boundary Join + Encroachment Repository + Public Premises Eviction State Machine
- **Last Verified**: 2026-10-27

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-48: Single-Writer State Mutex & Atomic Row Locking
- **Category**: Workflow Integrity / Concurrency Control & State Mutex
- **Rule Statement**:
  1. **Single-Writer Authority**:
     `WorkflowSpineEngine.route()` (`src/core/workflow/spine/engine.ts`) is the SOLE authorized writer of `public.process.state` across the entire application. Direct database updates or ORM writes to `process.state` outside of `WorkflowSpineEngine.route()` are strictly forbidden.
  2. **Row-Level Transaction Mutex**:
     Every state transition must execute inside an explicit database transaction with an exclusive row lock (`SELECT ... FROM public.process WHERE id = $1 FOR UPDATE`). This guarantees that concurrent transition requests fail-closed or sequence deterministically without race conditions.
  3. **Atomic Audit Persistence**:
     Every state change to `public.process` must atomically append an immutable record to `public.workflow_action` within the same database transaction. A state transition cannot commit without its corresponding audit action.
  4. **Automatic Claim Release**:
     On any forward, return, or routing transition, the engine automatically resets `claimed_by` to `NULL`, ensuring that the item returns to the collective pool of the target state's designated role.
  5. **Transactional Domain Event Emission**:
     Upon successful transition commitment, the engine emits the domain event `WORKFLOW_ROUTE_CHANGED` through the transactional outbox (`EventBus` / `JobDispatcherService`).
- **Verification Status**: **HOLDS** (Implemented in `src/core/workflow/spine/engine.ts`; tested in `tests/unit/workflow/spine-engine.test.ts`)
- **Code & Catalog Evidence**:
  - Engine: `src/core/workflow/spine/engine.ts` (`route()`, `createProcess()`, `claim()`, `releaseClaim()`)
  - Types: `src/core/workflow/spine/types.ts`
  - Database Table: `public.process` (row-locked via `FOR UPDATE`), `public.workflow_action`
  - Unit Tests: `tests/unit/workflow/spine-engine.test.ts`
- **Enforcement Layer**: Workflow Spine Engine + PostgreSQL Exclusive Row Lock (`FOR UPDATE`) + Database Transaction Boundary
- **Last Verified**: 2026-10-30


---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-49: PAF Census Lock Atomicity & Single ACTIVE Card (C9/C9b)
- **Category**: Census Integrity / Transactional Consistency
- **Rule Statement**:
  1. `LockPafCensusUseCase` is the ONLY path that may set `paf.paf_family.census_state = 'LOCKED'`.
  2. The census lock is a single atomic unit: the `census_state` flip, creation of the `FULL` PAF card, supersession of the previous `ACTIVE` card, and the `PafCensusLockedEvent` outbox row MUST commit inside one database transaction (via `IPafFamilyRepository.transaction`). Partial commit is forbidden.
  3. A family must never be observable as `LOCKED` without exactly one `ACTIVE`, non-superseded `FULL` card. Enforced by partial unique index `uq_paf_card_active_per_family` on `paf.paf_card (paf_id) WHERE card_status = 'ACTIVE' AND superseded_by IS NULL`.
  4. `updateCensusState` MUST fail when `updateMany().count = 0`; a superseded or missing family can never report a successful state change.
  5. Lock prerequisites are fail-closed: `pan_verified = TRUE` and zero `FLAGGED` assets lacking justification, plus the domain aggregate must be in `VERIFICATION`.
  6. Locking an already-`LOCKED` family holding an `ACTIVE` `FULL` card is an idempotent success; locking a `LOCKED` family without one fails with `paf.locked_without_active_card`.
- **Verification Status**: **HOLDS** (`src/application/use-cases/paf/LockPafCensusUseCase.ts`, `PrismaPafFamilyRepository.transaction/updateCensusState`; `db/migrations/M72_paf_census_lock_flow.sql`)
- **Code & Catalog Evidence**:
  - Use case: `src/application/use-cases/paf/LockPafCensusUseCase.ts`
  - Repo: `src/infrastructure/persistence/repositories/PrismaPafFamilyRepository.ts`
  - Migration: `db/migrations/M72_paf_census_lock_flow.sql`
- **Enforcement Layer**: Application use case + Repository transaction boundary + PostgreSQL partial unique index
- **Last Verified**: 2026-11-03

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-50: CENSUS_LOCKED → M7 Population Idempotency (C10b)
- **Category**: Payroll Provisioning / Idempotency
- **Rule Statement**:
  1. `CENSUS_LOCKED` is the ONLY event that makes a family visible to the R&R payroll engine (M7).
  2. The subscriber (`handleCensusLockedReaction`) MUST invoke `PopulateRnrPayrollLinesUseCase` for the proposal's `Drafting` payroll, not merely vulnerability-line top-up. A lock must not silently no-op.
  3. Line population MUST be idempotent per `(payroll_id, paf_id)`: `PopulateRnrPayrollLinesUseCase` skips any family that already has lines on that payroll. Because `CENSUS_LOCKED` fires once per family, replay and multi-family locks cannot duplicate entitlements.
  4. A missing `Drafting` payroll is recorded (`details.rnr_payroll = 'NO_DRAFTING_PAYROLL'`) and never blocks the census lock; the payroll builder picks the family up on its next populate call.
  5. Subscriber failures are logged with their error, never swallowed.
  6. The workflow-spine projection (`process.state`) is NEVER authoritative for M7. M7 reads `paf_family.census_state` only, so a spine projection failure must not block payroll.
- **Verification Status**: **HOLDS** (`src/core/jobs/handlers/processDomainEvent.job.ts`, `src/application/use-cases/rnr-payrolls/PopulateRnrPayrollLinesUseCase.ts`, `PrismaRnrPayrollRepository.countLinesForPaf`)
- **Code & Catalog Evidence**:
  - Subscriber: `src/core/jobs/handlers/processDomainEvent.job.ts` (`handleCensusLockedReaction`)
  - Population: `src/application/use-cases/rnr-payrolls/PopulateRnrPayrollLinesUseCase.ts`
  - Repo: `src/infrastructure/persistence/repositories/PrismaRnrPayrollRepository.ts`
- **Enforcement Layer**: Transactional outbox subscriber + use-case idempotency guard
- **Last Verified**: 2026-11-03

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-51: Module 4 Statutory Compensation Award Lifecycle & 4-Way Convergence Handoff
- **Category**: Statutory Compensation / Workflow Lifecycle & Convergence Pillar 1
- **Rule Statement**:
  1. **Canonical 7-Tier Statutory Lifecycle**: Land acquisition compensation payrolls (`compensation_payroll`) progress through an 8-state statutory lifecycle: `Drafting` $\rightarrow$ `UnitSubmitted` $\rightarrow$ `AreaVetting` $\rightarrow$ `HqVetting` $\rightarrow$ `DirectorConsent` $\rightarrow$ `CmdSanction` $\rightarrow$ `AwardPublished` (or terminal `Rejected`).
  2. **Statutory Handoff to Module 8 Convergence**: Module 4 terminates exclusively upon reaching `AwardPublished`. It does NOT execute banking disbursement, payment batches, or bank transmission (which belong to Module 8 / BR-4 / BR-5 / BR-6). Reaching `AwardPublished` serves as statutory Pillar 1 (Award Pillar) of the 4-Way Convergence Gate for disbursement.
  3. **Mandatory Anti-Duplication Ceremony Gate**: Transition from `Drafting` to `UnitSubmitted` strictly requires the statutory 4-signature anti-duplication certification ceremony (`antiDuplicationSigned` guard, BR-3), ensuring surveyor, revenue officer, finance officer, and project officer endorsements before submission to Area.
  4. **Valuation Reconciliation Guard**: Transition from `AreaVetting` to `HqVetting` strictly requires that cumulative approved line item totals match the award header's `total_award` within 0.01 tolerance (`valuationReconciled` guard) along with mandatory checklist clearance.
  5. **CMD Sanction Milestone & Permanent Award Number Allocation**: Transition from `CmdSanction` to `AwardPublished` strictly requires recorded CMD administrative sanction (`cmdSanctionCompleted` guard), which triggers permanent award number allocation (`allocateAwardNo`) and stamps publication metadata.
- **Verification Status**: **HOLDS** (Verified 2026-11-05 in `tests/unit/workflow/` and `tests/unit/payrolls/`)
- **Code & Catalog Evidence**:
  - Workflow State Machine: `src/core/workflow/flows/payroll.flow.ts`
  - Guards & Use Cases: `src/modules/payrolls/workflow/payroll.guards.ts`, `src/core/workflow/spine/guards.ts`, `src/application/use-cases/payrolls/AdvanceCompensationPayrollUseCase.ts`
  - Checklist Migration: `db/migrations/M84_compensation_payroll_checklist_rules.sql`
  - Routing Service: `src/core/workflow/services/TransitionRouter.ts`, `UnifiedRoutingActionDialog.tsx`
  - Unit Tests: `tests/unit/workflow/entitlement-spine-integration.test.ts`, `tests/unit/workflow/flows.test.ts`, `tests/unit/payrolls/AdvanceCompensationPayrollUseCase.test.ts`
- **Enforcement Layer**: Workflow Spine Engine + Guards Registry + Application Use Case + Database Checklist Rules
- **Last Verified**: 2026-11-05

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-52: Multi-Khatian Plot Area Remaining Allocation Invariant
- **Category**: Land Acquisition / RoR & Share Register Statutory Entitlement
- **Rule Statement**:
  1. **Multi-Khatian Plot Mapping**: A single survey plot schedule (`acquisition.plot_schedule`) may be shared across multiple Khatians (`master.khatian`) or registered across multiple shares.
  2. **Cumulative Allocation Bound**: The cumulative sum of all shares allocated to a plot across all khatians ($\sum \text{share\_acres}$) must never exceed the plot's total statutory acquired area (`plot_schedule.to_be_acquired_area`):
     $$\sum_{k \in \text{Khatians}} \text{AllocatedArea}(k, p) \le \text{to\_be\_acquired\_area}(p)$$
  3. **Remaining Area Validation**: When adding share entries, the system computes $\text{RemainingArea} = \text{to\_be\_acquired\_area} - \sum \text{AllocatedArea}$. Any new entry or batch of entries where $\sum \text{new\_share\_acres} > \text{RemainingArea} + 0.0001$ is rejected both client-side and server-side with statutory error: `Area exceeds remaining: requested X Ac, remaining Y Ac (total Z Ac, allocated W Ac)`.
  4. **Atomic Batch Multi-Mapping**: Users may map 1 Plot $\rightarrow$ Multiple Khatians or 1 Khatian $\rightarrow$ Multiple Plots in a single atomic transaction.
  5. **Auto-Population & Presets**: Selection of a plot automatically populates the plot type badge, plot number, bata number, and remaining area. Selection of `GOVT_DEPARTMENT` or `FOREST_DEPARTMENT` auto-populates statutory authority names and department codes from configured presets (`GOVT_DEPT_PRESETS`, `FOREST_DEPT_PRESETS`).
- **Verification Status**: **HOLDS** (Verified 2026-11-13 in `tests/unit/claims/share-register-multi-khatian.test.ts`)
- **Code & Catalog Evidence**:
  - Repository: `src/infrastructure/persistence/repositories/PrismaShareRegisterRepository.ts` (`addBatchEntries`, `addEntry`, `getPlotAllocatedArea`, `getShareRegisterView`)
  - Interface: `src/modules/land-acquisition/interfaces/IShareRegisterRepository.ts`
  - API Route: `src/app/api/claims/share-register/route.ts` (`action === 'add_batch'`, `action === 'get_plot_area'`)
  - UI Component: `src/shared/components/coalrr/claims/ShareRegisterPanel.tsx` (`PlotDetailCard`, `KhatianRowEditor`, Mode Toggle)
  - Unit Tests: `tests/unit/claims/share-register-multi-khatian.test.ts`, `tests/unit/shared/utils/plot-khatian.test.ts`
- **Enforcement Layer**: Dual-layer (Server-Side Repository Validation + Client-Side Realtime Guard & Running Sum)
- **Last Verified**: 2026-11-13


---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-53: Land Purchase Tally Deduplication & Co-owner Share Integrity Invariant
- **Category**: Land Acquisition & Financial Tally / Co-owner Share Integrity & Anti-Duplication
- **Rule Statement**:
  1. **Cadastral Mouza Composite Uniqueness**:
     Survey plot numbers repeat across revenue villages (mouzas) starting from plot 1; plot uniqueness is statutorily valid only within its Mouza boundary (`mouza_lgd`). Enforced at the database level via composite partial unique index `acquisition.uq_plot_schedule_mouza_plot_active` on `(proposal_id, mouza_lgd, UPPER(TRIM(plot_no))) WHERE (del_ts IS NULL AND acq_status NOT IN ('CANCELLED', 'WITHDRAWN', 'CLOSED'))`. Similarly, Khatian records are unique per Mouza and tenancy type via `master.uq_khatian_mouza_no_type`.
  2. **Co-Owner Share Integrity Invariant**:
     The aggregate sum of co-owner shares for any plot schedule slice must never exceed the total acquired area of the parcel:
     $$\sum_{i} \text{share\_acres}_i \le \text{to\_be\_acquired\_area} + 0.0001\text{ Ac}$$
     Enforced at the database level by PostgreSQL triggers `master.trg_khatian_share_aggregate_limit` on `master.khatian_share` and `claims.trg_share_register_plot_area_limit` on `claims.share_register`, immediately raising a statutory exception on any over-allocation attempt.
  3. **Single-Benefit Lifetime & Project Boundaries**:
     - Absolute lifetime limit of at most 1 colliery employment appointment per PAN across all time (`employment.uq_employment_application_appointed_pan_lifetime`, BR-1).
     - At most 1 active nominee pool per PAN per project (`employment.uq_nominee_pool_proj_pan_active`, BR-10).
     - At most 1 active PAF family per PAN per project (`paf.uq_paf_family_proj_pan_active`, BR-27).
     - At most 1 resettlement colony plot allotment per displaced PAF family (`rnr.uq_colony_plot_allotment`, `rnr.uq_rnr_plot_allotment_paf`, BR-46).
     - At most 1 compensation payroll line per share register slice (`payroll.uq_compensation_payroll_line_share`).
     - At most 1 statutory grant allowance per PAF family per payroll (`rnr.uq_rnr_payroll_line_grant`).
  4. **CTE Pre-Aggregated SSoT Reconciliation (Cartesian Explosion Prevention)**:
     In statutory tally reporting, benefits (cash compensation, bank disbursements, colliery employment, and R&R grants) must be pre-aggregated into separate Common Table Expressions (CTEs) at their respective entity grains (`share_reg_id`, `owner_id`) before joining at the canonical 1:1 grain of `(proposal_id, schedule_id, share_reg_id)`. Direct relational cross-joining of child arrays is strictly prohibited to prevent row multiplication and distorted financial audits.
- **Verification Status**: **HOLDS** (Verified 2026-11-17)
- **Code & Catalog Evidence**:
  - Migration Script: `scripts/sql/m91_land_purchase_tally_deduplication.sql` & `db/migrations/M91_land_purchase_tally_deduplication_guards.sql`
  - Database View: `acquisition.v_land_purchase_tally_report`
  - Repository & Use Case: `src/infrastructure/persistence/repositories/PrismaLandPurchaseTallyRepository.ts`, `src/application/use-cases/land-acquisition/GetLandPurchaseTallyReportUseCase.ts`
  - Interface: `src/modules/land-acquisition/interfaces/ILandPurchaseTallyRepository.ts`
  - DI Container: `src/infrastructure/di/modules/land.di.ts` (`landPurchaseTallyRepository`, `getLandPurchaseTallyReportUseCase`)
- **Enforcement Layer**: Database Unique Partial Indexes + PostgreSQL Triggers + CTE Pre-Aggregation View + Clean Architecture Use Case
- **Last Verified**: 2026-11-17

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-54: Workflow Desk Claim Exclusivity & Sender Pre-Claim Recall Lifecycle
- **Category**: Workflow Architecture / Single-Writer Desk Claim & Statutory Dispatch Lifecycle (DEC-40)
- **Rule Statement**:
  1. **Working Desk Claim Exclusivity**:
     - When an authenticated officer claims a workflow proposal (`public.process.claimed_by === user.id`), ONLY that claimant (or a privileged administrator holding `*`) can access or execute forward, return, and review actions.
     - For all non-claimants, forward, return, and review actions are locked fail-closed across both backend (`WorkflowSpineEngine.route`, `GetAvailableRoutesUseCase`) and frontend (`GenericWorkflowActionCenter`, `GenericWorkflowHeroHeader`, `UnifiedRoutingActionDialog`, `WorkflowInboxView`), returning clear feedback identifying the current claimant.
  2. **Sender Pre-Claim Recall / Re-Forward**:
     - When an officer forwards a proposal to a receiving role, the process enters the target stage in an unassigned pool (`public.process.claimed_by IS NULL`).
     - **Before any officer in the target role claims the process**, the previous forwarder (the actor of the latest `workflow_action`) retains the statutory right to recall the proposal back to their own desk or re-forward it with corrected instructions.
     - Upon recall by the sender, the process returns to `latestAction.from_state` and `public.process.claimed_by` is atomically re-pinned to the recalling officer so they immediately regain custody.
  3. **Target Claim Boundary Gate**:
     - The moment an officer in the target desk claims the proposal (`public.process.claimed_by = target_officer_id`), the sender's recall window is permanently closed.
     - Attempted recall or re-forward by the previous sender is rejected with `CANNOT_RECALL_CLAIMED: This workflow has already been claimed by Officer #[id] in the receiving desk. Only the claimant can take action.`
- **Verification Status**: **HOLDS** (Empirically verified in `tests/unit/workflow/claim-exclusivity-and-reforward.test.ts`)
- **Code & Catalog Evidence**:
  - Engine: `src/core/workflow/spine/engine.ts` (`executeRoute`, `claim`, `releaseClaim`)
  - Use Cases: `src/application/use-cases/workflow/spine/GetAvailableRoutesUseCase.ts`, `GetWorkflowHistoryUseCase.ts`
  - Service: `src/core/workflow/services/WorkflowHeaderService.ts` (`claim`, `previousAction`)
  - API Routes: `src/app/api/workflow/routing-action/[id]/re-execute/route.ts`, `src/app/api/workflow/spine/route/route.ts`
  - UI Components: `src/shared/components/coalrr/workflow/GenericWorkflowActionCenter.tsx`, `GenericWorkflowHeroHeader.tsx`, `UnifiedRoutingActionDialog.tsx`, `ReExecuteRouteDialog.tsx`, `WorkflowInboxView.tsx`
  - Tests: `tests/unit/workflow/claim-exclusivity-and-reforward.test.ts`
- **Enforcement Layer**: Clean Architecture Engine + API Route Guards + Header Summary Resolution + Declarative UI Action Gates
- **Last Verified**: 2026-11-17

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-55: Offline Corporate Governance via Evidentiary Milestones (HQ L&RE Operational Boundary)
- **Category**: Organizational Scope / Corporate Governance / Milestone Ledger Boundary
- **Rule Statement**:
  1. **User Scope Boundaries & HQ L&RE Exclusivity**:
     Operational user login scopes in this application are strictly confined to:
     - `UNIT`: Colliery / mine-level operations (`mine_cd` bound)
     - `AREA`: Area-level administration (`area_cd` bound)
     - `HQ`: Corporate headquarters administration. At the **HQ level, ONLY officers of the Land & Revenue / Land & Estate (L&RE) Department and the General Manager (GM L&RE)** operate within the software.
  2. **Apex Offline Governance Invariant**:
     All other corporate apex entities (Director Personnel, Director Technical, Director Finance, CMD, Corporate Board of Directors, Ministry of Coal) do **NOT** operate as interactive login users or workflow route actors in this application. Their reviews, consents, committee clearances, board resolutions, and executive sanctions occur through physical, offline committee meetings and executive proceedings.
  3. **Evidentiary Milestone Capture**:
     Operating officers (HQ L&RE officers, GM L&RE, and Area officers) record these offline sanctions in the application as evidentiary milestones (`manual_milestone`) under `master.milestone_definition` (e.g., `BOARD_RESOLUTION`, `CMD_SANCTION`, `SCREENING_COMMITTEE_CLEARANCE`, `GAZETTE_PUBLICATION`), capturing the formal order reference number, execution date, remarks, and scanned signed PDF attachment.
  4. **Software Workflow Independence**:
     Software workflows must never route to, wait on, or block for interactive approval by a "BOARD", "CMD", or functional Director user account. In-app workflow routing at HQ terminates with the designated functional software authority (**HQ L&RE Department Officers and GM L&RE**) upon verification of recorded evidentiary milestones.
- **Verification Status**: **RATIFIED & BINDING** (Ratified 2026-11-18)
- **Code & Catalog Evidence**:
  - Config: `src/core/config/milestone.config.ts` (`MODULE_CODES.EMPLOYMENT_APP` milestones: `BOARD_RESOLUTION`, `CMD_SANCTION`, `SCREENING_COMMITTEE_CLEARANCE`, `GAZETTE_PUBLICATION`)
  - Database Table: `master.milestone_definition`, `public.manual_milestone`
  - UI Panel: `src/shared/components/coalrr/ManualMilestonePanel.tsx`
  - Flow Definition: `src/core/workflow/flows/employment.flow.ts` & `src/core/workflow/flows/payroll.flow.ts` (terminal HQ actor: `gm_lre`, `gm_lre_hq`)
  - View Component: `src/shared/components/coalrr/views/EmploymentView.tsx` (Milestones Tab)
- **Enforcement Layer**: Milestone Tracking Subsystem + Scope Boundary Rule + Flow State Machine Role Constraints
- **Last Verified**: 2026-11-18

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-56: Statutory Multi-Landowner Separate Form-A Deeds Execution Invariant
- **Category**: Statutory Employment / Multi-Landowner Pooling / Document Engine
- **Rule Statement**:
  1. **Separate Form-A Deeds for Pooled Contributions**:
     Under statutory CIL R&R Policy 2012, when multiple land losers pool their land holdings to sponsor a single employment candidate to meet the $\ge 2.0000$ acre eligibility threshold, each contributing landowner must execute a separate, distinct statutory Form-A deed for their contributed land share.
  2. **Landowner-Specific Deed Generation**:
     When downloading Form-A with `contribution_id` specified, `FormAResolver` resolves the deed fields (Landloser Name, Father's Name, PAN, photo, voter ID, address, offered land share, and plot schedule) specifically for that contributing landowner rather than defaulting to the first claim in the pool.
  3. **Contribution-Level Document Storage & Isolation**:
     Signed Form-A deeds are stored in `public.file_attachment` under `entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION` (`'nominee_pool_contribution'`) linked by `entity_id = contribution_id`. Uploading or updating one landowner's signed deed must never overwrite another landowner's signed instrument.
  4. **Backward Compatibility & Pool-Level Attachment**:
     For single-owner nomination pools and primary creator submissions, the system also maintains an attachment at `entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL` (`'nominee_pool'`) linked by `entity_id = pool_id`.
  5. **Enterprise FileUploader Integration**:
     All file attachment workflows for Form-A deeds in the Citizen Portal must utilize the enterprise reusable `<FileUploader>` component (`src/modules/file-management/components/FileUploader.tsx`) with real-time validation, progress indication, and token-safe upload actions.
- **Verification Status**: **HOLDS** (Empirically verified in `tests/unit/employment/MultiLandownerFormA.test.ts`)
- **Code & Catalog Evidence**:
  - Config: `src/core/config/module-codes.config.ts` (`CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION`)
  - Endpoints: `src/app/api/claims/nomination-form-a/route.ts` (GET & PATCH), `src/app/api/claims/nomination-form-a/download/route.ts`
  - Resolver: `src/modules/document-engine/application/resolvers/FormAResolver.ts`
  - UI Component: `src/app/citizen/nomination/CitizenNominationView.tsx`
  - Tests: `tests/unit/employment/MultiLandownerFormA.test.ts`
- **Enforcement Layer**: Document Engine Resolver + API Route Handlers + Entity Type Validation + Enterprise FileUploader
- **Last Verified**: 2026-11-22

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-57: Citizen Portal Nomination Record Visibility & Scope Isolation Invariant
- **Category**: Security / Multi-Tenant Isolation / Citizen Portal Entitlements
- **Rule Statement**:
  1. **Nominated Candidate Visibility**:
     A citizen authenticated in the Citizen Portal who is the nominated candidate in an employment nomination pool (`nominee_pan_hash` matches citizen's authenticated PAN or Aadhaar/EPIC hash, with fallback to `nominee_pan_last4` and case-insensitive full name match) can exclusively view and download nomination records for pools in which they are the designated nominee. They must never see nomination records belonging to other candidates or unrelated landowners.
  2. **Landowner Visibility**:
     A landowner citizen authenticated in the Citizen Portal can exclusively view nomination records for pools that they created (`pool.owner_id` or `pool.entry_by`) or contributed land shares to via their verified Form-I claims or share register records (`claim.citizen_id_hash`, `claim.citizen_id`, `claim.owner_id`, or `share_register.owner_id`).
  3. **Zero Cross-Citizen Leakage**:
     An unrelated citizen (neither the nominated candidate nor a contributing landowner of a pool) has zero visibility into that pool; `submitted_nominations` returns strictly empty (`[]`), and download/upload requests are rejected with HTTP 401 Unauthorized.
  4. **Multi-Landowner Contribution Isolation & Deed Protection**:
     In a multi-landowner pool where multiple landowners contribute distinct land shares, each landowner's view marks only their own contributed share as `is_my_contribution: true`. A landowner cannot upload, replace, or overwrite another landowner's signed Form-A deed, and cannot download another landowner's contribution deed with their personal particulars (rejected with HTTP 403 Forbidden).
  5. **Nominee PAN Discovery Guarantee**:
     When submitting a Form-A nomination via `POST /api/claims/nomination-form-a`, if `nominee_pan_no` is provided, `nominee_pan_hash` and `nominee_pan_last4` must be computed and persisted on the nominee pool so the candidate can immediately discover and access their nomination upon logging into the Citizen Portal using PAN OTP.
- **Verification Status**: **HOLDS** (Empirically verified in `tests/unit/employment/MultiLandownerFormA.test.ts`)
- **Code & Catalog Evidence**:
  - API Routes: `src/app/api/claims/nomination-form-a/route.ts` (GET, POST, PATCH), `src/app/api/claims/nomination-form-a/download/route.ts` (GET)
  - UI Component: `src/app/citizen/nomination/CitizenNominationView.tsx` (Dynamic role badge & auto-switch to list tab for pure candidates)
  - Tests: `tests/unit/employment/MultiLandownerFormA.test.ts`
- **Enforcement Layer**: API Route RBAC & Scoping Filters + Citizen Identity Resolution + Download/Upload Guard Gates
- **Last Verified**: 2026-11-22

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-58: Unique Land Share Pledging Invariant Across Nominee Pools (Anti-Double-Pledging)
- **Category**: Statutory Employment / Land Pledging Integrity / Anti-Fraud Invariant
- **Rule Statement**:
  1. **Strict 1:1 Share-to-Pool Active Pledge**:
     Under statutory CIL R&R Policy 2012 and the West Bengal Land Acquisition Framework, a verified land share slice (`share_reg_id`) can be pledged to at most ONE active or consumed nominee pool at any given time.
  2. **Zero Double-Pledging**:
     No land share may appear in multiple nominee pools unless all previous pledges for that share have been formally revoked (`status = 'REVOKED'`). Double-pledging across distinct pools (`status IN ('ACTIVE', 'CONSUMED')`) is strictly forbidden and rejected at the database engine level.
  3. **Dual Enforcement Architecture**:
     - **Database Partial Unique Index**: `employment.nominee_pool_contribution(share_reg_id)` with condition `WHERE status != 'REVOKED'` (`uq_nominee_pool_contrib_share_active`) physically guarantees relational uniqueness in PostgreSQL.
     - **Database Pre-Operation Trigger**: Trigger `trg_chk_nominee_pool_share_unique` executing `employment.fn_check_nominee_share_unique()` fires BEFORE INSERT OR UPDATE of `share_reg_id, status` on `employment.nominee_pool_contribution` and raises a descriptive statutory exception (`STATUTORY_VIOLATION: Share % is already pledged to another active or consumed nominee pool`).
- **Verification Status**: **HOLDS** (Verified 2026-11-23)
- **Code & Catalog Evidence**:
  - Database Migration: `db/migrations/M97_nominee_pool_unique_share_pledge_guard.sql`
  - Unique Index: `uq_nominee_pool_contrib_share_active` ON `employment.nominee_pool_contribution(share_reg_id)` WHERE `status != 'REVOKED'`
  - Trigger Function: `employment.fn_check_nominee_share_unique()`
  - Trigger: `trg_chk_nominee_pool_share_unique` BEFORE INSERT OR UPDATE OF share_reg_id, status ON `employment.nominee_pool_contribution`
  - Seeder: `prisma/seed/nominee_pool.seed.ts` (pools distinct unpledged shares for Rajesh Sahoo and Amit Kumar Sharma)
- **Enforcement Layer**: PostgreSQL Partial Unique Index + PostgreSQL BEFORE Trigger Guard + Seeder Invariants
- **Last Verified**: 2026-11-23

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-59: Action User Task Completion Snapshotting & Retrospective Audit Traceability
- **Category**: Workflow Architecture / Statutory Audit Traceability / SSoT
- **Rule Statement**:
  1. **Write-Time Task Snapshotting**:
     Every workflow state transition executed via `WorkflowSpineEngine.route()` must atomically snapshot the complete collection of operational tasks, statutory checklist validations, milestone recordings, document attachments, and prerequisite gate clearances performed by the officer during their stage review into the immutable audit record (`public.workflow_action.meta.tasks_completed`).
  2. **Snapshot Invariant**:
     The snapshotted `tasks_completed` array encapsulates:
     - **Checklist Rules**: All satisfied/verified checklist rules (`chk_code`, `title`, verification status, document IDs) from `master.checklist_submission` and `master.checklist_requirement_rule`.
     - **Statutory Milestones**: All physical and offline milestones (`milestone_type`, reference numbers, authority names, outcomes) from `public.manual_milestone`.
     - **Document Attachments**: All supporting instruments, statutory notices, and certificates attached during the review stage.
     - **Prerequisite Gates**: All transition edge guards and statutory gates evaluated and cleared.
     - **Custom Clearances**: Any explicit domain tasks or checklist clearances passed in `RouteParams.tasksCompleted` or `params.meta.tasks_completed`.
  3. **Dynamic Retrospective Compilation**:
     For legacy actions created before snapshotting was introduced, `GetWorkflowHistoryUseCase` dynamically reconstructs completed checklist submissions and manual milestones for that entity and actor, ensuring complete retrospective transparency without database migrations.
  4. **Timeline UI Transparency**:
     Every timeline node in `<UnifiedWorkflowTimeline />` and `<RoutingHistoryDrawer />` renders an interactive "Tasks Completed during this Stage" card displaying categorized task badges (Checklist, Milestone, Document, Gate, Action Item), reference metadata, document preview/download triggers, and completion statuses.
- **Verification Status**: **HOLDS** (Verified 2026-11-23)
- **Code & Catalog Evidence**:
  - Engine: `src/core/workflow/spine/engine.ts` (`executeRoute` task compilation into `mergedMeta.tasks_completed`)
  - Types: `src/core/workflow/spine/types.ts` (`WorkflowTaskCompleted`, `RouteParams`, `WorkflowActionDTO`)
  - Use Case: `src/application/use-cases/workflow/spine/GetWorkflowHistoryUseCase.ts` (`tasksCompleted` mapping & fallback reconstruction)
  - UI Components: `src/shared/components/coalrr/workflow/UnifiedWorkflowTimeline.tsx` (`ActionCompletedTasksList`), `src/shared/components/coalrr/workflow/RoutingHistoryDrawer.tsx`
  - Tests: `tests/unit/workflow/workflow-tasks-completed.test.ts`
- **Enforcement Layer**: Workflow Spine Engine Dynamic Engine Execution + Clean Architecture Use Case Mapping
- **Last Verified**: 2026-11-23







---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-60: Airtight Calculation, Deduplication & Sanctioned Quota Hard Backstops
- **Category**: Cross-Module Financial Arithmetic, Statutory Cadastre & Employment Quota Integrity
- **Rule Statement**:
  1. **Direct Purchase Registered Sale Deed Deduplication**:
     Registered sale deeds for Direct Purchase transactions are recorded at the proposal level in `acquisition.acq_proposal(deed_reg_no)`. A partial unique index (`uq_acq_proposal_deed_reg_no`) guarantees that no registered deed can be reused across multiple active proposals.
  2. **Canonical Project Column Naming & Hard Quota Backstop (`proj_cd`)**:
     The authoritative foreign key column identifying projects across all 13 PostgreSQL schemas is strictly `proj_cd` (matching PK `master.project.proj_cd`; never `project_id`). Hard database triggers on `disbursement.entitlement_ledger` (`trg_project_job_quota_limit`) and `employment.application` (`trg_chk_application_project_job_quota`) prevent allocating jobs or appointing candidates when cumulative allocated employment exceeds `master.project.total_emp_sanctioned`.
  3. **Mathematical Closure on Compensation Payroll Lines**:
     Every compensation payroll line must satisfy arithmetic closure within 2 paise tolerance:
     $$\text{total\_award} \equiv \text{land\_value} + \text{asset\_value} + \text{solatium\_amount} + \text{escalation\_amount}$$
     enforced via check constraint `chk_cpl_mathematical_closure`.
  4. **Disbursement Order Component Sum Closure**:
     Every disbursement order must satisfy component sum closure within 2 paise tolerance:
     $$\text{total\_amount} \equiv \text{amount\_land} + \text{amount\_rnr}$$
     enforced via check constraint `chk_order_component_sum`.
  5. **Cross-Proposal Cadastral Plot Capacity Gate**:
     Cumulative `to_be_acquired_area` across all active proposals for any physical cadastral plot (`master.land_plot.plot_id`) cannot exceed the plot's gross registered area (`total_ror_area`), enforced via trigger `trg_cross_proposal_plot_capacity` on `acquisition.plot_schedule`.
  6. **Early Nominee Pooling Appointment Lock**:
     Trigger `trg_nominee_candidate_not_appointed` on `employment.nominee_pool` immediately blocks any candidate who has already received a lifetime appointment (`employment.application.state = 'APPOINTED'`) from being entered into a new nomination pool.
  7. **Disbursement Line Ceiling & Double Reversal Prevention**:
     Disbursed amounts on `disbursement.order_line` cannot exceed determined compensation awards (`cpl.total_award`) via trigger `trg_order_line_amount_vs_award`. Duplicate reversals (`REV:%`) on `disbursement.form_d_ledger` are blocked via trigger `trg_prevent_double_reversal`.
- **Verification Status**: **HOLDS** (Verified 2026-11-24)
- **Code & Catalog Evidence**:
  - Database Migration: `db/migrations/M99_airtight_calculation_and_deduplication_guards.sql`
  - Unique Index: `uq_acq_proposal_deed_reg_no` ON `acquisition.acq_proposal(UPPER(TRIM(deed_reg_no)))`
  - Check Constraints: `chk_cpl_mathematical_closure`, `chk_order_component_sum`, `chk_rnr_payroll_line_amounts`, `chk_acq_proposal_deed_non_empty`
  - Triggers: `trg_project_job_quota_limit`, `trg_chk_application_project_job_quota`, `trg_form_i_claim_plots_sync`, `trg_cross_proposal_plot_capacity`, `trg_nominee_candidate_not_appointed`, `trg_order_line_amount_vs_award`, `trg_prevent_double_reversal`
- **Enforcement Layer**: PostgreSQL Check Constraints + Partial Unique Indexes + Multi-Table Before/After Trigger Guards
- **Last Verified**: 2026-11-24

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-61: Statutory Claims Intake Verification & Share Register Linkage Gates
- **Category**: Land Acquisition Claims / Statutory Cadastre / Identity Fraud Prevention
- **Rule Statement**:
  1. **Plot Schedule Acquisition Status Gate**:
     A Form-I claim cannot be submitted on any plot whose acquisition status is `CANCELLED`, `WITHDRAWN`, or `DROPPED`, or whose schedule is tagged `annexure_state = 'B'` (fully acquired/dropped). Any claim referencing such plots must be rejected before creation.
  2. **Proposal Statutory Notification Gate**:
     Claims intake can only occur when the parent acquisition proposal is active and has attained statutory notification / fork event status according to the acquisition regime:
     - **Mode 1 (CBA Act 1957)**: At or past Gazette Section 9 publication (`GAZETTE_S9_PUBLISHED`, `GAZETTE_S11_PENDING`, `GAZETTE_S11_PUBLISHED`, `MUTATION_PENDING`, `PUBLISHED`, `APPROVED`).
     - **Mode 2 (RFCTLARR 2013)**: At or past Section 19 declaration publication (`SEC19_PUBLISHED`, `MUTATION_PENDING`, `PUBLISHED`, `APPROVED`).
     - **Mode 6 (Direct Purchase)** & Consensual Modes: At or past Registered Sale Deed Execution (`DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, `PUBLISHED`, `APPROVED`).
     Unnotified proposals (e.g. `Drafting`, `UnitSubmitted`, `AreaVetting`) strictly reject citizen claim submissions with `claims.proposal_not_statutorily_notified`.
  3. **Share Register Lock Gate**:
     For register-first statutory modes (CBA Act and RFCTLARR), the RoR share register for the proposal must be formally locked by the surveyor (`register_locked_ts IS NOT NULL`) before claims intake opens. Rejects with `claims.share_register_not_locked` if unlocked.
  4. **Citizen Entitlement Verification Gate**:
     Claimant identity (hashed PAN / citizen ID) must match an unclaimed share slice (`claims.share_register.share_status = 'UNCLAIMED'`) on the target plot. Slices with conflicting PAN hashes or non-UNCLAIMED statuses are ineligible. If no unclaimed share slice exists for the claimant's PAN on the plot, the submission is rejected with statutory grievance direction (`claims.no_unclaimed_share_for_pan`).
  5. **Deterministic Claim Code & Atomic Share Register Linkage**:
     Every claim allocates a collision-resistant deterministic code (`FORM1-YYYY-XXXXX`) via database sequence or counter without `Math.random()`. Upon claim creation, the matching `claims.share_register` row is atomically updated to `share_status = 'CLAIMED'` and bound to `claim_id = claim.id`, while `claims.form_i_claim` links `share_reg_id` and verified `owner_id` within the same atomic transaction.
- **Verification Status**: **HOLDS** (Verified 2026-11-24)
- **Code & Catalog Evidence**:
  - Use Case: `src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts` (Gates 1–4, deterministic sequence allocation, atomic share register linkage)
  - Repository: `src/infrastructure/persistence/repositories/PrismaClaimRepository.ts` (`create` atomic `$transaction` with `share_register.update`, `findPlotScheduleByNoOrId`, `allocateClaimCode`)
  - Interface: `src/modules/land-acquisition/interfaces/IClaimRepository.ts` (`allocateClaimCode`)
  - Tests: `tests/unit/claims/submit-claim-statutory-gates.test.ts` (10 passing tests), `tests/unit/gates/share-register-contract-gate.test.ts` (6 passing tests), `tests/unit/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.test.ts` (2 passing tests), `tests/integration/claims/m3-claims-e2e.test.ts` (3 passing tests)
- **Enforcement Layer**: Clean Architecture Application Use Case + Domain Repository Atomic Transaction + Database State Machine Verification
- **Last Verified**: 2026-11-24

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-62: Statutory Security & Identity Boundary Invariants (Form-A XOR, SSoT Citizen Capabilities, KYC DOB Protection, devOtp Production Guard)
- **Category**: Security / Statutory Nomination / Identity Protection / RBAC
- **Rule Statement**:
  1. **Form-A Write-Side XOR Guard**:
     Statutory Nomination Form-A write operations (`POST /api/claims/nomination-form-a`) must enforce write-side XOR check before creating/upserting pool contributions. If a plot or share has opted for monetary compensation (`opted_monetary_in_lieu === true` or share status `EXHAUSTED_MONETARY`), the submission MUST fail-closed with HTTP 400 Bad Request ("Plot has opted for monetary compensation in lieu of employment. Cannot be pledged for nominee employment.").
  2. **Single Citizen Capability Map SSoT**:
     Citizen portal permissions are defined in a single authoritative source of truth (`src/core/authorization/config/citizen-capabilities.config.ts`), directly consumed by both the middleware authorization engine (`authorizeApi`) and the database role seeder (`roleDefinitions['Citizen']`), preventing RBAC drift.
  3. **KYC-Lookup Demographic Protection / DOB Verification**:
     Citizen KYC lookup (`/api/citizen/auth/kyc-lookup` and `/api/citizen/nomination/kyc-lookup`) must verify input `dob` against stored `date_of_birth` (normalized to YYYY-MM-DD). If mismatched, stored name and demographics MUST NOT be revealed; the endpoint returns the fail-closed `MANUAL_ENTRY` shape (`matched: false, source: 'MANUAL_ENTRY'`).
  4. **devOtp Production Safety Guard & Pool Acreage Constant**:
     `authConfig.allowTestOtpExposure` enforces a strict production guard that throws an error if attempted in production. Employment pooling acreage strictly references `employmentConfig.minPoolAcreage` instead of hardcoded float literals, and project code resolution validates against `master.project` without fallback to `'DEFAULT'`.
- **Verification Status**: **HOLDS** (Verified 2026-11-24)
- **Code & Catalog Evidence**:
  - `src/app/api/claims/nomination-form-a/route.ts` (write-side XOR check, `employmentConfig.minPoolAcreage`, strict project resolution)
  - `src/core/authorization/config/citizen-capabilities.config.ts` (authoritative SSoT)
  - `src/core/authorization/middleware/authorize.ts` (wires `CITIZEN_CAPABILITIES`)
  - `prisma/seed/role.seed.ts` (wires `CITIZEN_CAPABILITIES` into Citizen role)
  - `src/app/api/citizen/auth/kyc-lookup/route.ts` & `src/app/api/citizen/nomination/kyc-lookup/route.ts` (DOB comparison & demographic protection)
  - `src/core/config/auth.config.ts` (startup and execution production guards)
  - Tests: `tests/unit/api/citizen/kyc-lookup.test.ts`, `tests/unit/auth/test-otp-exposure.test.ts`, `tests/unit/employment/form-a-xor-and-citizen-ssot.test.ts`
- **Enforcement Layer**: API Route Handlers + Zod Validation + Authorize Middleware + Auth Config Guards
- **Last Verified**: 2026-11-24

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-63: UNVERIFIED Citizen Claims Require Officer Adjudication Before Any Payment
- **Category**: Land Acquisition Claims / Cadastre Integrity / Financial Control
- **Rule Statement**:
  1. **UNVERIFIED track discriminator**: A Form-I filed by a citizen absent from the ROR-derived share register is stored with `match_status = 'UNVERIFIED'` and `share_reg_id = NULL`. No `claims.share_register` or `master.khatian_share` row may be fabricated from a citizen declaration.
  2. **Statutory gates still hold**: active plot in `plot_schedule` (not Annexure B / `DROPPED`), proposal statutorily notified, share register locked, and the per-citizen-per-plot active-claim dedupe. A register MISMATCH without an explicit track choice is refused with `claims.no_register_match_choose_track`.
  3. **Declaration and quota**: intake requires `false_claim_declaration_accepted` (Q16) and title-proof documents, and is capped at `CLAIM_UNVERIFIED_OPEN_QUOTA` (3) open UNVERIFIED claims per PAN per proposal. Rejections do not count.
  4. **Adjudication is the only path to `MATCH`**: an authorised officer must select an existing `UNCLAIMED` slice on the same plot whose owner matches the claimant PAN, and may not award more acres than the slice carries. The slice link (`claim_id`, `claim_source = 'CITIZEN'`, `share_status = 'CLAIMED'`), `match_status = 'MATCH'`, `match_score = 1`, `match_detail.adjudication`, owner/bank sync and the `TitleCleared` transition commit in one transaction. No slice ⇒ `claims.share_register_amendment_required`; CBA/RFCTLARR Case B materialisation is refused for the same reason.
  5. **Rejection and re-file**: rejection requires a reason from `CLAIM_REJECTION_REASONS` plus remarks, is blocked once `PaymentEligible` or a payroll line exists, and sets `state = 'Rejected'` / `match_status = 'REJECTED'` while releasing the linked slice. `Rejected`, `Withdrawn` and `CANCELLED` claims are exempt from the active-claim dedupe index and may be superseded by a fresh Form-I: `supersedes_claim_id` is loaded by id and must match the same `citizen_id_hash`, the same plot, and be inactive (`claims.invalid_supersedes_claim`).
  6. **No payment without adjudication**: `ApproveClaimUseCase` / `MaterializeClaimUseCase` refuse UNVERIFIED claims (`claims.adjudication_required`), `AddPayrollLineUseCase` refuses them before its `PaymentEligible` check, and `ConvergenceService` fails Pillar 2 (`CLAIM_NOT_PAYMENT_ELIGIBLE`) for any claim whose `match_status = 'UNVERIFIED'`.
- **Verification Status**: **HOLDS** (Verified 2026-12-01)
- **Code & Catalog Evidence**:
  - `src/core/config/claims.config.ts` (`CLAIM_MATCH_STATUS`, `CLAIM_INACTIVE_STATES`, `CLAIM_UNVERIFIED_OPEN_QUOTA`, `CLAIM_REJECTION_REASONS`, `CLAIM_ADJUDICATION_AREA_TOLERANCE`)
  - `src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts` (UNVERIFIED intake, quota, supersedes-by-id)
  - `src/application/use-cases/land-acquisition/claims/AdjudicateUnverifiedClaimUseCase.ts` + `ApproveClaimUseCase.ts` (single-transaction link + title clearance)
  - `src/application/use-cases/land-acquisition/claims/RejectClaimUseCase.ts` (audited rejection + slice release)
  - `src/application/use-cases/payrolls/AddPayrollLineUseCase.ts` (`claims.adjudication_required`)
  - `src/modules/disbursement/services/ConvergenceService.ts` (Pillar 2 UNVERIFIED lockout)
  - Tests: `tests/unit/claims/adjudicate-and-reject-claim.test.ts`, `tests/unit/claims/submit-claim-statutory-gates.test.ts`
- **Enforcement Layer**: Application Use Cases + Single Transaction Boundary + Compensation Payroll Gate + 4-Way Convergence Gate
- **Last Verified**: 2026-12-01

### BR-64: Fenced Document Generation Lease Ownership
- Every worker-owned `document_instance` mutation, completion event, and lease release must be conditional on the instance ID, the current generation token, and an unexpired lease. Only an atomic claim of `QUEUED` or expired `GENERATING` work may replace that token. A stale worker must never change instance state or publish completion events.
- **Verification Status**: Enforced by `PrismaDocumentInstanceRepository` and focused document-generation lease tests; database columns await manual M106 execution.

### BR-64 Verification Update — M106 Applied
- **Supersedes** the pending-database note above; the BR-64 invariant itself is unchanged.
- M106 was manually executed and Prisma was synchronized with `db pull` and `generate` on 2026-12-01. The schema map was regenerated from the live catalog; its freshness suite passed (9 tests, 1 skipped), and `npx tsc --noEmit --pretty false` passed.

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

## BR-21 — Unverified CBA dispatch fails closed with a named blocker

**Date:** 2026-12-02 · **Status:** Active

CBA field dispatch requires all 8 active `POSSESSION_CBA_CHK_*` verification rules
(`POSSESSION_CBA_CHECKLIST_RULE_COUNT`). If fewer rules are configured, dispatch returns
`POSSESSION_CHECKLIST_NOT_CONFIGURED` — a deployment defect — and never falls through to
"no checklist required". Completed-rule shortfalls remain `CHECKLIST_STAGE_SATISFIED_REQUIRED`.

### BR-65: Acquisition Mode Is Resolved, Never Defaulted
- Statutory R&R entitlements are computed only from the proposal's `acquisition.acq_proposal.acq_mode_id`, resolved by `resolveAcqModeAlias()` (`src/lib/utils/acq-mode.ts`) which reuses the canonical LAND_SCHEDULE workflow-machine mapping (`ACQ_MODE_ID`).
- Classification-only callers (`RnrEntitlementCalculationService.isDisplaced` / `isVulnerable` / `hasCattleShedOrArtisanAsset`) take `PafFamilyInput` (no mode). Fabricating a mode for them is forbidden.
- A missing or unsupported mode fails closed (`ACQ_MODE_UNRESOLVED` / `WORKFLOW_CODE_UNRESOLVED`) instead of silently assuming CBA.
- A mode conflict is an expected outcome, not an exception: `PrismaRnrPayrollRepository.create()` returns a `Fail` result (`ACQ_MODE_CONFLICT`) and writes no row, and `CreateRnrPayrollUseCase` propagates that `Fail` unchanged. No caller reads a payroll out of a rejected `create()`.
- Existing rows are auditable without mutating them: `db/queries/rnr_payroll_proposal_mode_divergence.sql` (read-only, manual execution) lists payrolls whose `acq_mode_id` or `is_rfctlarr_mode` flag disagrees with their proposal's mode.
- Supersession (DEC style): the conflict rule now lives in exactly one predicate, `assertPayrollAcqModeConsistent()` (`src/lib/utils/acq-mode.ts`), replacing the duplicated guards in `PrismaRnrPayrollRepository.create()` and `PopulateRnrPayrollLinesUseCase`. `RnrPayrollData.proposal_acq_mode_id` is a read-only join on the payroll's own `proposal_id` (not a caller-supplied id, and not `findProposalAcqModeId`, which is removed); `PopulateRnrPayrollLinesSchema` no longer takes `proposal_id`.

---

### BR-67: Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating

- **Category**: Land Acquisition / Direct Purchase (Mode 6) / Statutory Conveyance
- **Rule Statement**:
  1. **18-State FSM Rigidity**: Direct Purchase (`LAND_SCHEDULE_DP`) flows through 18 strict statutory states (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `RATE_FINALIZED`, `DEED_EXECUTION_PENDING`, `DEED_EXECUTED`, `COMPENSATION_PENDING`, `MUTATION_PENDING`, etc.), assigned strictly to `AREA_LAND_OFFICER` and authorized approvers.
  2. **Deed Verification Gate**: Transitioning to `DEED_EXECUTED` and `FORWARD_PAYMENT` is strictly gated by database validation `deedVerified === true` and the statutory milestone `DP_DEED_EXECUTED`. Unverified deeds or missing physical signatures fail closed with HTTP 400.
  3. **Consideration & Mutation Completion**: `COMPENSATION_PENDING` requires consideration deposit proof, and `MUTATION_PENDING` requires official revenue mutation entry recorded as `DP_MUTATION_COMPLETE` before terminal proposal publication (`Published`).
- **Verification Status**: **HOLDS** (Verified via M2 walk harness & unit tests)
- **Code & Catalog Evidence**:
  - State machine seeds in `db/migrations/M117_m118_direct_purchase_hardening.sql`
  - Use cases in `src/application/use-cases/proposal/`
- **Last Verified**: 2026-12-17

---

### BR-68: M4 PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release

- **Category**: Land Acquisition / Downstream Convergence / Statutory Vesting
- **Rule Statement**:
  1. **Mode 6 `PAYMENT_READY` Convergence Equivalence**: Direct Purchase Mode 6 achieves convergence equivalence with CBA and RFCTLARR upon reaching `COMPENSATION_PENDING`, enabling M4 payroll generation and M6 census workflows without bypassing statutory milestones.
  2. **Atomic Plot/Share Release**: Statutory publication events (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, `DP_MUTATION_COMPLETE`) invoke `ReleasePlotsToM3UseCase` (or claim-first matching for DP) to atomically release net plot schedules to M3/M4, ensuring zero orphaned shares or double-allocation.
  3. **Milestone & Freeze Trigger Harmonization**: Proposal Milestone Progression service enforces canonical/legacy matching with robust `autoProgressable` rules and `chk_sf_event`-valid freeze triggers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`).
- **Verification Status**: **HOLDS** (Verified via live walk tests and `schema-memory-fresh.test.ts`)
- **Code & Catalog Evidence**:
  - `src/application/use-cases/proposal/ReleasePlotsToM3UseCase.ts`
  - `src/application/use-cases/proposal/ProposalMilestoneProgressionService.ts`
- **Last Verified**: 2026-12-17

### BR-66: Employment Pool Lifecycle Separation & Single-Writer State Authority

- **Category**: Statutory Employment / Pool Lifecycle / Single-Writer Architecture
- **Rule Statement**:
  1. **Pool Lifecycle States**: `employment.nominee_pool.status` transitions strictly: `FORMING -> THRESHOLD_MET -> APPLICATION_SUBMITTED -> CONSUMED | CANCELLED`. `APPLICATION_SUBMITTED` is preserved across `M49` trigger (`fn_update_pool_progress()`), `poolThresholdCheck.job.ts`, and `PrismaNomineePoolRepository` — never reverted to `THRESHOLD_MET` or `FORMING` once set.
  2. **APPLICATION_SUBMITTED Preservation**: Once a pool transitions to `APPLICATION_SUBMITTED` (linked to a non-`REJECTED`, non-`APPOINTED` `employment.application`), the pool status is immutable except via the Spine-driven appointment flow (`CONSUMED`) or explicit cancellation (`CANCELLED`).
  3. **Single-Writer State Authority**: `employment.application.state` is written exclusively by `WorkflowSpineEngine.route()`. No use case, API route, or stored procedure may directly write `application.state`. `M115 appoint_nominee()` writes `appointment_data` JSONB only — state transition is driven by Spine after verifying `out_success = true`.
  4. **Fail-Closed Quota Fallback**: `employmentConfig.defaultQuotaFallback` is `0`, never `50`. When `master.project.total_emp_sanctioned` is unset, the system defaults to zero quota — fail-closed, never fail-open.
  5. **BR-56 Multi-Landowner 100% Active Signed Form-A**: `formAUploaded(ctx)` and `ApplyEmploymentUseCase` require 100% of ACTIVE contributions to have signed Form-A. `REVOKED` sibling contributions do not block. `GENERATED_FORM_A_DRAFT` (unsigned blank PDF) does not satisfy `formAUploaded`.
- **Verification Status**: **HOLDS** (Verified 2026-12-10)
- **Code & Catalog Evidence**:
  - Config: `src/core/config/employment.config.ts` (`poolStatuses`, `defaultQuotaFallback: 0`, `contributionStatuses`)
  - Migration: `db/migrations/M114_employment_production_readiness_ddl.sql` (`chk_pool_status` 5 states), `M115_simplify_appoint_nominee_proc.sql` (single-writer, `appointment_data` JSONB, `RAISE EXCEPTION` fail-closed)
  - Repository: `src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts` (preserves `APPLICATION_SUBMITTED`/`CONSUMED`/`CANCELLED`)
  - Job: `src/core/jobs/handlers/poolThresholdCheck.job.ts` (excludes `CONSUMED`, `APPLICATION_SUBMITTED`, `CANCELLED` from correction)
  - Engine: `src/core/workflow/spine/engine.ts` (`WorkflowSpineEngine.route()` — single writer of `process.state`)
  - Use Case: `src/application/use-cases/employment/AppointNomineeUseCase.ts` (verifies `out_success` before state transition)
- **Last Verified**: 2026-12-10

