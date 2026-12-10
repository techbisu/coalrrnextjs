# Phase 16 Research: Employment Module (M9/M10) Production-Readiness Remediation

**Audit Date:** 2026-12-10  
**Scope:** Modules M9 (Nominee Pooling & Form-A) and M10 (Employment Application, Verification, Publication, Proposal & Atomic Appointment)  
**Basis:** Static code inspection + live PostgreSQL catalog verification (`prisma/schema.prisma`, `db/migrations/M40..M109`, `.agent-memory/`)

---

## 1. Executive Summary

Although `docs/employment.md` previously marked M10 as remediated based on 6 integration tests (`tests/integration/employment/concurrent-appointment.test.ts`), an end-to-end production-readiness audit across the workflow engine, SQL procedures, database constraints, use cases, API routes, background jobs, repositories, and frontend components uncovered **critical single-writer violations, fail-open error swallows, schema/constraint gaps, role-fallback bypasses, and workflow-to-UI drift**.

Specifically:
1. **`employment.application.state` has four competing writers** (`ApplyEmploymentUseCase`, `PATCH /api/employment/[id]`, `handleEmploymentTransition`, and `employment.appoint_nominee()`), and `AppointNomineeUseCase` bypasses `WorkflowSpineEngine.route()` altogether.
2. **Pool lifecycle (`nominee_pool.status`) conflicts with application submission**: live DB `chk_pool_status` omits `'APPLICATION_SUBMITTED'`, while both `M49` (`fn_update_pool_progress()`) and `poolThresholdCheck.job.ts` revert submitted pools back to `'THRESHOLD_MET'`.
3. **Critical concurrency partial unique indexes are missing in live DB**: no active-pool uniqueness on `employment.application(pool_id) WHERE state NOT IN ('REJECTED')` and no ledger-level partial unique index on `disbursement.entitlement_ledger(payee_pan_hash) WHERE delta_type = 'JOB_CONSUMED'`.
4. **Canonical statutory states & offline milestone gates are incomplete**: `employment.flow.ts` still carries obsolete pool states (`POOLING`, `THRESHOLD_MET`) plus 3 duplicate `FORWARD` edges, lacks `ACCEPTED` and `PROPOSAL_DRAFTED`, and both `CheckApplicationGatesUseCase` (hardcoding `?? 50` quota and checking raw `'WEBSITE_PUBLICATION'` freeze) and `employment.guards.ts` omit mandatory medical, police, screening committee, gazette, and offline apex sanction milestone gates (`BR-55`).

This document reconciles the audit report against actual verified file paths and live database objects so Phase 16 Plans `16.01`–`16.08` execute cleanly with zero wasted refactoring.

---

## 2. Critical Discrepancies: Report vs. Actual Codebase & Live DB

| # | Initial Report Claim | Verified Codebase & Live DB Reality | Phase 16 Remediation Target |
|---|---|---|---|
| **D1** | Guards should be created/fixed under `src/core/workflow/guards/employment.guards.ts` | Canonical employment guards live in **`src/modules/employment/workflow/employment.guards.ts`** (with `checklistComplete` & `milestoneRecorded` in `src/core/workflow/spine/guards.ts`). `eightGatesPass`, `formAUploaded`, `medicalPassed`, `oneJobPerPanCleared`, and `jobSerialAllocated` already exist in `employment.guards.ts`. | Plan `16.03` updates `src/modules/employment/workflow/employment.guards.ts` and exports new guards cleanly through `src/core/workflow/spine/guards.ts`. |
| **D2** | Create `trg_pool_progress` and transition pools to `'APPLICATION_SUBMITTED'` | **Live DB blocker:** `M49` (`trg_pool_progress` -> `employment.fn_update_pool_progress()`) is **already deployed**, AND live `employment.nominee_pool.chk_pool_status` only permits `('FORMING','THRESHOLD_MET','CONSUMED','CANCELLED')`. Writing `'APPLICATION_SUBMITTED'` fails SQL constraint, AND both `fn_update_pool_progress()` + `poolThresholdCheck.job.ts` (`status: { not: 'CONSUMED' }`) + `PrismaNomineePoolRepository.ts:178-184` overwrite submitted pools back to `'THRESHOLD_MET'`. | Plan `16.01` (`M114`) alters `chk_pool_status` + `fn_update_pool_progress()`, Plan `16.02` fixes `poolThresholdCheck.job.ts`, and Plan `16.05` fixes `PrismaNomineePoolRepository.ts`. |
| **D3** | Application table has stale rows & needs partial unique indexes | Live DB `employment.application` currently has **1 row (`APPOINTED`) and 0 rows in `POOLING`/`THRESHOLD_MET`**. However, live DB has **no** partial unique index on `employment.application(pool_id) WHERE state NOT IN ('REJECTED')` and **no** partial unique index on `disbursement.entitlement_ledger(payee_pan_hash) WHERE delta_type = 'JOB_CONSUMED'` (relying only on `trg_no_duplicate_job`). | Plan `16.01` (`M114`) verifies pre-conditions and creates `uq_emp_app_pool_active` & `uq_entitlement_ledger_job_consumed_pan`. |
| **D4** | Call `employment.appoint_nominee` from Spine transition handler directly | Live DB `employment.appoint_nominee` (`M40:515-516`) wraps its body in `EXCEPTION WHEN OTHERS THEN RETURN QUERY SELECT FALSE, ...`, re-implements the 8 gates SQL-side, and directly writes `application.state = 'APPOINTED'`. Swallowing exceptions breaks Spine transaction rollback! | Plan `16.04` (`M115`) strips redundant gates & `application.state` write from `appoint_nominee`, replaces `EXCEPTION WHEN OTHERS` with `RAISE EXCEPTION`, and enforces `row.out_success` verification inside `handleEmploymentTransition`. |
| **D5** | Checklist rules are statically mapped by `stage_code` in DB | Live DB `master.checklist_requirement_rule` has **all 42 `EMPLOYMENT_APP` rules with `stage_code = NULL`**. Stages are dynamically resolved via `GetChecklistStatusUseCase.ts` (`EMPLOYMENT_STAGE_MAP` `:137-162` & `mapRuleToStatutoryStage` `:337-376`) and `src/modules/employment/services/EmploymentChecklistResolver.ts` (which also hardcodes `>= 2.0` at `:133`). | Plan `16.02` removes hardcoded `2.0` in `EmploymentChecklistResolver.ts`; Plan `16.03` updates `EMPLOYMENT_STAGE_MAP` for `ACCEPTED` and `PROPOSAL_DRAFTED`. |
| **D6** | Needs an outbox event table and workflow audit table | **Reuse-First verified:** `public.outbox_events` (`EventBus.publish(payload, tx)` per `DEC-22`) and `public.workflow_action` + `audit.activity_log` (`DEC-40`) **already exist**. Zero new outbox/audit tables are permitted. | Plans `16.05` & `16.06` inject `tx` into existing `EventBus.publish(payload, tx)` and write through Spine + `Container.auditService`. |
| **D7** | API/UI/Test paths listed in report (`/api/employment/appoint`, `PoolDetailView`, inline locales) | Exact repo paths: `src/app/api/employment/[id]/appoint/route.ts`, `src/modules/employment/components/details/NomineePoolDetailView.tsx`, `prisma/seed/translations.seed.ts` + `prisma/seed/translations.bn.ts`. 24 existing test files live under `tests/unit/employment/` (incl. `employment-patch-gating.test.ts`, `PublishEmploymentApplication.test.ts`, `EmploymentWorkflowDiscrepancies.test.ts`, `citizen-employment-apply.test.ts`) + `tests/integration/employment/concurrent-appointment.test.ts`. | Plans `16.06`, `16.07`, and `16.08` target exact canonical paths and keep existing test suites synchronized. |
| **D8** | Signed Form-A upload mirrors `NOMINEE_POOL` cleanly and handles multi-landowner / `REVOKED` pooling | Verified bugs across the Form-A → Pooling lifecycle: (a) `PATCH /api/claims/nomination-form-a:1189` mirrors the first landowner's upload (`poolContributions[0]`) onto `NOMINEE_POOL`, letting a 1-of-2 pool pass `hasFormAAttachmentForPool()`; (b) `PATCH` `:1161` writes `file_id: null` on remove (`NomineeDocumentCenterModal.tsx:220`) without rollback on error and accepts `REVOKED`/`CONSUMED` contributions; (c) `GET /api/claims/nomination-form-a/download/route.ts:217-219` stores unsigned blank Form-A drafts on `employment_nominee_pool` (`module: 'EMPLOYMENT_APPLICATION'`) without a draft tag, allowing blank PDFs to satisfy `formAUploaded`; (d) `RevokeContributionUseCase` / `PrismaNomineePoolRepository.revokeContribution` omits `CONSUMED`/`APPOINTED` hard blocks and leaves orphaned Form-A attachments active; (e) `DELETE /api/nominee-pools/[id]/contribution` omits `pool_id`/owner `BR-57`/`BR-23` checks. | Plans `16.03`, `16.05`, `16.06`, `16.07`, and `16.08` harden 100% active-owner Form-A gating (`BR-56`), introduce `AttachSignedFormAUseCase`, tag blank drafts, harden `RevokeContributionUseCase`, fix modal rollback + completeness badges, and keep `M114` 5-state `chk_pool_status` intact. |

---

## 3. Confirmed Defect Inventory by Subsystem

### 3.1 Application Submission & Workflow Execution (`Apply` & `Advance` & `Appoint` & `Publish`)
- **`ApplyEmploymentUseCase.ts`**:
  - `:68-70`: Catch-and-proceed on BR-02 XOR check (silently passes on DB error).
  - `:81-83`: `OR` threshold bypass (`status === 'THRESHOLD_MET' || pooledAcreage >= ...`) allows `FORMING` pools to apply.
  - `:175`: Passes empty string `''` for `excludeApplicationId` into `getExistingJobConsumption()`.
  - `:187`: Checks obsolete `'JOB_SERIAL_LOCKED'` delta type instead of `'JOB_CONSUMED'`.
  - `:197`: Non-transactional `upsertApplication` check-then-write race condition.
  - `:210`: Direct write of `state: 'FORM_V_SUBMITTED'` outside Spine `createProcess()`.
  - `:217`: `.catch(() => {})` swallows failure updating pool status to `'APPLICATION_SUBMITTED'`.
  - `:224-265`: Direct `client.process` mutation + `console.warn` instead of `WorkflowSpineEngine.createProcess(params, tx)`.
  - `:285, :291`: Non-transactional `EventBus.publish` emits `application.id` / `pool.id` which evaluate to **`undefined`** (wrong DTO property names vs persisted IDs).
- **`AdvanceEmploymentWorkflowUseCase.ts`**:
  - `:101-138`: Catch-and-proceed on XOR / Director Personnel mode checks.
  - `:143`: Uses `'JobSerialLocked'` string mismatch.
  - `:188-221`: Invokes `appointNominee` **before** `engine.route()`, separating ledger/serial allocation from workflow transition, and hardcodes `['GM_LRE', 'Admin']` (`:193`).
  - `:244`: Initializes missing `process` to `'POOLING'`.
  - `:272-287`: Redundant `application.update({ state })` post-route (competing writer).
  - `:293`: Emits `'NOMINEE_APPOINTED'` instead of canonical `'EMPLOYMENT_APPOINTED'`.
- **`AppointNomineeUseCase.ts` & `src/app/api/employment/[id]/appoint/route.ts`**:
  - `appoint/route.ts:9`: Instantiates module-level `new AppointNomineeUseCase()` bypassing `employment.di.ts` / `Container`.
  - `appoint/route.ts`: Lacks strict `GM_LRE` canonical check (`BR-55`), lacks project/org-scope authorization, and lacks `Idempotency-Key` support.
  - `AppointNomineeUseCase.ts:30`: Calls `appoint_nominee` stored proc directly bypassing `WorkflowSpineEngine.route()`.
  - `AppointNomineeUseCase.ts:43`: Non-tx un-caught `EventBus.publish`.
  - `AppointNomineeUseCase.ts:60`: Dispatches `'employmentAppointed'` job which is **unregistered** in `JobDispatcherService.ts`.
  - `AppointNomineeUseCase.ts:72`: Fallback `out_serial_code || ''` hides failed serial generation.
- **`PublishEmploymentApplicationUseCase.ts` & `src/app/api/employment/[id]/publish/route.ts`**:
  - `publish/route.ts:22-38`: Non-canonical inline role checks (`'Admin'`, `'HQPersonnelOfficer'`, `'HQLandOfficer'`).
  - `PublishEmploymentApplicationUseCase.ts:92`: Uses raw `Math.floor(Date.now()/1000)` instead of `nowEpoch()`.
  - `PublishEmploymentApplicationUseCase.ts:96-129`: Creates `workflow_freeze` with `freeze_type: 'WEBSITE_PUBLICATION'` (instead of BR-8 `'EMPLOYMENT_FROZEN'`) **outside** the Spine transaction BEFORE `engine.route()`, leaving orphaned freezes if routing fails.
- **`PATCH /api/employment/[id]` (`src/app/api/employment/[id]/route.ts`)**:
  - `:133-136`: Pads/fabricates justification to satisfy minimum length (**BR-29 bypass**).
  - `:147, :164`: Direct double `state` update outside Spine.
  - `:150-156`: Allows mutation of nominee identity fields (`nominee_name`, PAN, Aadhaar, DOB, gender) in any workflow state.
- **Apply API Routes (`src/app/api/employment/apply/route.ts` & `src/app/api/citizen/employment/apply/route.ts`)**:
  - `apply/route.ts:33` & `citizen/employment/apply/route.ts:65-68`: `OR` threshold check bypass (`pooled_acreage >= 2.0`).
  - `citizen/employment/apply/route.ts:261`: Hardcoded `'KOTALSHOLE'` fallback + direct `db.*` mutations.

### 3.2 Workflow State Machine, Gates & Transition Infrastructure
- **`src/core/workflow/flows/employment.flow.ts`**:
  - Contains legacy `POOLING` and `THRESHOLD_MET` states plus manual `POOLING -> THRESHOLD_MET` edge (`:98-104`).
  - Contains 3 duplicate `FORWARD` clones alongside `APPLY_FORM_V` (`:113-120`), `PUBLISH_NOTICE` (`:156-164`), and `APPOINT` (`:173-180`).
  - Omits canonical `'ACCEPTED'` (Unit/Area intake acceptance after Form-A/PAN/XOR checks) and `'PROPOSAL_DRAFTED'` (Unit advisory posting recommendation pre-Area forwarding) stages.
- **`CheckApplicationGatesUseCase.ts`**:
  - `:49`: `OR` threshold bypass.
  - `:156`: Hardcoded `?? 50` fallback quota when `total_emp_sanctioned` is unset (violates fail-closed Rule **BR-60** — must default to `0`).
  - `:257`: Checks raw `'WEBSITE_PUBLICATION'` freeze rather than `'EMPLOYMENT_FROZEN'` (and legacy alias).
  - Misses explicit statutory/milestone clearance checks for medical (`MEDICAL_FITNESS_CERTIFICATE`), police (`POLICE_VERIFICATION_CLEARANCE`), screening committee (`SCREENING_COMMITTEE_CLEARANCE`), gazette (`GAZETTE_PUBLICATION`), and offline apex sanctions (`DIRECTOR_PERSONNEL_SANCTION`, `CMD_SANCTION`, `BOARD_RESOLUTION`).
- **`src/modules/employment/workflow/index.ts`**:
  - `:83`: Writes invalid `milestone_type: 'APPOINTED', outcome: 'ACHIEVED'` (mismatch with `milestone.config.ts` and Spine `'COMPLETED'`).
  - `:125`: `handleEmploymentCustomTasks` reads non-existent `c.contributed_area` instead of `c.share_acres`.
- **`src/core/workflow/services/TransitionRouter.ts`**:
  - `:169-188`: Multi-mine `db.project_mine.findFirst` without deterministic project/mine scoping.
  - `:735-753`: Missing `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` case — defaults to `LAND_SCHEDULE_CBA`.
- **`src/infrastructure/di/modules/employment.di.ts`**:
  - Only exports `employmentRepository`, `applyEmploymentUseCase`, `publishEmploymentApplicationUseCase` — lacks `appointNomineeUseCase`, `advanceEmploymentWorkflowUseCase`, `checkApplicationGatesUseCase`, `employmentLedgerTemporalService`.

### 3.3 Persistence, Jobs & UI/i18n Drift
- **`PrismaNomineePoolRepository.ts`**:
  - `:137, :150, :192, :297, :300, :322`: Raw `BigInt(Math.floor(Date.now()/1000))` instead of `nowEpoch()`.
  - `:178-184`: Overwrites `'APPLICATION_SUBMITTED'` back to `'THRESHOLD_MET'`.
  - `:199`: Non-transactional `EventBus.publish`.
  - `:574`: Writes mixed-case `state: 'Nominated'` (violates `DEC-60` `UPPER_SNAKE_CASE`).
  - `:726`: Hardcoded `>= 2.0`.
  - `:868`: Raw `'EMPLOYMENT'` module code instead of `MODULE_CODES.EMPLOYMENT_APP`.
  - `:877-1057`: Unbounded full-table scan in `getNominationFormDOverview`.
  - `:1627`: `findSharePlotDetails` queries `{ id: query.share_reg_id }` instead of `{ share_reg_id: ... }`.
- **Frontend UI (`EmploymentView.tsx`, `EmploymentWizardView.tsx`, `NominationView.tsx`, `NomineePoolDetailView.tsx`, `PoolHeaderSection.tsx`, `PoolProgressBar.tsx`, `StateBadge.tsx`, `NomineeDocumentCenterModal.tsx`, `NomineeDashboardView.tsx`)**:
  - Still references `"8-Gate"` copy, lacks `'ACCEPTED'` & `'PROPOSAL_DRAFTED'`, lacks `APPLICATION_SUBMITTED` pool status visuals.
  - `EmploymentView.tsx:389, :393` falls back to hardcoded `?? 100` / `?? 50`, hardcodes `'UNIT-01'` in the Appoint modal instead of prefilling from `proposal_details.recommended_unit_cd` / acquiring `project_mine.mine_cd` + `'General Mazdoor (Cat-I)'`, omits Unit advisory `PROPOSAL_DRAFTED` capture (`recommended_unit_cd`, `recommended_post_title`, `proposal_notes` — NO `joining_date`), and uses `DEC-62`-forbidden numbered classes (`bg-success-600`, etc.).
  - `NomineePoolDetailView.tsx:73` checks `'SIGNED_LOCKED'|'COMPLETED'|'POSSESSION_TAKEN'` — misses `'TAKEN'` used by DB/M10 gate!
  - `EmploymentWizardView.tsx` duplicates `EMPLOYMENT_THRESHOLD = 2.0` and leaves `declaration` outside `useForm`.
  - `NomineeDocumentCenterModal.tsx:181-227` mutates optimistic slot state before `PATCH /api/claims/nomination-form-a`, ignores errors with `.catch(console.warn)`, omits `contribution_id` scoping, and sends `signed_form_a_doc_id: null` against a non-nullable `file_id` update.
  - `NomineeDashboardView.tsx` & `NomineePoolDetailView.tsx` lack computed Form-A completeness (`signed_form_a_count / active_contribution_count`, `all_form_a_uploaded`) and fail to block Form-V submission cleanly when `!all_form_a_uploaded`.

---

## 4. Target Architecture & Remediation Strategy

### 4.1 Strict Operational Scope & Offline Milestones (`AGENTS.md` / `BR-55`)
- Operational user logins remain strictly **`UNIT`**, **`AREA`**, and **`HQ (LRE)`** (`LAND_OFFICER_LRE`, `GM_LRE`).
- Functional Directors (Director Personnel/Technical/Finance), CMD, Corporate Board, and Ministry of Coal are **strictly OFFLINE** — never workflow actors or login accounts. Their statutory approvals (`SCREENING_COMMITTEE_CLEARANCE`, `MEDICAL_FITNESS_CERTIFICATE`, `POLICE_VERIFICATION_CLEARANCE`, `GAZETTE_PUBLICATION`, `DIRECTOR_PERSONNEL_SANCTION`, `CMD_SANCTION`, `BOARD_RESOLUTION`) are recorded as `manual_milestone` items with reference numbers, dates, and scanned PDFs by HQ L&RE / GM L&RE.

### 4.2 Target Canonical Workflow State Machine (8 States — Part B2 / SOP Step 7.F)
```text
FORM_V_SUBMITTED ──► ACCEPTED ──► UNIT_VERIFICATION ──► PROPOSAL_DRAFTED ──► AREA_VERIFICATION ──► HQ_SCREENING ──► WEBSITE_PUBLICATION ──► APPOINTED
       │                                                                                                                                      │
       └─────────────────────────────────────── REJECTED (from any non-terminal state, BR-29) ────────────────────────────────────────────────┘
```
Edge specifications:
1. `FORM_V_SUBMITTED ──[ACCEPT (Unit/Area intake): formAUploaded, oneJobPerPanCleared, br02XorCleared]──► ACCEPTED`
2. `ACCEPTED ──[START_UNIT_VERIFICATION / FORWARD (Unit Officer); locks nominee bio-data from UNIT_VERIFICATION onwards]──► UNIT_VERIFICATION`
3. `UNIT_VERIFICATION ──[DRAFT_PROPOSAL (Unit Officer): pattaPossession + advisory ProposalDraftSchema (recommended_unit_cd from project_mine.mine_cd, recommended_post_title default 'General Mazdoor (Cat-I)', proposal_notes; NO joining_date)]──► PROPOSAL_DRAFTED`
4. `PROPOSAL_DRAFTED ──[FORWARD (Unit/Area Officer): checklistComplete(UNIT_VERIFICATION), pattaPossession, screeningCommitteeCleared]──► AREA_VERIFICATION`
5. `AREA_VERIFICATION ──[FORWARD (Area Officer): checklistComplete(AREA_SCRUTINY)]──► HQ_SCREENING`
6. `HQ_SCREENING ──[PUBLISH_NOTICE (HQ L&RE: LAND_OFFICER_LRE, GM_LRE): checklistComplete(HQ_SANCTION), boardSanctionsCleared, gazettePublished + 21-day EMPLOYMENT_FROZEN freeze]──► WEBSITE_PUBLICATION`
7. `WEBSITE_PUBLICATION ──[APPOINT (GM_LRE only; body: AppointNomineeSchema {post_title, unit_cd, joining_date} + Idempotency-Key): eightGatesPass, medicalPassed, policeCleared, br02XorCleared, atomic M115 appoint_nominee() -> appointment_data + jobSerialAllocated]──► APPOINTED`
8. Backward `RETURN` edges (`UNIT_VERIFICATION->ACCEPTED`, `PROPOSAL_DRAFTED->UNIT_VERIFICATION`, `AREA_VERIFICATION->PROPOSAL_DRAFTED`, `HQ_SCREENING->AREA_VERIFICATION`, `WEBSITE_PUBLICATION->HQ_SCREENING`) and `REJECT` edges from any non-terminal state -> `REJECTED` (BR-29 reason `>= 20` chars) carry zero verification guards.

*(Note: Pool statuses in `employment.nominee_pool` stay cleanly separated: `FORMING -> THRESHOLD_MET -> APPLICATION_SUBMITTED -> CONSUMED | CANCELLED`.)*

### 4.3 Dependency Graph Across Waves 1–4
- **Wave 1 (`16.01`, `16.02`)**: DB DDL foundation (`M114` + manual review checkpoint + `prisma db pull`) in parallel with Config (`defaultPostTitle`, `EMPLOYMENT_FROZEN`), Stage Map, Milestones, Deduplicated Zod Schemas (`ProposalDraftSchema` advisory vs `AppointNomineeSchema` `{post_title, unit_cd, joining_date}`), and standalone fixes (`poolThresholdCheck.job.ts`, `TransitionRouter.ts`, `EmploymentChecklistResolver.ts`, `share_acres`).
- **Wave 2 (`16.03`, `16.04`)**: Canonical 9-Gate parity (`WEBSITE_PUBLICATION` pre-appointment check), multi-landowner 100% active Form-A guard excluding unsigned drafts & `REVOKED` shares (`BR-56`), and Spine Guard registry (`16.03`) in parallel with `employment.flow.ts` Part B2 cleanup + atomic `APPOINT` Spine handler + `M115` stored-proc simplification (`v_app.state = 'WEBSITE_PUBLICATION'`, `appointment_data` JSONB) + manual DB checkpoint (`16.04`).
- **Wave 3 (`16.05`, `16.06`)**: Single-writer `Apply`/`Advance` use cases, `AttachSignedFormAUseCase`, hardened `RevokeContributionUseCase`, `GetNomineePoolsUseCase`/`GetNomineePoolDetailUseCase` Form-A completeness DTOs, & repositories (`16.05`) in parallel with full DI wiring, `employmentAppointed` job registration, `Appoint`/`Publish`/`PATCH`/`Apply`/`nomination-form-a`/`download`/`contribution` API hardening (`16.06`).
- **Wave 4 (`16.07`, `16.08`)**: Frontend UI + Unit advisory `PROPOSAL_DRAFTED` form + `GM_LRE` Appoint modal + `NomineeDocumentCenterModal` remove/rollback & `NomineeDashboardView` Form-A completeness badges + en/hi/bn translations (`16.07`) in parallel with Reconciliation handler/script + Acceptance, Form-A/`REVOKED` & Part-F regression test suite + `docs/employment.md` + `.agent-memory/` regeneration (`DEC-63`, `schema-map.md`, `business-rules.md`) (`16.08`).
