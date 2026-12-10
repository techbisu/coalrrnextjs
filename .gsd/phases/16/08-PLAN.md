---
phase: 16
plan: "08"
type: execute
wave: 4
depends_on:
  - "16.05"
  - "16.06"
files_modified:
  - src/core/jobs/handlers/employmentReconciliation.job.ts
  - src/core/jobs/services/JobDispatcherService.ts
  - scripts/audit/reconcile-employment-state.ts
  - tests/unit/employment/employment-production-readiness.test.ts
  - tests/unit/employment/employment-patch-gating.test.ts
  - tests/unit/employment/PublishEmploymentApplication.test.ts
  - tests/unit/employment/EmploymentWorkflowDiscrepancies.test.ts
  - tests/unit/employment/citizen-employment-apply.test.ts
  - tests/unit/memory/schema-memory-fresh.test.ts
  - docs/employment.md
  - .agent-memory/business-rules.md
  - .agent-memory/decisions.md
  - .agent-memory/schema-map.md
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "employmentReconciliation.job.ts (registered in JobDispatcherService.ts) and scripts/audit/reconcile-employment-state.ts inspect and safely reconcile pool-application status drift (THRESHOLD_MET pools with active apps -> APPLICATION_SUBMITTED), flag APPLICATION_SUBMITTED pools missing 100% active-contribution signed Form-A attachments (BR-56), verify APPOINTED pool/ledger parity, process.current_state vs application.state parity, and failed/pending employment.* public.outbox_events rows."
    - "Existing employment unit tests (employment-patch-gating.test.ts, PublishEmploymentApplication.test.ts, EmploymentWorkflowDiscrepancies.test.ts, citizen-employment-apply.test.ts) and new tests/unit/employment/employment-production-readiness.test.ts pass 100%, verifying Part B2 happy path (FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED), rejection from non-terminal states, nominee bio-data lock from UNIT_VERIFICATION onwards, SOP Step 7.F split (advisory ProposalDraftSchema without joining_date vs AppointNomineeSchema {post_title, unit_cd, joining_date} prefilled without 'UNIT-01'), multi-landowner BR-56 Form-A & GENERATED_FORM_A_DRAFT isolation, AttachSignedFormAUseCase + RevokeContributionUseCase invariants, fail-closed checks on all 9 gates, P2002 pool concurrency conflict, appoint idempotency & M115 stored-proc rollback, CheckApplicationGates vs eightGatesPass parity, and Part F static/grep compliance invariants."
    - "docs/employment.md documents the remediated 9-gate table, Part B2 8-state canonical machine (ACCEPTED, PROPOSAL_DRAFTED), M9 Multi-Landowner Signed Form-A Lifecycle & REVOKED hardening (BR-56), SOP Step 7.F advisory-vs-appointment posting field boundary, M114/M115 DB invariants, and single-writer Spine architecture."
    - ".agent-memory/business-rules.md appends Phase 16 active employment rules, .agent-memory/decisions.md records DEC-63, scripts/audit/generate-schema-memory.ts regenerates .agent-memory/schema-map.md cleanly, and tests/unit/memory/schema-memory-fresh.test.ts + npx tsc --noEmit pass with zero errors."
  artifacts:
    - "src/core/jobs/handlers/employmentReconciliation.job.ts"
    - "src/core/jobs/services/JobDispatcherService.ts"
    - "scripts/audit/reconcile-employment-state.ts"
    - "tests/unit/employment/employment-production-readiness.test.ts"
    - "tests/unit/employment/employment-patch-gating.test.ts"
    - "tests/unit/employment/PublishEmploymentApplication.test.ts"
    - "tests/unit/employment/EmploymentWorkflowDiscrepancies.test.ts"
    - "tests/unit/employment/citizen-employment-apply.test.ts"
    - "tests/unit/memory/schema-memory-fresh.test.ts"
    - "docs/employment.md"
    - ".agent-memory/business-rules.md"
    - ".agent-memory/decisions.md"
    - ".agent-memory/schema-map.md"
  key_links:
    - "employmentReconciliation.job.ts registers cleanly in JobDispatcherService.ts alongside employmentAppointed (Plan 16.06) and poolThresholdCheck (Plan 16.02)."
    - "DEC-63 in .agent-memory/decisions.md, updated invariants in .agent-memory/business-rules.md, and regenerated .agent-memory/schema-map.md satisfy the mandatory Agent Memory Protocol."
---

# Plan 16.08: State Reconciliation, Comprehensive Acceptance Suite, Docs & Agent Memory Sync

<objective>
Close Phase 16 with automated state/outbox reconciliation tooling, complete unit & Part-F regression coverage validating every fail-closed gate and single-writer guarantee, synchronized `docs/employment.md`, and mandatory `.agent-memory/` updates (`DEC-63`, `business-rules.md`, and regenerated `schema-map.md`).

Purpose: Prove empirical production readiness across every Employment M9/M10 path (`empirical-validation`) and ensure `.agent-memory/` matches live DB post-`M114`/`M115` with zero structural or compilation drift.
Output: Reconciliation job + audit script, green Employment & Memory test suites, updated `docs/employment.md`, `DEC-63`, and regenerated `schema-map.md`.
</objective>

<context>
Load these files for context:
- .gsd/phases/16/RESEARCH.md
- .agents/rules/documentation.md
- .agents/rules/background-jobs.md
- AGENTS.md (Agent Memory Protocol, Hard Rules)
- docs/employment.md
- .agent-memory/business-rules.md
- .agent-memory/decisions.md
- tests/unit/memory/schema-memory-fresh.test.ts
- tests/unit/employment/employment-patch-gating.test.ts
- tests/unit/employment/PublishEmploymentApplication.test.ts
- tests/unit/employment/EmploymentWorkflowDiscrepancies.test.ts
- tests/unit/employment/citizen-employment-apply.test.ts
- scripts/audit/generate-schema-memory.ts
</context>

<tasks>

<task type="auto">
  <name>Implement Employment state/outbox reconciliation handler & audit script</name>
  <files>
    src/core/jobs/handlers/employmentReconciliation.job.ts
    src/core/jobs/services/JobDispatcherService.ts
    scripts/audit/reconcile-employment-state.ts
  </files>
  <action>
    1. Create `src/core/jobs/handlers/employmentReconciliation.job.ts` (typed handler returning `Result<ReconciliationReport, Error>` per `background-jobs.md`):
       - Supports `{ dryRun: boolean }` mode and performs read-only diagnostics + optional safe repairs (all repairs wrapped in `ITransactionManager` with structured audit logs):
         a. Detect `employment.nominee_pool` rows still in `'THRESHOLD_MET'` while linked to an active non-`REJECTED`, non-`APPOINTED` `employment.application` -> transition pool to `'APPLICATION_SUBMITTED'` & `apply_button_unlocked = false`, and flag any `'APPLICATION_SUBMITTED'` pool violating `BR-56` 100% active-contribution signed Form-A completeness.
         b. Flag any `APPOINTED` applications whose pool is not `'CONSUMED'` or lacks matching `JOB_CONSUMED` ledger row.
         c. Flag any `workflow.process` (`entity_type = CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION`) where `process.current_state !== application.state`.
         d. Surface stuck/failed `public.outbox_events` rows (`event_type` under `employmentConfig.eventTypes`) and optionally mark retryable events cleanly.
    2. Register `'employmentReconciliation'` cleanly in `src/core/jobs/services/JobDispatcherService.ts`.
    3. Create `scripts/audit/reconcile-employment-state.ts` CLI wrapper defaulting to **read-only dry-run** (`--fix` opt-in required for mutations) so operators can audit live production state safely without ad-hoc SQL.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const r=fs.readFileSync('src/core/jobs/handlers/employmentReconciliation.job.ts','utf8'); const j=fs.readFileSync('src/core/jobs/services/JobDispatcherService.ts','utf8'); if(!r.includes('APPLICATION_SUBMITTED')||!j.includes('employmentReconciliation')){process.exit(1);} console.log('Reconciliation job & CLI verified');"` -> passes cleanly.
  </verify>
  <done>`employmentReconciliation` job handler is registered in `JobDispatcherService`, safely audits pool/application/process/outbox invariants, and includes a dry-run-default CLI under `scripts/audit/reconcile-employment-state.ts`.</done>
</task>

<task type="auto">
  <name>Sync existing employment tests & implement full Phase 16 acceptance + Part-F static regression test suite</name>
  <files>
    tests/unit/employment/employment-production-readiness.test.ts
    tests/unit/employment/employment-patch-gating.test.ts
    tests/unit/employment/PublishEmploymentApplication.test.ts
    tests/unit/employment/EmploymentWorkflowDiscrepancies.test.ts
    tests/unit/employment/citizen-employment-apply.test.ts
  </files>
  <action>
    1. Review and synchronize existing suites so they align with Phase 16 contracts without relaxing assertions:
       - `employment-patch-gating.test.ts`: assert zero BR-29 justification padding, locked nominee bio-data fields from `UNIT_VERIFICATION` onwards (editable ONLY in `FORM_V_SUBMITTED`/`ACCEPTED`), advisory `ProposalDraftSchema` persistence (no `joining_date`), and strict Spine routing for transitions.
       - `PublishEmploymentApplication.test.ts`: assert `'EMPLOYMENT_FROZEN'` freeze type (`BR-8`), atomic single-tx freeze + route + outbox, `nowEpoch()`, and canonical HQ L&RE role enforcement (zero `'Admin'`/`'HQPersonnelOfficer'`/`'HQLandOfficer'` fallback).
       - `EmploymentWorkflowDiscrepancies.test.ts`: align state chain expectations to Part B2 (`FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED`), `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` mapping, and `c.share_acres` calculation.
       - `citizen-employment-apply.test.ts`: assert strict `THRESHOLD_MET && apply_button_unlocked` check (400/409 on `FORMING` pool regardless of acreage), zero `'KOTALSHOLE'` fallback, and `Container.applyEmploymentUseCase` delegation.
    2. Create `tests/unit/employment/employment-production-readiness.test.ts` validating every Phase 16 requirement empirically:
       - **Happy path + Rejection coverage**: full Part B2 state progression `FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED`, unguarded backward `RETURN` edges, plus `REJECT` transitions across non-terminal stages to `REJECTED` (re-enabling pool application once prior active app is `REJECTED`).
       - **SOP Step 7.F & Bio-Data Lock**: verify core nominee identity edits succeed in `FORM_V_SUBMITTED`/`ACCEPTED` and fail closed from `UNIT_VERIFICATION` onwards; verify `ProposalDraftSchema` rejects `joining_date` and auto-defaults advisory unit/post from `project_mine.mine_cd` + `'General Mazdoor (Cat-I)'`; verify `AppointNomineeSchema` enforces `{ post_title, unit_cd, joining_date }` at `POST /api/employment/[id]/appoint`.
       - **Fail-closed 9-Gate matrix**: missing/zero `total_emp_sanctioned` (confirm `0` fallback, NEVER `50`), `FORMING` pool with `>= 2.0` acres (`OR` bypass closed), active `'EMPLOYMENT_FROZEN'` freeze, missing Form-A, missing `MEDICAL_FITNESS_CERTIFICATE`, missing `POLICE_VERIFICATION_CLEARANCE`, missing `SCREENING_COMMITTEE_CLEARANCE`, missing `GAZETTE_PUBLICATION`, missing offline `DIRECTOR_PERSONNEL_SANCTION`/`CMD_SANCTION`/`BOARD_RESOLUTION`, `poss_status !== 'TAKEN'` on patta share, BR-02 XOR burn conflict, duplicate `JOB_CONSUMED` PAN.
       - **Multi-Landowner Form-A (`BR-56`), Draft Exclusion & `REVOKED` Hardening**:
         - 1-of-2 `ACTIVE` contribution signed Form-A upload is **rejected** by `formAUploaded(ctx)` and `ApplyEmploymentUseCase`; 2-of-2 passes (`REVOKED` sibling contribution does not block, while 0 active contributions or `< minPoolAcreage` fails closed).
         - Generated blank Form-A PDF (`module: 'GENERATED_FORM_A_DRAFT'` from `download/route.ts:217`) does NOT satisfy `formAUploaded(ctx)`.
         - `AttachSignedFormAUseCase` rejects `REVOKED`/`CONSUMED` contributions & `CONSUMED`/`CANCELLED` pools, refuses `NOMINEE_POOL` mirroring on partial multi-owner upload (mirrors only at 100% or `activeContribs.length <= 1`), and cleanly removes/unlinks attachments on `signed_form_a_doc_id: null` / `action: 'remove'` (never writing `file_id: null`).
         - `RevokeContributionUseCase` blocks `CONSUMED` contribution/pool and `APPOINTED` / active `APPLICATION_SUBMITTED` applications, unlinks revoked `NOMINEE_POOL_CONTRIBUTION` Form-A attachment (clearing stale `NOMINEE_POOL` mirror), recalculates `pooled_acreage`, preserves `APPLICATION_SUBMITTED`, and downgrades `THRESHOLD_MET -> FORMING` below `minPoolAcreage`.
         - Route & auth tests verify `PATCH /api/claims/nomination-form-a` (`AttachSignedFormASchema` + `BR-57`) and `DELETE /api/nominee-pools/[id]/contribution` (`RevokeContributionSchema` + `pool_id` + `BR-57`/`BR-23` scope checks).
       - **Parity, Concurrency & Rollback**: `eightGatesPass` vs `CheckApplicationGatesUseCase` parity inside `ctx.tx` (defaulting Gate 3 to `'WEBSITE_PUBLICATION'`); `ApplyEmploymentUseCase` `P2002` conflict handling + valid non-`undefined` IDs in tx `EventBus.publish`; `AppointNomineeUseCase` rollback when `handleEmploymentTransition` throws on `out_success = false`, `M115` `WEBSITE_PUBLICATION` pre-state & `appointment_data` single-writer split, plus `Idempotency-Key` replay returning existing `job_serial_no`.
       - **Part F Static/Grep Compliance Invariants** (via Node fs assertions over Phase 16 source files):
         - Zero `application.update.*state` outside `WorkflowSpineEngine`.
         - Zero `db.file_attachment.` raw mutations inside `PATCH /api/claims/nomination-form-a`.
         - Zero `'POOLING'` or `'THRESHOLD_MET'` inside `employment.flow.ts`.
         - Zero `'KOTALSHOLE'`, `'UNIT-01'`, `'Admin'`, `'HQPersonnelOfficer'`, `'HQLandOfficer'` fallbacks in employment API/workflow/UI files.
         - Zero `Math.floor(Date.now()` or raw `?? 50` in employment use cases/repositories.
    3. Run the entire employment unit suite: `npx vitest run tests/unit/employment/`.
  </action>
  <verify>
    `npx vitest run tests/unit/employment/` -> all employment unit tests pass cleanly with 0 failures and 0 skipped Phase 16 assertions.
  </verify>
  <done>All 24+ unit test files under `tests/unit/employment/` pass cleanly, proving end-to-end 8-state transitions, fail-closed 9-gate parity, concurrency/idempotency/rollback behavior, and Part-F static invariants.</done>
</task>

<task type="auto">
  <name>Update docs/employment.md, record DEC-63 + rules & regenerate .agent-memory/ schema-map</name>
  <files>
    docs/employment.md
    .agent-memory/business-rules.md
    .agent-memory/decisions.md
    .agent-memory/schema-map.md
    tests/unit/memory/schema-memory-fresh.test.ts
  </files>
  <action>
    1. Update `docs/employment.md`:
       - Replace "8 Fail-Closed Statutory Gates" with the reconciled **9 Fail-Closed Statutory Gates** (explicitly detailing Gate 9 offline milestones `MEDICAL_FITNESS_CERTIFICATE`, `POLICE_VERIFICATION_CLEARANCE`, `SCREENING_COMMITTEE_CLEARANCE`, `GAZETTE_PUBLICATION`, `DIRECTOR_PERSONNEL_SANCTION`, `CMD_SANCTION`, `BOARD_RESOLUTION`), document the canonical Part B2 8-state workflow diagram (`FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED` + `REJECTED`), document the **M9 Multi-Landowner Signed Form-A Lifecycle & `REVOKED` Hardening** (`BR-56` 100% active-owner rule, `GENERATED_FORM_A_DRAFT` isolation, `AttachSignedFormAUseCase` remove/mirror invariants, `RevokeContributionUseCase` attachment unlink & threshold downgrade), document SOP Step 7.F advisory Unit `proposal_details` vs HQ `GM_LRE` final `appointment_data` (`post_title`, `unit_cd`, `joining_date`), document `M114` (`APPLICATION_SUBMITTED`, `uq_emp_app_pool_active`, `uq_entitlement_ledger_job_consumed_pan`, `proposal_details`, `appointment_data`) & `M115` (`appoint_nominee` asserting `WEBSITE_PUBLICATION` + single-writer Spine architecture), and cite `tests/unit/employment/employment-production-readiness.test.ts`.
    2. Append (append-only protocol!) new active business invariants to `.agent-memory/business-rules.md` (`BR-66` onward — read tail of file first to use exact next `BR-*` numbers cleanly):
       - Pool lifecycle separation (`APPLICATION_SUBMITTED` preservation across `M49` trigger, `poolThresholdCheck.job.ts`, and `PrismaNomineePoolRepository`) and `BR-56` multi-landowner 100% active signed Form-A completeness (excluding `GENERATED_FORM_A_DRAFT` & `REVOKED`).
       - Strict single-writer ownership of `employment.application.state` via `WorkflowSpineEngine`, atomic `M115 appoint_nominee()` invocation, and fail-closed `0` quota fallback.
    3. Append `DEC-63` (read tail of `.agent-memory/decisions.md` first to confirm next number `DEC-63`) ratifying Phase 16 architecture: Employment Single-Writer Spine, Atomic Proc Delegation (`M115`), Dual Partial Unique Indexes (`M114`), Canonical 8-State + 9-Gate Parity, and Strict Operational Scope Boundaries (`UNIT`/`AREA`/`HQ L&RE` + offline milestones).
    4. Execute `npx tsx scripts/audit/generate-schema-memory.ts` to regenerate `.agent-memory/schema-map.md` post-`M114`/`M115` (if migration counts in `tests/unit/memory/schema-memory-fresh.test.ts` lines 70-74 need updating for `M114`/`M115`, inspect the exact counts produced by `generate-schema-memory.ts` and update `schema-memory-fresh.test.ts` accurately!).
    5. Run final verification gates:
       - `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`
       - `npx vitest run tests/unit/employment/`
       - `npx tsc --noEmit`
  </action>
  <verify>
    `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts && npx vitest run tests/unit/employment/ && npx tsc --noEmit` -> all pass cleanly with exit code 0.
  </verify>
  <done>`docs/employment.md` reflects canonical 9-gate/8-state architecture, `.agent-memory/business-rules.md` and `decisions.md` (`DEC-63`) are updated, `.agent-memory/schema-map.md` is freshly regenerated, and memory/employment/TypeScript checks pass 100%.</done>
</task>

</tasks>

<verification>
1. `npx vitest run tests/unit/employment/` passes cleanly across all employment unit suites.
2. `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` passes cleanly against regenerated `.agent-memory/schema-map.md`.
3. `npx tsc --noEmit` reports zero TypeScript compilation errors workspace-wide.
</verification>

<success_criteria>
Phase 16 delivers an empirically verified, fail-closed, single-writer Employment M9/M10 pipeline backed by reconciliation tooling, complete acceptance + static regression tests, accurate documentation, and synchronized `.agent-memory/` (`DEC-63`).
</success_criteria>

<output>
After completion, create `.gsd/phases/16/16-08-SUMMARY.md`
</output>
