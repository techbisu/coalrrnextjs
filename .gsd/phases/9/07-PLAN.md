---
phase: 9
plan: "07"
wave: 4
depends_on: ["06"]
files_modified:
  - src/core/jobs/handlers/form3WindowExpirySweep.job.ts
  - src/core/jobs/services/JobDispatcherService.ts
  - src/core/jobs/JobQueue.ts
  - tests/unit/jobs/form3WindowExpirySweep.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Nightly Form-III window expiry sweep identifies expired 21-day publication notices."
    - "Active grievances in claims.grievance strictly block window clearance and keep dual workflow freezes active."
    - "Clean claims with zero open objections transition to PaymentEligible, deactivate freezes, and execute automatic PAF census promotion."
  artifacts:
    - "src/core/jobs/handlers/form3WindowExpirySweep.job.ts implements grievance checking, freeze release, and state transition."
    - "src/core/jobs/services/JobDispatcherService.ts registers form3WindowExpirySweep in the typed job registry."
    - "tests/unit/jobs/form3WindowExpirySweep.test.ts verifies grievance blocking and unencumbered clearance lifecycles."
---

# Plan 9.07: Form-III Window Expiry Nightly Sweep Job & Grievance Clear

<objective>
Implement the scheduled background job `form3WindowExpirySweep.job.ts` to manage the lifecycle of expired 21-day Form-III statutory notice windows. The job sweeps all published Form-III notices past their expiration date (`expires_at <= NOW()`), queries `claims.grievance` for active objections, and enforces fail-closed grievance blocking. If unresolved objections exist, freezes remain active and the claim remains locked. If zero open objections exist, the job atomically sets `is_window_clear = true`, deactivates the `PAYOUT_FROZEN` and `POSSESSION_FROZEN` workflow freezes, transitions the claim to `PaymentEligible` (Contract C6), and promotes the verified claimant into the PAF Census track via `onClaimPaymentEligibleReaction`.

Purpose: Automate the statutory clearing of unencumbered claims while upholding legal due process when public objections are lodged, maintaining an unbroken bridge to compensation payroll and R&R rehabilitation.
Output: Background job handler `form3WindowExpirySweep.job.ts`, updated dispatcher `JobDispatcherService.ts` and `JobQueue.ts`, and unit test suite `tests/unit/jobs/form3WindowExpirySweep.test.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 9 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-5, DEC-6)
- .agent-memory/business-rules.md (BR-8, BR-34)
- docs/module-data-contracts.md (Contract C6, C8, C15)
- .agents/rules/background-jobs.md
- src/core/jobs/handlers/compensationWindowSweep.job.ts
- src/core/jobs/handlers/onClaimPaymentEligible.reaction.ts
- src/core/jobs/services/JobDispatcherService.ts
</context>

<tasks>

<task type="auto">
  <name>Author form3WindowExpirySweep Background Job Handler</name>
  <files>
    src/core/jobs/handlers/form3WindowExpirySweep.job.ts
    src/core/jobs/services/JobDispatcherService.ts
    src/core/jobs/JobQueue.ts
  </files>
  <action>
    1. Create `src/core/jobs/handlers/form3WindowExpirySweep.job.ts`:
       - Query active publication records in `claims.notification_publication` where `notice_type = 'FORM_III_PUBLIC_NOTICE'`, `expires_at <= NOW()`, and `is_window_clear = false`.
       - For each expired notice:
         - Check active objections in `claims.grievance`:
           Query `where: { claim_id: notice.claim_id, status: { in: ['OPEN', 'UNDER_INVESTIGATION', 'SUBMITTED'] } }`.
         - If count > 0:
           - Log audit entry: `Form-III window expired for claim ${notice.claim_id} but ${count} active grievance(s) exist. Clearance BLOCKED.`
           - Continue to next notice without releasing freezes.
         - If count === 0:
           - Execute atomic update in database transaction:
             a. Set `is_window_clear = true`, `cleared_at = NOW()`, `updt_by = 'SYSTEM:form3WindowExpirySweep'`.
             b. Deactivate workflow freezes on `disbursement.workflow_freeze`:
                `UPDATE disbursement.workflow_freeze SET is_active = false, unfrozen_at = NOW(), unfrozen_by = 'SYSTEM:form3WindowExpirySweep' WHERE entity_id = :claim_id AND freeze_type IN ('PAYOUT_FROZEN', 'POSSESSION_FROZEN') AND is_active = true`.
             c. Transition `claims.form_i_claim` state to `'PaymentEligible'`.
             d. Update associated `claims.share_register` slices to `share_status = 'CONFIRMED'`.
             e. Emit `CLAIM_PAYMENT_ELIGIBLE` event to EventBus outbox.
             f. Invoke `onClaimPaymentEligibleReaction` with claim and proposal details to promote claimant into `paf.paf_family` (Contract C15).
       - Return summary: `{ swept_count, cleared_count, blocked_by_grievance_count }`.
    2. Register job in `src/core/jobs/services/JobDispatcherService.ts` and `src/core/jobs/JobQueue.ts`:
       - Add `'form3WindowExpirySweep'` to typed job map.
       - Enforce dev=immediate, prod=BullMQ pattern per `background-jobs.md`.

    AVOID: Unfreezing claims with open grievances.
    USE: Fail-closed transaction boundary and canonical EventBus event emission.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `form3WindowExpirySweep.job.ts` is implemented and registered in `JobDispatcherService` with zero TypeScript compilation errors.
  </done>
</task>

<task type="auto">
  <name>Author Unit Test Suite for Form-III Window Expiry Sweep</name>
  <files>
    tests/unit/jobs/form3WindowExpirySweep.test.ts
  </files>
  <action>
    Author unit tests in `tests/unit/jobs/form3WindowExpirySweep.test.ts`:
    1. Test Unexpired Window: Notice with `expires_at > NOW()` is skipped.
    2. Test Grievance Block: Notice with `expires_at <= NOW()` but 1 active grievance in `claims.grievance`:
       - Asserts `is_window_clear` remains `false`.
       - Asserts `disbursement.workflow_freeze` remains `is_active = true`.
       - Asserts claim state remains `Published`.
    3. Test Unencumbered Clearance: Notice with `expires_at <= NOW()` and 0 open grievances:
       - Asserts `is_window_clear` set to `true`.
       - Asserts freezes deactivated (`is_active = false`).
       - Asserts claim state transitions to `PaymentEligible`.
       - Asserts `onClaimPaymentEligibleReaction` is called to spawn PAF census family.

    AVOID: Flaky timers; mock Date.now / CURRENT_TIMESTAMP.
    USE: Vitest vi.setSystemTime or isolated mock database clients.
  </action>
  <verify>
    npx vitest run tests/unit/jobs/form3WindowExpirySweep.test.ts
  </verify>
  <done>
    `tests/unit/jobs/form3WindowExpirySweep.test.ts` passes 100% of test assertions.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] Active grievances prevent Form-III window clearance.
- [ ] Unencumbered expired notices transition claims to `PaymentEligible`.
- [ ] Workflow freezes (`PAYOUT_FROZEN`, `POSSESSION_FROZEN`) are released on clearance.
- [ ] Claimant is auto-promoted into PAF family census.
- [ ] `npx vitest run tests/unit/jobs/form3WindowExpirySweep.test.ts` passes.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Form-III window expiry sweep job operational with grievance safety gates.
</success_criteria>
