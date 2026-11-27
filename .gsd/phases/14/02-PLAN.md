---
phase: 14
plan: "02"
type: execute
wave: 2
depends_on:
  - "14.01"
files_modified:
  - src/modules/possession/interfaces/IPossessionRepository.ts
  - src/infrastructure/persistence/repositories/PrismaPossessionRepository.ts
  - src/infrastructure/persistence/repositories/PrismaEncroachmentRepository.ts
  - src/application/use-cases/possession/CheckUnlockGateUseCase.ts
  - src/modules/disbursement/services/ConvergenceService.ts
  - src/infrastructure/persistence/repositories/PrismaConvergenceRepository.ts
  - tests/unit/possession/unlock-gate-and-convergence.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "IPossessionRepository and PrismaPossessionRepository surface all 7 CBA unlock gate signals (award_published, window_cleared, active_grievance_count, s11_notified, form_ii_verified, active_encroachment_count, freeze_baseline_captured) plus rr_payment_cleared, pushing S11_GAZETTE_NOT_PUBLISHED, ACTIVE_ENCROACHMENT_PRESENT, FREEZE_BASELINE_MISSING for Mode 1 and SECTION_38_DEPOSIT_PENDING for Mode 2 (checking EXECUTED, RECONCILED, PAID, SETTLED)."
    - "PrismaPossessionRepository NEVER writes acquisition.plot_schedule.poss_status = 'TAKEN' directly (enforcing BR-33 sole-writer DB trigger possession.on_possession_locked), NEVER hardcodes geofence_valid: true, NEVER generates DOC-FORM-IV-{ts} stubs, and writes CBA possession proposals exclusively to possession.possession_proposal (PP/<projCd>/<seq>)."
    - "ConvergenceService.evaluateCandidate and PrismaConvergenceRepository invert RFCTLARR §38 across ALL Mode 2 (acq_mode_id = 2) compensation and R&R disbursements so payments execute prior to SIGNED_LOCKED without circular deadlock."
    - "CheckUnlockGateUseCase supports fail-closed ERR_RFCTLARR_PAYMENT_PREREQUISITE diagnostics when Mode 2 compensation or R&R settlement is incomplete."
  artifacts:
    - "src/modules/possession/interfaces/IPossessionRepository.ts"
    - "src/infrastructure/persistence/repositories/PrismaPossessionRepository.ts"
    - "src/application/use-cases/possession/CheckUnlockGateUseCase.ts"
    - "src/modules/disbursement/services/ConvergenceService.ts"
    - "src/infrastructure/persistence/repositories/PrismaConvergenceRepository.ts"
    - "tests/unit/possession/unlock-gate-and-convergence.test.ts"
---

# Plan 14.02: M5 Repository Gate/BR-33 Remediation & M8 RFCTLARR §38 Convergence Inversion

<objective>
Eliminate all SQL/TypeScript gate divergences (`F1`, `F3`), `BR-33` direct `plot_schedule.poss_status` mutations (`F2`), stub Form-IV creation inside `PrismaPossessionRepository`, duplicate `acq_proposal` writes (`F7`), and circular M8 RFCTLARR §38 blocking in `ConvergenceService` / `PrismaConvergenceRepository`.
</objective>

<context>
Load these files for context:
- .agent-memory/schema-map.md (possession, acquisition, disbursement, rnr tables)
- .agent-memory/business-rules.md (BR-4, BR-33, BR-43, BR-45, BR-47)
- src/core/config/module-codes.config.ts (ACQ_MODE_ID, MODULE_CODES)
- src/modules/possession/interfaces/IPossessionRepository.ts
- src/infrastructure/persistence/repositories/PrismaPossessionRepository.ts
- src/application/use-cases/possession/CheckUnlockGateUseCase.ts
- src/modules/disbursement/services/ConvergenceService.ts
- src/infrastructure/persistence/repositories/PrismaConvergenceRepository.ts
</context>

<tasks>

<task type="auto">
  <name>Harden IPossessionRepository & PrismaPossessionRepository unlock gate (7-point CBA & §38 Mode 2)</name>
  <files>
    src/modules/possession/interfaces/IPossessionRepository.ts
    src/infrastructure/persistence/repositories/PrismaPossessionRepository.ts
    src/infrastructure/persistence/repositories/PrismaEncroachmentRepository.ts
    src/application/use-cases/possession/CheckUnlockGateUseCase.ts
  </files>
  <action>
    1. Extend `UnlockGateStatus` and `PossessionRecordEntity` / create/update DTOs in `src/modules/possession/interfaces/IPossessionRepository.ts`:
       - Add to `UnlockGateStatus`: `active_encroachment_count: number`, `freeze_baseline_captured: boolean`, `form_ii_verified: boolean`, `rr_payment_cleared: boolean`.
       - Add to `PossessionRecordEntity` & DTOs: `poss_proposal_id?: string | null`, `handover_type: 'PHYSICAL' | 'SYMBOLIC'`, `pillars?: any[]`, `closure_error_meters?: number | null`, `deed_reference?: string | null`, `collector_memo_no?: string | null`, `seller_acknowledged?: boolean`, `seller_signed_name?: string | null`, `seller_signed_date?: string | null`, `seller_proof_file_id?: string | null`.
       - Add method signatures: `findRegisteredMobileDevices(): Promise<any[]>`, `createCbaPossessionProposal(input: ...): Promise<{ poss_proposal_id: string; poss_proposal_ref: string; record: PossessionRecordEntity }>` (or aligned entity return).
    2. Persist `PrismaEncroachmentRepository` to `possession.encroachment` (`db.encroachment`) added in `M101` when constructed without `customStore` (preserving `customStore` Map mode strictly for unit tests so existing test harnesses keep passing!), eliminating ephemeral in-memory data loss and replacing `BigInt(Date.now())` with `nowEpoch()`; filter active encroachments excluding `RESOLVED_EVICTION_STATUSES` (`'DEMOLISHED_VACATED'`, `'CLOSED'`).
    3. Update `PrismaPossessionRepository.checkUnlockGate` & `evaluateUnlockGateFallback`:
       - Fix SQL mapper to extract `active_encroachment_count`, `freeze_baseline_captured`, `form_ii_verified`, `rr_payment_cleared`.
       - In `evaluateUnlockGateFallback`: map `acq_mode_id` explicitly (fail closed if missing, never silent default to CBA/DP); compute `s11Notified`, `activeEncroachmentCount` (from `db.encroachment.count` where `eviction_status: { notIn: RESOLVED_EVICTION_STATUSES }`), `freezeBaselineCaptured` (from `db.satellite_freeze.count`), `formIiVerified` (`db.document_instance.findFirst` by `application_id` & `template_code: 'FORM_II'`), and `rrPaymentCleared` (`rnr.payroll`).
       - For Mode 1 (`ACQ_MODE_ID.CBA`): push `'AWARD_NOT_PUBLISHED'`, `'GRIEVANCE_WINDOW_ACTIVE'`, `'UNRESOLVED_GRIEVANCES_PRESENT'`, `'S11_GAZETTE_NOT_PUBLISHED'`, `'ACTIVE_ENCROACHMENT_PRESENT'`, `'FREEZE_BASELINE_MISSING'`.
       - For Mode 2 (`ACQ_MODE_ID.RFCTLARR`): check `paymentRecorded` against `disbursement.order` (`db.order`) statuses `['EXECUTED', 'RECONCILED', 'PAID', 'SETTLED']` AND `disbursement.form_d_ledger` entries AND `rrPaymentCleared`; push `'SECTION_38_DEPOSIT_PENDING'` if unpaid, plus award/window/grievance/encroachment checks.
       - Never treat `modeId === 1` and `modeId === 2` via identical `if (modeId === 1 || modeId === 2)` branch.
    4. Update `CheckUnlockGateUseCase.ts` so callers can pass `{ proposalId, enforceRfctlarrPayment?: boolean }` or invoke helper error code `'ERR_RFCTLARR_PAYMENT_PREREQUISITE'` when `acq_mode_id === ACQ_MODE_ID.RFCTLARR` and `blockers.includes('SECTION_38_DEPOSIT_PENDING')`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `PrismaPossessionRepository` SQL + TypeScript fallback gates match identically for CBA (7-point + S11), RFCTLARR (§38 + SETTLED + R&R + ERR_RFCTLARR_PAYMENT_PREREQUISITE), and DP, with zero silent mode defaults.
  </done>
</task>

<task type="auto">
  <name>Eliminate BR-33 plot_schedule overwrite, Form-IV stubs, geofence bypass & duplicate acq_proposal inserts</name>
  <files>
    src/infrastructure/persistence/repositories/PrismaPossessionRepository.ts
  </files>
  <action>
    Clean up all unsafe persistence patterns inside `PrismaPossessionRepository.ts`:
    1. **BR-33 Sole-Writer Compliance**: Search the entire file for `poss_status` writes (`'TAKEN'`). Remove `tx.plot_schedule.updateMany({ data: { poss_status: 'TAKEN', ... } })` from `lockRecord`, `executeDirectPossession`, or any other TypeScript method. Let `possession.on_possession_locked()` DB trigger perform the sole atomic update when `possession.record.status` becomes `'SIGNED_LOCKED'` inside `db.$transaction` — then re-fetch affected `plot_schedule` / `possession.record` rows after the update.
    2. **Remove Fake Form-IV & Hardcoded Geofence**:
       - Delete `createFormIvDocumentInstance` (`DOC-FORM-IV-${ts}`) helper and stop minting stub strings in `lockRecord` and `executeDirectPossession`. `form_iv_instance_id` must only store an authentic UUID/ID produced by `GenerateFormIvCertificateUseCase` (or `null` for DP Mode 6 `SYMBOLIC` handover).
       - Remove hardcoded `geofence_valid: true` in `executeDirectPossession`; persist the actual evaluated `geofence_valid`, `pillars`, `closure_error_meters`, `handover_type`, `deed_reference`, `collector_memo_no`, and seller acknowledgment fields via Prisma columns added in `M101` (removing unsafe `as any` casts masking missing columns).
    3. **Canonical `possession.possession_proposal` (`PP/<projCd>/<seq>`)**:
       - Refactor `createCbaPossessionProposal` so it does NOT call `db.acq_proposal.create` with duplicate `tot_acq_area`. Instead generate `PP/<projCd>/<seq>` atomically (checking existing sequence on `possession.possession_proposal`), insert into `db.possession_proposal`, AND create the initial linked `possession.record` (`status: 'AWAITING_DISPATCH'`, `poss_proposal_id`) inside one Prisma `$transaction`.
       - Implement `findRegisteredMobileDevices()` reading real active rows from `possession.mobile_device`.
    4. Use `nowEpoch()` (`src/shared/utils/epoch.ts` per DEC-7) instead of `BigInt(Date.now())`.

    AVOID: Leaving any `poss_status: 'TAKEN'` write in TypeScript or `DOC-FORM-IV-` template stub generation.
    USE: Prisma `$transaction` and `nowEpoch()`.
  </action>
  <verify>
    Verify zero occurrences of `poss_status: 'TAKEN'` or `DOC-FORM-IV-` in `PrismaPossessionRepository.ts`, and run `npx tsc --noEmit`.
  </verify>
  <done>
    `PrismaPossessionRepository.ts` contains zero BR-33 violations, zero stub Form-IV IDs, zero duplicate `acq_proposal` inserts, zero hardcoded `geofence_valid: true`, and zero `BigInt(Date.now())`.
  </done>
</task>

<task type="auto">
  <name>Invert M8 ConvergenceService & PrismaConvergenceRepository for Mode 2 RFCTLARR §38 + add tests</name>
  <files>
    src/modules/disbursement/services/ConvergenceService.ts
    src/infrastructure/persistence/repositories/PrismaConvergenceRepository.ts
    tests/unit/possession/unlock-gate-and-convergence.test.ts
  </files>
  <action>
    1. In `src/modules/disbursement/services/ConvergenceService.ts`:
       - Update `evaluateCandidate` lines 100-107 so ANY RFCTLARR Mode 2 disbursement (`isRfctlarr`) skips Pillar 3 (`skipPillar3 = true`, `isSection38DepositBypass = true`, `pillar_3_possession_locked` marked satisfied with statutory reason `'RFCTLARR 2013 §38: compensation/R&R disbursement precedes physical possession'`), rather than restricting exemption strictly to `order_type === 'COLLECTOR_DEPOSIT' | 'TREASURY_ESCROW'`. Keep Pillar 1 (`award_published`), Pillar 2 (`claim payment_eligible`), and zero active encroachments enforced for Mode 2.
    2. In `src/infrastructure/persistence/repositories/PrismaConvergenceRepository.ts`:
       - Ensure `getClaimConvergenceData` and `getLineConvergenceData` hydrate `acq_mode_id`, `deed_reg_no`, `order_type`, and `is_section_38_deposit` cleanly for `ConvergenceService.evaluateCandidate`.
    3. Create `tests/unit/possession/unlock-gate-and-convergence.test.ts`:
       - Test CBA Mode 1 `evaluateUnlockGateFallback` fails with `S11_GAZETTE_NOT_PUBLISHED` when `gazette_s11_dt` is null, fails with `ACTIVE_ENCROACHMENT_PRESENT` when open encroachment exists, fails with `FREEZE_BASELINE_MISSING` without freeze baseline, and passes when all 6 pre-dispatch checks pass.
       - Test RFCTLARR Mode 2 `evaluateUnlockGateFallback` + `CheckUnlockGateUseCase` fails with `SECTION_38_DEPOSIT_PENDING` / `ERR_RFCTLARR_PAYMENT_PREREQUISITE` when payment or R&R is unsettled, and passes when disbursement order status is `'SETTLED'`/`'EXECUTED'` and R&R is cleared.
       - Test Mode 2 `ConvergenceService.evaluateCandidate` returns `is_converged: true` BEFORE `possession.record` is `SIGNED_LOCKED` (with Award + Claim + zero encroachments satisfied), while Mode 1 CBA still requires `possession_locked = true`.
       - Test Direct Purchase Mode 6 requires `deed_reg_no` and does not require CBA award or S11.
  </action>
  <verify>
    npx vitest run tests/unit/possession/unlock-gate-and-convergence.test.ts && npx vitest run tests/unit/disbursement
  </verify>
  <done>
    All tests in `unlock-gate-and-convergence.test.ts` and existing disbursement convergence unit tests pass with 0 failures.
  </done>
</task>

</tasks>

<verification>
- `npx tsc --noEmit` exits 0.
- `npx vitest run tests/unit/possession/unlock-gate-and-convergence.test.ts` passes all Mode 1/2/6 gate & §38 convergence inversion cases.
</verification>

<success_criteria>
- CBA Mode 1 unlock gate enforces Section 11 Gazette, zero active encroachments, freeze baseline, award, and 21-day window in SQL + TS.
- RFCTLARR §38 dependency is inverted symmetrically across M5 unlock gate (`ERR_RFCTLARR_PAYMENT_PREREQUISITE`) and M8 `ConvergenceService` (Mode 2 pays pre-possession without circular lock).
- Zero BR-33 `poss_status = 'TAKEN'` direct writes exist in `PrismaPossessionRepository`.
</success_criteria>

<output>
After completion, create `.gsd/phases/14/02-SUMMARY.md`.
</output>
