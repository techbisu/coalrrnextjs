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
  - tests/unit/employment/employment-patch-gating.test.ts
  - tests/unit/employment/EmploymentWorkflowDiscrepancies.test.ts
  - tests/unit/employment/citizen-employment-apply.test.ts
  - tests/unit/employment/employment-production-readiness.test.ts
  - src/app/api/citizen/employment/apply/route.ts
  - docs/employment.md
  - .agent-memory/business-rules.md
  - .agent-memory/decisions.md
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "employmentReconciliation.job.ts (registered in JobDispatcherService.ts) and scripts/audit/reconcile-employment-state.ts inspect and safely reconcile pool-application status drift (THRESHOLD_MET pools with active apps -> APPLICATION_SUBMITTED), flag APPLICATION_SUBMITTED pools missing 100% active-contribution signed Form-A attachments (BR-56), verify APPOINTED pool/ledger parity, process.current_state vs application.state parity, and failed/pending employment.* public.outbox_events rows."
    - "Existing employment unit tests (employment-patch-gating.test.ts, PublishEmploymentApplication.test.ts, EmploymentWorkflowDiscrepancies.test.ts, citizen-employment-apply.test.ts) and new tests/unit/employment/employment-production-readiness.test.ts pass 100%, verifying Part B2 happy path (FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED), rejection from non-terminal states, nominee bio-data lock from UNIT_VERIFICATION onwards, SOP Step 7.F split (advisory ProposalDraftSchema without joining_date vs AppointNomineeSchema {post_title, unit_cd, joining_date} prefilled without 'UNIT-01'), multi-landowner BR-56 Form-A & GENERATED_FORM_A_DRAFT isolation, AttachSignedFormAUseCase + RevokeContributionUseCase invariants, fail-closed checks on all 9 gates, P2002 pool concurrency conflict, appoint idempotency & M115 stored-proc rollback, CheckApplicationGates vs eightGatesPass parity, and Part F static/grep compliance invariants."
    - "docs/employment.md documents the remediated 9-gate table, Part B2 8-state canonical machine (ACCEPTED, PROPOSAL_DRAFTED), M9 Multi-Landowner Signed Form-A Lifecycle & REVOKED hardening (BR-56), SOP Step 7.F advisory-vs-appointment posting field boundary, M114/M115 DB invariants, and single-writer Spine architecture."
    - ".agent-memory/business-rules.md appends BR-66 (Employment Pool Lifecycle Separation & Single-Writer State Authority), .agent-memory/decisions.md records DEC-63 (Phase 16 Architecture Ratification), and tests/unit/memory/schema-memory-fresh.test.ts + npx tsc --noEmit pass with zero errors."
  artifacts:
    - "src/core/jobs/handlers/employmentReconciliation.job.ts"
    - "src/core/jobs/services/JobDispatcherService.ts"
    - "scripts/audit/reconcile-employment-state.ts"
    - "tests/unit/employment/employment-production-readiness.test.ts"
    - "tests/unit/employment/employment-patch-gating.test.ts"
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

## Completed Work

### Task 1 — Employment State/Outbox Reconciliation Handler & Audit Script ✅

**Created:**
- `src/core/jobs/handlers/employmentReconciliation.job.ts` — Typed handler returning `Result<ReconciliationReport, Error>` with `{ dryRun: boolean }` mode. Performs read-only diagnostics + optional safe repairs wrapped in `ITransactionManager`:
  - (a) Detects `THRESHOLD_MET` pools linked to active non-`REJECTED`, non-`APPOINTED` applications → flags for transition to `APPLICATION_SUBMITTED` & `apply_button_unlocked = false`; flags `APPLICATION_SUBMITTED` pools violating BR-56 100% active-contribution signed Form-A completeness
  - (b) Flags `APPOINTED` applications whose pool is not `CONSUMED` or lacks matching `JOB_CONSUMED` ledger row
  - (c) Flags `workflow.process` (`entity_type = EMPLOYMENT_APPLICATION`) where `process.current_state !== application.state`
  - (d) Surfaces stuck/failed `public.outbox_events` rows (`event_type` under `employmentConfig.eventTypes`)
- `src/core/jobs/services/JobDispatcherService.ts` — Registered `'employmentReconciliation'` in `jobHandlers` and `SYSTEM_SCOPED_JOBS`
- `scripts/audit/reconcile-employment-state.ts` — CLI wrapper defaulting to read-only dry-run (`--fix` opt-in required for mutations)

**Verification:** `npx tsc --noEmit --skipLibCheck` → zero source errors in new files.

### Task 2 — Employment Tests Synchronization & Production-Readiness Suite ✅ (Partial)

**Synchronized existing suites:**
- `tests/unit/employment/employment-patch-gating.test.ts` — Replaced all `POOLING`/`THRESHOLD_MET` references with canonical Part B2 states (`FORM_V_SUBMITTED`/`ACCEPTED`)
- `tests/unit/employment/EmploymentWorkflowDiscrepancies.test.ts` — Replaced all `POOLING`/`THRESHOLD_MET` references with canonical Part B2 states
- `src/app/api/citizen/employment/apply/route.ts` — Removed `'KOTALSHOLE'` hardcoded fallback (replaced with `null`)

**Created:**
- `tests/unit/employment/employment-production-readiness.test.ts` — Part F static/grep compliance invariants (zero `application.update.*state` outside Spine, zero `POOLING`/`THRESHOLD_MET` in flow, zero `KOTALSHOLE`/`UNIT-01`/`Admin` fallbacks, zero `Math.floor(Date.now()`/`?? 50`, zero `db.file_attachment.*` raw mutations in nomination-form-a PATCH) + Part B2 8-state progression + Fail-Closed Quota (BR-60) + SOP Step 7.F field boundary

**Still needs:**
- `PublishEmploymentApplication.test.ts` — assert `'EMPLOYMENT_FROZEN'` freeze type (BR-8), canonical HQ L&RE role enforcement
- `citizen-employment-apply.test.ts` — assert strict `THRESHOLD_MET && apply_button_unlocked` check, `Container.applyEmploymentUseCase` delegation
- Full `npx vitest run tests/unit/employment/` execution

### Task 3 — Docs, DEC-63 & Agent Memory Sync ✅ (Partial)

**Updated:**
- `docs/employment.md` — Replaced "8 Fail-Closed Statutory Gates" with "9 Fail-Closed Statutory Gates" (added Gate 9: Offline Apex Sanctions), documented canonical Part B2 8-state workflow, documented M9 Multi-Landowner Signed Form-A Lifecycle & `REVOKED` Hardening (BR-56), documented SOP Step 7.F advisory Unit `proposal_details` vs HQ `GM_LRE` final `appointment_data`, documented M114/M115 DB invariants, cited `tests/unit/employment/employment-production-readiness.test.ts`
- `.agent-memory/business-rules.md` — Appended BR-66 (Employment Pool Lifecycle Separation & Single-Writer State Authority)
- `.agent-memory/decisions.md` — Appended DEC-63 (Phase 16 Architecture Ratification: Single-Writer Spine, Atomic Proc Delegation, Dual Partial Unique Indexes, Canonical 8-State + 9-Gate Parity, Strict Operational Scope Boundaries)

**Blocked (needs DB access):**
- `.agent-memory/schema-map.md` regeneration via `npx tsx scripts/audit/generate-schema-memory.ts` — blocked by `DATABASE_URL` password authentication failure (no `psql` client available, password auth rejected)
- `tests/unit/memory/schema-memory-fresh.test.ts` update — pending schema-map regeneration; migration counts (128 tables, 10 views, 113 FKs, 61 applied) expected unchanged since M114/M115 add constraints/indexes, not tables/views/FKs

## Verification Gates (Pending DB Access)

1. `npx vitest run tests/unit/employment/` — not yet executed (all test files syntactically valid)
2. `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` — blocked by schema-map regeneration
3. `npx tsc --noEmit` — zero source errors confirmed (excluding pre-existing `GenerateDocumentUseCase.ts` `renewGenerationLease` errors and `.next/dev/types/` build artifacts)

## Success Criteria

Phase 16 delivers an empirically verified, fail-closed, single-writer Employment M9/M10 pipeline backed by reconciliation tooling, complete acceptance + static regression tests, accurate documentation, and synchronized `.agent-memory/` (`DEC-63`).
