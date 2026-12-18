---
milestone: portal-separation-and-security-hardening
version: 1.2.0
updated: 2026-12-03T21:50:00+05:30
---

# Roadmap: COALRR Enterprise & Citizen Platform

> **Current Phase:** 15 - Portal Separation, Cross-Citizen IDOR Closure, Fail-Closed Session/Crypto & Authorization Hardening
> **Status:** ✅ Complete (Plans 15.01–15.05 Complete & Verified)

## Must-Haves (from SPEC)

- [x] All entity types and module codes strictly consume canonical constants from `module-codes.config.ts`.
- [x] `master.checklist_requirement_rule` rules strictly use standardized AST format `{ op, field, value }`.
- [x] `GenericEntityContextResolver` eliminates `db.$queryRawUnsafe` and uses `FactResolver`.
- [x] `TaskWorkflowEngine` transitions gate on mandatory checklist satisfaction via `ChecklistFullySatisfiedGuard`.
- [x] Submissions and document instances maintain bi-directional status synchronization.
- [x] Checklist mutations publish outbox events and stream updates via SSE.
- [x] Comprehensive truth-table matrix tests pass across CBA, DP, and RFCTLARR regimes.

---

## Phases

### Phase 1: Canonical Names, Fact Catalog, & AST Normalization
**Status:** ✅ Complete
**Objective:** Eliminate entity alias drift, enforce UUID PK/FK identity, standardize all `show_if` AST expressions in PostgreSQL, and eliminate raw SQL from context resolution.
**Requirements:** K1, K6, K12, K13

**Plans:**
- [x] Plan 1.1: Canonical Constants & UUID Preflight (Wave 1)
- [x] Plan 1.2: Context Resolver & Fact Catalog Unification (Wave 2)
- [x] Plan 1.3: AST Rule Normalization Migration & Conformance (Wave 2)

---

### Phase 2: Event-Driven Checklist Re-evaluation & Task Synchronization
**Status:** ✅ Complete
**Objective:** Replace imperative Server Action coupling with asynchronous domain events, wire `ChecklistFullySatisfiedGuard` into `TaskWorkflowEngine`, and harden staging and inheritance.
**Requirements:** K2, K3, K4, K5, K7, K8, K9, K10, K11
**Depends on:** Phase 1

**Plans:**
- [x] Plan 2.1: Event Registry & Domain Event Dispatches (Wave 1)
- [x] Plan 2.2: Workflow FSM Gating & Polymorphic Task Bridge (Wave 2)
- [x] Plan 2.3: Staging Partitioning & Inheritance Hardening (Wave 3)

---

### Phase 3: Document Engine Linkage & Evidentiary Hardening
**Status:** ✅ Complete
**Objective:** Synchronize generated document lifecycle, enforce PDF generation pipeline gates, apply dynamic Zod schemas, and assert dossier seals.
**Requirements:** D1, D2, D3, D4, D5, D6, D7, D8, D9, K14, K15, K16, K17, K18
**Depends on:** Phase 2

**Plans:**
- [x] Plan 3.1: Document Lifecycle & PDF Pipeline Gate (Wave 1)
- [x] Plan 3.2: Multi-Target Context & Signature Rules (Wave 2)
- [x] Plan 3.3: Tamper Fingerprinting, Review & Dossier Seals (Wave 3)

---

### Phase 4: Transactional Outbox & Desk Routing
**Status:** ✅ Complete
**Objective:** Enforce Transactional Outbox pattern for checklist events, wire real-time SSE streaming, anchor compliance items to workflow desk tasks, and implement deadline sweeps.
**Requirements:** N1, N2, N3, N4, N5
**Depends on:** Phase 3

**Plans:**
- [x] Plan 4.1: Transactional Outbox & Real-Time SSE Stream (Wave 1)
- [x] Plan 4.2: Desk Task Routing & Statutory Deadline Sweeps (Wave 2)

---

### Phase 5: Verification, Audit Persistence, & Cross-Module Reuse
**Status:** ✅ Complete
**Objective:** Persist structured audit activity logs, generate tamper-evident SHA-256 submission hashes, and build the truth-table test matrix.
**Requirements:** K19, K20, T1, T2, T3
**Depends on:** Phase 4

**Plans:**
- [x] Plan 5.1: Immutable Audit Activity Logging & Cryptographic Seals (Wave 1)
- [x] Plan 5.2: Cross-Regime Truth-Table Matrix & Cross-Module Reuse (Wave 2)

---

### Phase 6: M1–M2 End-to-End Workflow Audit, Gap Remediation, and Comprehensive User Manual
**Status:** ✅ Complete
**Objective:** Deeply audit M1 and M2 workflows across CBA, RFCTLARR, and DP acquisition modes to verify plots become claimable in M3 without artificial blocks, fix any identified code/UI blockers, and author a comprehensive step-by-step software user manual in docs/usermanual/.
**Requirements:** M1-AUDIT, M2-AUDIT, M3-HANDOFF, E2E-REMEDIATION, USER-MANUAL
**Depends on:** Phase 5

**Plans:**
- [x] Plan 6.1: M1 Master Data & Hierarchy Audit + M2 Drafting & Boundary Validation Audit (Wave 1)
- [x] Plan 6.2: M2 Workflow FSM, Gating, Apex Sanction & M3 Claim Availability Audit (Wave 1)
- [x] Plan 6.3: Fix Identified End-to-End Workflow Blockers & Event Triggers (Wave 2)
- [x] Plan 6.4: Comprehensive Software User Manual — Overview & M1 Master Data Setup (Wave 3)
- [x] Plan 6.5: Comprehensive Software User Manual — M2 Land Acquisition Proposal Workflow Guide (Wave 3)

---

### Phase 7: Workflow Spine Rebuild, 100% 10-Module Integration, UI/UX Modernization & Legacy Decommissioning
**Status:** ✅ Complete
**Objective:** Replace fragmented legacy workflow state machines with a unified, single-writer workflow spine (`public.process` and `public.workflow_action`), integrate 100% of all 10 modules across 11 discrete state machines (117 states), deliver a modernized responsive UI/UX (routing action dialog, real-time readiness cards, unified timeline, live inbox), and decommission all obsolete legacy workflow tables and engines with zero regressions.
**Requirements:** WF-SPINE-GOVERNANCE, WF-M80-MIGRATION, WF-CORE-ENGINE, WF-10-MODULE-FLOWS, WF-DERIVED-ENDPOINTS, WF-OPERATIONAL-INTEGRATION, WF-ENTITLEMENT-INTEGRATION, WF-STATUTORY-ACQUISITION-INTEGRATION, WF-APEX-DOSSIER-SEAL, WF-UI-MODERNIZATION, WF-LEGACY-M81-DECOMMISSION, WF-ZERO-LEGACY-CLEANUP
**Depends on:** Phase 6

**Plans:**
- [x] Plan 7.1: Workflow Spine Governance, Raw SQL Migration M80 & Core Engine (Wave 1)
- [x] Plan 7.2: 10-Module Flow Definitions (117 States), Flow Registry & Derived Endpoints (Wave 2)
- [x] Plan 7.3: Operational, Master & Entitlement Module Integration (Wave 3)
- [x] Plan 7.4: Statutory Land Acquisition Multi-Regime Integration & Dossier Sealing (Wave 4)
- [x] Plan 7.5: Unified UI/UX Modernization: Dialogs, Timelines, Cards & Dynamic Inbox (Wave 5)
- [x] Plan 7.6: Full Legacy Decommissioning, Raw SQL Migration M81 & Zero-Legacy Cleanup (Wave 6)

---

### Phase 8: Module 2 End-to-End Workflow Service, Fail-Closed Gates, External Milestones, UI/UX Integration & M3 Hand-off
**Status:** ✅ Complete
**Objective:** Deliver complete end-to-end workflow service functionality and UI/UX integration for Module 2 (Land Acquisition Proposals). Implement universal multi-tier routing with a typed mapping configuration and strict user/tier scoping; enforce fail-closed requirement gates at Drafting and Form-VII with document STALE return invalidation; implement external/offline milestone lifecycles with automatic state advancement and the CBA notification staircase; modernize dialogs, milestone panels, and header action banners; and complete the terminal publication hand-off gate to Module 3 (Claims & Share Register).
**Requirements:** M2-WF-ROUTER, M2-WF-FAILCLOSED-GATES, M2-WF-MILESTONES, M2-WF-CBA-STAIRCASE, M2-WF-UIUX, M2-WF-M3-HANDOFF
**Depends on:** Phase 7

**Plans:**
- [x] Plan 8.01: Configurable Workflow Mapping & Universal Multi-Tier Routing Service (Wave 1)
- [x] Plan 8.02: Fail-Closed Requirement Gates & Return State Invalidation (Wave 1)
- [x] Plan 8.03: External/Offline Milestone Lifecycle Engine & CBA Notification Staircase (Wave 2)
- [x] Plan 8.04: UI/UX Modernization: Actionable Routing Dialog, Milestone Panel & Actions Banner (Wave 3)
- [x] Plan 8.05: Terminal Hand-off Gate to Module 3 (Claims & Citizen Integration) & End-to-End Verification (Wave 4)

---

### Phase 9: Module 3 Claims & Share Register: Statutory Trigger from M2, Mode-Aware Population, Citizen Intake, Title Scrutiny, Publication & Payroll Read
**Status:** ✅ Complete
**Objective:** Deliver complete end-to-end functionality for Module 3 (Claims & Share Register). Implement the Area-level statutory trigger from Module 2 (Section 9/19 publication, registered deed execution) with statutory declaration dialog, BR-9/Contract C3 plot filtering, satellite freeze baseline capture, and PAF census event spawning; support multi-regime share register population patterns (Register-First for CBA/RFCTLARR, Claim-First for DP, Auto-Claim for Govt/Forest); enforce DPDP Act 2023 consent, HMAC-SHA256 PAN hashing, and strict realm isolation; deliver the Form-I 5-step wizard with mode-aware plot discovery and per-plot Field 15; remediate the title scrutiny tally engine (exact khatian + acreage => Tier 1 MATCH); implement Form-II digital signature and Form-III 21-day public notice with dual freezes; execute nightly Form-III window expiry sweeps with grievance objection blocking; and verify downstream M4 compensation payroll read integration.
**Requirements:** M3-STATUTORY-TRIGGER, M3-SHARE-REG-PATTERNS, M3-CITIZEN-REALM, M3-FORMI-WIZARD, M3-TITLE-SCRUTINY, M3-FORMII-III-PUBLICATION, M3-WINDOW-EXPIRY-SWEEP, M3-M4-PAYROLL-READ
**Depends on:** Phase 8

**Plans:**
- [x] Plan 9.01: M2 Statutory Trigger & Claims Availability Dialog (Wave 1)
- [x] Plan 9.02: Mode-Aware Share Register Population & Auto-Claim Lifecycle (Wave 2)
- [x] Plan 9.03: Citizen Authentication, DPDP Consent & Realm Isolation (Wave 2)
- [x] Plan 9.04: Form-I 5-Step Citizen Wizard & Mode-Aware Plot Discovery (Wave 3)
- [x] Plan 9.05: Title Scrutiny Tally Engine Remediation & First-Write-Wins Backfill (Wave 3)
- [x] Plan 9.06: Form-II Digital Signature & Form-III 21-Day Publication Window (Wave 4)
- [x] Plan 9.07: Form-III Window Expiry Nightly Sweep Job & Grievance Clear (Wave 4)
- [x] Plan 9.08: M4 Compensation Payroll Read Integration & Truth-Table Matrix (Wave 5)

---

### Phase 10: Employment Dossier Generation & Form-V / Form-VI Document Engine Hydration
**Status:** ✅ Complete
**Objective:** Form-V/VI document generation, nomination validation, anti-fraud declarations, and dual-auth download endpoints.

**Plans:**
- [x] Plan 10.01: Form-V and Form-VI Document Engine Hydration & Download API (Wave 1)
- [x] Plan 10.02: Form-VI Relationship Self-Declaration & ECL Witness Certification (Wave 1)
- [x] Plan 10.03: Anti-Fraud Undertaking & Candidate Nomination Package (Wave 2)
- [x] Plan 10.04: Cross-Module Verification & Verification Suite (Wave 3)

---

### Phase 11: PAF Census: 12-Column Responsive Workspace Grid, Standalone Member/Asset Modals & Route Lookup Resilience
**Status:** ✅ Complete
**Objective:** Deliver modernized PAF family detail view matching the Land Acquisition Proposal 12-column responsive layout (8-column tabs + 4-column action sidebar), standalone lightweight modal dialogs for member and asset management, robust 16-digit numeric PAF ID route lookup resilience, and DPDP-compliant Aadhaar suppression.

**Plans:**
- [x] Plan 11.01: PAF Family Detail View Modernization (Wave 1)
- [x] Plan 11.02: PAF Family Detail View Logic Extraction (Wave 1)
- [x] Plan 11.03: Modernized 12-Column Tabbed PAF Workspace, Standalone Member/Asset Modals & Route Lookup Resilience (Wave 2)

---

### Phase 12: Nominee Stepper Form UI/UX & Form-V End-to-End Workflow Enhancement
**Status:** ✅ Complete
**Objective:** Enhance the Nominee Application Stepper Wizard UI/UX and Form-V statutory lifecycle: celebratory post-submission modal (parity with Form-I), review step refactor with itemized contributing plots and relative details, global enterprise FileUploader integration in the Document Center, and hardened DocxEngine PDF download routes.
**Requirements:** NOMINEE-SUCCESS-DIALOG, NOMINEE-REVIEW-ENHANCEMENT, NOMINEE-FILE-UPLOADER, NOMINEE-DOC-ENGINE
**Depends on:** Phase 10

**Plans:**
- [x] Plan 12.01: Post-Submission Success Dialog & Form-V Manual Sign Flow (Parity with Form-I) (Wave 1)
- [x] Plan 12.02: Review Step Refactor & Contributing Plots Itemization in Wizard (Wave 2)
- [x] Plan 12.03: Global FileUploader Integration for Nominee Document Center (Wave 1)
- [x] Plan 12.04: Document Engine & Verification (Wave 3)

---

### Phase 13: Citizen Acknowledgment Receipts for Form-I Claims & Form-V Employment Applications
**Status:** ✅ Complete
**Objective:** Deliver official computer-generated Citizen Acknowledgment Receipts (PDF) with verification QR codes rendered via Chromium service (with vector fallback) for both Land Loser Form-I Claims intake and Form-V Nominee Employment Applications intake. Support dual-authentication (enterprise staff and citizen applicants), itemized plot schedules, bio-data summaries, and statutory scrutiny/execution notices. Wire download actions directly into post-submission celebratory dialogs and citizen dashboards.
**Requirements:** FORMI-ACK-PDF, FORMI-ACK-API, FORMV-ACK-PDF, FORMV-ACK-API, CITIZEN-UI-ACK-DOWNLOAD, ACK-TEST-SUITE
**Depends on:** Phase 9, Phase 10, Phase 12

**Plans:**
- [x] Plan 13.01: Form-I Claim Acknowledgment Slip PDF Generation & API Endpoint (Wave 1)
- [x] Plan 13.02: Form-V & Form-VI Nominee Application Acknowledgment Slip PDF Generation & API Endpoint (Wave 1)
- [x] Plan 13.03: Citizen UI Integration — Download Acknowledgment Actions in Post-Submission Modals & Citizen Dashboards (Wave 2)
- [x] Plan 13.04: End-to-End Automated Test Suite & Empirical Verification (Wave 3)

---

### Phase 14: M5 Physical Possession Production Remediation & Dual-Mode Streamlining
**Status:** 🚧 In Progress (Waves 1–5 Complete, Wave 6 Planned)
**Objective:** Execute M101 SQL remediation for `possession.possession_proposal`, `possession.record`, durable `possession.encroachment`, 7-point `check_unlock_gate`, and Mode 2 RFCTLARR §38 `check_convergence`; reconcile 7-state FSM and real Form-IV generation; deliver canonical CBA `PP/<projCd>/<seq>` + 8-item runtime checklist dispatch gate; and modernize DP/RFCTLARR 4-step UI and CBA modals.
**Requirements:** M5-M101-DDL, M5-GATE-CONVERGENCE, M5-7STATE-FSM, M5-FORM-IV-EVENTBUS, M5-CBA-PROPOSAL-CHECKLIST, M5-4STEP-UI-CLEANUP
**Depends on:** Phase 8, Phase 9

**Plans:**
- [x] Plan 14.01: M101 SQL Migration, Canonical Checklist Rules & Milestone Definition Parity (Wave 1)
- [x] Plan 14.02: M5 Repository Gate/BR-33 Remediation & M8 RFCTLARR §38 Convergence Inversion (Wave 2)
- [x] Plan 14.03: 7-State Machine Reconciliation, Spine Guard Fixes & Stage Progress UI (Wave 2)
- [x] Plan 14.04: Real Form-IV Certificate Generation, Conditional DP Skip & POSSESSION_VERIFIED EventBus Wiring (Wave 3)
- [x] Plan 14.05: CBA Possession Proposal (PP/<projCd>/<seq>) & 8-Item Runtime Verification Checklist Dispatch Gate (Wave 3)
- [x] Plan 14.06: Streamlined 4-Step DP/RFCTLARR Use Cases, Shared Schemas, Geodesic Verification, DI & API (Wave 4)
- [x] Plan 14.07: SimplifiedPossessionFlow 4-Step Stepper & PossessionWorkspaceView Mode Bifurcation (Wave 5)
- [x] Plan 14.08: CBA Formal Proposal Alignment, 7-Point Gate Console & PossessionChecklistDrawer (Wave 5)
- [x] Plan 14.09: StateBadge Lifecycle Colours, Retire Mobile Mock & Purge List/Tab Stubs (Wave 5)
- [ ] Plan 14.10: CBA Modal Stub Purge, Full i18n Translations, Documentation & Final Verification (Wave 6)

---

### Phase 15: Portal Separation, Cross-Citizen IDOR Closure, Fail-Closed Session/Crypto & Authorization Hardening
**Status:** ✅ Complete
**Objective:** Enforce fail-closed production cryptography (`IdentityCryptoService`), repair citizen/staff session lifecycle and proxy/rate-limiter security (`citizen-auth.ts`, `auth.ts`, `EdgeRateLimiter.ts`, `proxy.ts`), reconcile `authorizeApi` dual-realm semantics and `CITIZEN_CAPABILITIES`, close cross-citizen IDOR (`PATCH/PUT /api/claims/[id]`) and un-scoped enumeration across `/api/employment`, `/api/disbursement/orders`, `/api/document-engine/instances`, and `/api/projects`, harden citizen profile/mobile-change/logout/lookup/doc-engine routes, clean up shared UI portal boundaries (`FormIWizardView`, `ClaimTypes`, `CitizenDashboard`), record `DEC-61`, and verify with an end-to-end automated security test suite.
**Requirements:** SEC-CRYPTO-FAILCLOSED, SEC-SESSION-PROXY-RATELIMIT, SEC-AUTHZ-IDOR-ENUM, SEC-CITIZEN-ENDPOINTS, SEC-UI-BOUNDARY-DEC61, SEC-VERIFICATION-SUITE
**Depends on:** Phase 9, Phase 13

**Plans:**
- [x] Plan 15.01: Session Core, Crypto Fail-Closed, Proxy & Rate Limiting (Wave 1)
- [x] Plan 15.02: Authorization Middleware, `/api/claims` & Cross-Citizen IDOR Closure (Wave 1)
- [x] Plan 15.03: Citizen Auth/Profile Endpoints & Citizen Lookup/DocEngine Separation (Wave 2)
- [x] Plan 15.04: Shared UI Components Cleanup & Architectural Decision Record (`DEC-61`) (Wave 3)
- [x] Plan 15.05: End-to-End Portal Separation, IDOR & Auth Verification Suite (Wave 4)

---

### Phase 16: Employment Module (M9/M10) Production-Readiness Remediation
**Status:** 🚧 In Progress (Wave 1 Complete, Wave 2 Ready)
**Goal:** Eliminate single-writer violations, fail-open error swallows, missing DB partial unique indexes, workflow-to-guard/UI drift, and role-fallback bypasses across Modules M9/M10 (`employment.application`, `nominee_pool`, `entitlement_ledger`, Spine guards, API routes, and UI/i18n).
**Depends on:** Phase 15 (Portal Separation & Authorization Hardening)
**Research:** `.gsd/phases/16/RESEARCH.md`
**Plans:**
- [x] `16-01-PLAN.md` (Wave 1, manual SQL gate) — DB Schema Foundation SQL (`M114`: `chk_pool_status` + `fn_update_pool_progress()` `APPLICATION_SUBMITTED`, `chk_app_state` Part B2 states w/ `ACCEPTED`/`PROPOSAL_DRAFTED`, `proposal_details` & `appointment_data` JSONB, `uq_emp_app_pool_active`, `uq_entitlement_ledger_job_consumed_pan`) & `prisma db pull` sync
- [x] `16-02-PLAN.md` (Wave 1) — Config, Stage Map, Milestones (`APPOINTMENT_ISSUED`, `EMPLOYMENT_FROZEN`, `defaultQuotaFallback: 0`, `defaultPostTitle`), Deduplicated `.strict()` Schemas (`ProposalDraftSchema` advisory vs `AppointNomineeSchema` `{post_title, unit_cd, joining_date}`), & Standalone Bugfixes (`poolThresholdCheck.job.ts`, `TransitionRouter.ts`, `EmploymentChecklistResolver.ts`, `share_acres`)
- [ ] `16-03-PLAN.md` (Wave 2) — Canonical 9-Gate Service (`CheckApplicationGatesUseCase` `WEBSITE_PUBLICATION` parity w/ `tx`), `tx`-Aware Spine Guards (`src/modules/employment/workflow/employment.guards.ts` + `spine/guards.ts`, offline milestone checks), & `GetChecklistStatusUseCase` Stage Map (`ACCEPTED`/`PROPOSAL_DRAFTED` -> `UNIT_VERIFICATION`)
- [ ] `16-04-PLAN.md` (Wave 2, manual SQL gate) — `employment.flow.ts` Canonical Part B2 8-State Machine Cleanup (`FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED`, removing `POOLING`, `THRESHOLD_MET`, 3 duplicate `FORWARD` clones; `GM_LRE`-only `APPOINT`), Atomic `APPOINT` in `handleEmploymentTransition` (`ctx.tx`), & `M115_simplify_appoint_nominee_proc.sql` (asserting `WEBSITE_PUBLICATION`, writing `appointment_data`, stripping duplicate gates/`state` write/`EXCEPTION WHEN OTHERS`)
- [ ] `16-05-PLAN.md` (Wave 3) — Single-Writer `ApplyEmploymentUseCase` & `AdvanceEmploymentWorkflowUseCase` (ITransactionManager tx, Spine `createProcess`/`route`, `PROPOSAL_DRAFTED` advisory persistence, `APPOINT` `{post_title, unit_cd, joining_date}` forwarding, `EventBus.publish(..., tx)` fixing `undefined` IDs) & Hardened Repositories (`PrismaEmploymentRepository` `getPrimaryMineCodeForProject`, `PrismaNomineePoolRepository`)
- [ ] `16-06-PLAN.md` (Wave 3) — Full `employment.di.ts` + `Container` Wiring, Registered `employmentAppointed` Job, Spine-Only `AppointNomineeUseCase` (`AppointNomineeSchema` + idempotency + `GM_LRE`), Atomic `PublishEmploymentApplicationUseCase` (`EMPLOYMENT_FROZEN`), & Hardened `appoint`, `publish`, `PATCH [id]` (BR-29/bio lock from `UNIT_VERIFICATION` onwards), `apply`, and `citizen/employment/apply` Routes
- [ ] `16-07-PLAN.md` (Wave 4) — Frontend UI Alignment (`EmploymentView`, `EmploymentWizardView`, `NominationView`, `NomineePoolDetailView`, `PoolHeaderSection`, `PoolProgressBar`, `StateBadge`: Part B2 stepper, Unit advisory `PROPOSAL_DRAFTED` form w/o `joining_date`, HQ `GM_LRE` Appoint modal w/ `{post_title, unit_cd, joining_date}` prefilled w/o `'UNIT-01'`, `9-Gate`, `poss_status === 'TAKEN'`, `DEC-62` semantic tokens) & Trilingual `en`/`hi`/`bn` Translations
- [ ] `16-08-PLAN.md` (Wave 4) — Reconciliation Job & Script (`employmentReconciliation`), Full Phase 16 Acceptance & Part-F Static Test Suite (`tests/unit/employment/`), `docs/employment.md`, `.agent-memory/business-rules.md` + `DEC-63`, & Schema Memory Regeneration (`schema-memory-fresh.test.ts` + `tsc --noEmit`)

---

### Phase 17: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Safe Cleanup
**Status:** 🚧 In Progress (`17-01` & `17-02` executed on disk, `M117`/`M118` pending manual DB review; Production-Readiness Slice Waves 3–5 Ready: `17-03`–`17-03C`; `17-04` Deferred Post-Production Wave 6)
**Goal:** Deliver the complete Production-Readiness M2 Slice: preserve the 18-state `LAND_SCHEDULE_DP` workflow for Mode 6 (Direct Purchase) while eliminating `assignedRole`/outbound role deadlocks (`D6`), raw role string literals (`D7`), `WORKFLOW_STAGE` self-loop bloat, `milestone.config.ts` vs `M59` DB splits (`D9`), fail-open `deedVerified` & metadata trust bypasses (`D4`), spoofable `autoProgressable` / `meta` flags (`D5`), un-gated payment/mutation transitions & M8 `PAYMENT_READY` convergence (`D2`), missing `PUBLISH` `requiredMilestone` declarations (`D3`), and 5 duplicated statutory claims-state registries (`D8`), alongside the 4 verified live vesting/freeze/`FORM_VII`/RBAC fixes (Fix 1 `ProposalMilestoneProgressionService` canonical/legacy matching & M4/M7 `autoProgressable`, Fix 2 `chk_sf_event`-valid freeze triggers `'S9_NOTIFIED'`/`'S19_NOTIFIED'`/`'DEED_EXECUTED'`, Fix 3 atomic CBA `GAZETTE_S11_PUBLISHED` & RFCTLARR `SEC19_PUBLISHED` plot/share release via `ReleasePlotsToM3UseCase` + `notification_publication` + DP claim-first replacing `employment_nominee_pool_contribution`, Fix 4 `FORM_VII` `DRAFTING` signature lookup & `ROLE_NAMES`/tier UI cleanup) plus safe zero-caller workflow dead-code removal, leaving `17-04` Modes 3/4/5 separation deferred post-production.
**Depends on:** Phase 16 (Employment Module M9/M10 Production-Readiness Remediation), Phase 11 (Land Acquisition & Claims Parity)
**Plans:**
- [x] `17-01-PLAN.md` (Wave 1, manual SQL `M117`) — D6, D7, D9, Flow Hygiene & Fix 1: fix `DOCKET_ISSUED`/`NEGOTIATION_IN_PROGRESS`/`COMPENSATION_PENDING` `assignedRole` (`AREA_LAND_OFFICER`), replace `'Area Land Cell Member'` (`ROLE_NAMES.AREA_LAND_CELL_MEMBER`), fix `(18 states)` comments & scope `REQUEST_REVIEW` self-loops on DP/RFCTLARR, partition `milestone.config.ts` + `milestone_definition.seed.ts` onto `LAND_SCHEDULE_DP`/`_CBA`/`_RFCTLARR`, align `EdxOutcomeGuard` + `ManualMilestoneService` + `payroll.guards.deedExecuted` (`DP_DEED_EXECUTED`/`RFT_S19_NOTIFIED`), update `ProposalMilestoneProgressionService.ts:169–199` (Fix 1: match `SECTION_9_NOTIFICATION`/`SECTION_9_NOTIFIED`, `SECTION_11_NOTIFICATION`/`SECTION_11_NOTIFIED`, `RFT_S19_NOTIFIED`/`SEC_19_NOTIFIED`, `DP_DEED_EXECUTED`/`DEED_EXECUTED` while preserving M4/M7 `autoProgressable`), and author manual SQL `M117_dp_milestone_alignment_and_deps.sql` (`M116` already used by PAF checklist rules)
- [x] `17-02-PLAN.md` (Wave 2, manual SQL `M118`) — D2–D5 Hardening + Fix 2, Fix 3 & Fix 4 Server: fail-closed `deedVerified` (zero `ctx.meta.deed_reg_no`), Fix 4 `FORM_VII` `DRAFTING` signature lookup (`landAcquisition.guards.ts:328, 457`), remove duplicate deed check in `AdvanceLandAcquisitionWorkflowUseCase`, atomic `deed_reg_no` DB persistence in `ManualMilestoneService`, remove `autoProgressable: true` on `EXECUTE_DEED`, block HTTP `meta.autoProgressed`/`bypassGuards` spoofing on `/api/workflow/spine/route` + `engine.ts`, Fix 2 valid `chk_sf_event` triggers (`'S9_NOTIFIED'`, `'S19_NOTIFIED'`, `'DEED_EXECUTED'`) in `FreezeAcquisitionBaselineUseCase` & `SatelliteFreezeService`, Fix 3 atomic vesting plot/share release (`GAZETTE_S11_PUBLISHED` & `SEC19_PUBLISHED` -> `acq_status = 'PUBLISHED'`, `ReleasePlotsToM3UseCase`, `claims.notification_publication`, `PLOTS_RELEASED_TO_M3`, DP claim-first at `DEED_EXECUTED`, terminal `PUBLISHED` idempotent, replacing `employment_nominee_pool_contribution` writes in `OpenClaimsWindowUseCase`), gate `FORWARD_PAYMENT`/`APPLY_MUTATION` & `PUBLISH` edges, align `ConvergenceService` (`PAYMENT_READY`), and author manual SQL `M118_convergence_dp_payment_ready.sql`
- [ ] `17-03-PLAN.md` (Wave 3) — D8 Claims SSoT, Fix 4 UI Role/Tier Cleanup & Phase 17 Regression Suite: consolidate all 5 claims-state copies into `src/core/config/claims.config.ts` (`GAZETTE_S11_PUBLISHED` onward for CBA vesting, `M3_CLAIMS_TRIGGER_ROLES`), fix `TriggerM3ClaimsUseCase` valid DB/freeze columns, complete Fix 4 UI cleanup across `ProposalHeaderBar.tsx`, `AcquisitionDetail.tsx` (remove duplicate `canTriggerM3`), and `AcquisitionDetailTabs.tsx:49` (`mapUserRole` canonical tier resolution), align `m2-to-m3-handoff.test.ts` (`DP_MUTATION_COMPLETE` + atomic vesting release), `milestone-overhaul-phase2.test.ts`, and `SatelliteFreezeService.test.ts`, and build `tests/unit/workflow/dp-mode6-hardening.test.ts` (D2–D9 + Fixes 1–4)
- [ ] `17-03B-PLAN.md` (Wave 4) — Safe Zero-Caller Workflow Core Dead-Code & Phase-Alias Cleanup: delete `RoutingResolverRegistry.ts`, `WorkflowReactionService.ts`, `ChecklistTaskSpawnerService.ts`, `ProcessInstanceService.ts`, `WorkflowActionHistoryService.ts`, trim `src/core/workflow/index.ts` & 5 zero-caller `*_PHASE` constants in `workflow-stages.ts` (explicitly preserving `POOLING`/`THRESHOLD_MET`, `STEP_GROUPS_CONFIG`, `WORKFLOW_STATE_TO_DOC_PHASE`, `PrismaWorkflowTaskRepository`, `StepTrackingService`, `EntityPrerequisiteRegistry`), and clean mocks/imports across 6 unit tests
- [ ] `17-03C-PLAN.md` (Wave 5) — Legacy Spine Wrapper Removal, Docs & `.agent-memory/` Sync: delete `AdvanceLandAcquisitionWorkflowUseCase.ts`, migrate `spine-endpoints.test.ts` (C19) & `land-acquisition-spine.test.ts` directly to `WorkflowSpineEngine` + `landAcquisitionPlugins`, synchronize `docs/land-acquisition.md` + `docs/m2.md` (with manual DB remediation note) + `.agent-memory/` (`DEC-64`, `BR-67`, `BR-68`), verify `schema-memory-fresh.test.ts` + full test suite + `tsc --noEmit`
- [ ] `17-04-PLAN.md` (Wave 6 — **[DEFERRED POST-PRODUCTION — SCOPE-GATED]**, manual SQL `M119`) — D10 Separate Modes 3, 4, and 5 (`GOVT_TRANSFER`, `LEASE_GOVT`, `FOREST_DIVERSION`) from `LAND_SCHEDULE_DP`: deferred post-production unless explicitly unlocked after `17-03C` (`M119_separate_govt_forest_acq_modes.sql`)

---

### Phase 18: Generic Core Workflow Spine & Plugin SPI Refactoring
**Status:** 📋 Planned (Waves 1–8 Ready; `18-01`–`18-09`)
**Goal:** Refactor the workflow spine engine, core workflow services, checklist/section/EDX subsystems, `/api/workflow/*` routes, and shared workflow UI components into a strictly generic, domain-agnostic engine driven exclusively by `WorkflowModulePlugin` SPI and `FlowDefinition` metadata, restoring flow-driven terminal `REJECT`, fixing `pendingItems` / `DRAFTING` terminal / `actorRole` / `DEC-62` defects, and proving zero-core-edit onboarding with a synthetic plugin E2E suite.
**Depends on:** Phase 17 (`17-01`–`17-04` shared-file hardening invariants preserved via cross-notes across `18-01`, `18-02`, `18-04`, `18-05`, `18-07`)
**Plans:**
- [ ] `18-01-PLAN.md` (Wave 1, Dim 1) — Core Spine SPI Contract & Engine/Use-Case Genericization (`types.ts` zero-Prisma SPI + `StateCapabilities` & `resolveStateCapabilities`, `guards.ts` `resolveGuardFn`, `registry.ts` dynamic lookup/aliases/permissions, `engine.ts` namespaced guards + terminal `REJECT` claim release + `assertEntityNotTerminal` & `assertStateCapability`, `CheckReadinessUseCase`, `GetAvailableRoutesUseCase`, `GetInboxUseCase`, `GetWorkflowHistoryUseCase` `actorRole` & `entity_type` scoping fixes, `workflow.di.ts`)
- [ ] `18-02-PLAN.md` (Wave 2, Dim 2A) — Migrate Core Domain Plugins & Relocate Guards (`land-acquisition`, `employment`, `payrolls`: full `WorkflowModulePlugin` SPI + declarative `StateCapabilities` locking post-drafting entity CRUD while preserving milestones/checklists/signing + `onMilestoneRecorded` M2 progression preserving Phase 17 `DP_DEED_EXECUTED`/`deedVerified`, relocate cross-colliery & payroll anti-duplication guards, annotate flow `checklistStage`/`uiVariant`/`multiTarget`/`entityTypeAliases`)
- [ ] `18-03-PLAN.md` (Wave 3, Dim 2B) — Migrate Remaining 6 Module Plugins (`rnr-payrolls`, `paf`, `possession`, `claims`, `disbursement`, `project-master`), annotate `StateCapabilities` (keeping `DRAFT`/`INTAKE` editable while protecting entity CRUD post-submission) & `possession.flow.ts` `phase_category: 'EXCEPTION'` + `branchAnchorState`, strip all module guard wrappers from core `guards.ts`, and wire `MODULE_PLUGINS` + `FLOWS` in `workflow.di.ts`
- [ ] `18-04-PLAN.md` (Wave 4, Dim 3A) — Decouple Core Workflow Services (`TransitionRouter`, `WorkflowHeaderService` w/ `capabilities: StateCapabilities` + `DEC-62` tokens + read-only GET, `WorkflowRepairService`, `AssignmentService`, `resolveCurrentState`, `snapshot.types.ts`, `WorkflowSnapshotQueryService` w/ `capabilities` + `RoleHierarchyResolver` + `pendingItems`, `WorkflowFallbackSnapshotService` w/ `capabilities` + `DRAFTING` terminal fix, `ManualMilestoneService` delegating terminal checks to `assertEntityNotTerminal`, `ProposalMilestoneProgressionService`, `WorkflowReturnInvalidationService`)
- [ ] `18-05-PLAN.md` (Wave 5, Dim 3B) — Decouple & Harden Workflow Mutation, Preview & Snapshot API Routes (`rbac.config.ts` `OFFLINE_APEX_ROLES`, `_lib/workflowApiAuth.ts`, `route-preview` w/ `intent=reject`, `transition` w/ `REJECT`, `snapshot`, `spine/route` preserving `17-02` anti-spoof, `spine/claim`, `routing-action/[id]` & `re-execute`)
- [ ] `18-06-PLAN.md` (Wave 6, Dim 3C) — Decouple Workflow Read & Metadata API Routes (`header-summary` & `states` exposing `capabilities: resolveStateCapabilities(stateDef)` + `phase_category`/`branch_anchor_state`, `inbox`, new authenticated `GET /api/workflow/config`, `spine/inbox`, `spine/readiness` w/ `pendingItems`, `spine/history`, `spine/process`, `routing-history`)
- [ ] `18-07-PLAN.md` (Wave 6, Dim 4A) — Decouple Checklist Engine, `SectionRegistry`, `EdxOutcomeGuard` (preserving `17-01` `DP_DEED_EXECUTED` / `RFT_S19_NOTIFIED`) & `SealDossierUseCase` via Flow/Plugin Mappings & `core.di.ts`
- [ ] `18-08-PLAN.md` (Wave 7, Dim 4B) — Generic Workflow UI, `useWorkflowCapabilities`, Terminal Locking & Flow-Driven `REJECT` (`workflow-action.schema.ts`, `workflow-action.utils.ts`, `GenericWorkflowHeroHeader` & `GenericWorkflowActionCenter` hiding action buttons on `isTerminal === true`, `GenericWorkflowWorkspace` propagating `readonly`, `UnifiedRoutingActionDialog`, `useWorkflowStates`, `StageProgressLine`, `UnifiedWorkflowTimeline`, `WorkflowInboxView` fed by `/api/workflow/config`, `translations.seed.ts` & `translations.bn.ts`)
- [ ] `18-09-PLAN.md` (Wave 8, Dim 5) — Zero-Core-Edit Synthetic Plugin E2E Proof (`synthetic-plugin-zero-core-edit.test.ts` testing `resolveStateCapabilities`, `assertEntityNotTerminal`, `assertStateCapability`, `capabilities` responses, and terminal UI button hiding), Full Workflow/Employment Vitest & `tsc --noEmit` Verification, `docs/workflow.md` & `.agent-memory/` (`decisions.md`, `business-rules.md`, `schema-memory-fresh.test.ts`) Sync

---

### Phase 19: Citizen Employment Application & Dynamic Signed Document Checklist Workflow + Dead Code Cleanup
**Status:** 📋 Planned (Waves 1–4 Ready; `19-01`–`19-05`, 0/5 executed)
**Goal:** Deliver the complete two-phase Citizen Employment Application & Dynamic 19-Document Checklist workflow: centralize all dropdowns and 19 statutory/conditional document configs (`employment.config.ts`, `employment-documents.config.ts`), harden `employment-application.schema.ts` with conditional driver flags & `phase_1_document_ids`, implement `EmploymentDocumentChecklistService` backed by `PrismaCitizenRepository` projections, link Phase 1 identity attachments atomically, replace auto-advance on upload with independent upload/replace/delete + printable Form-V/Form-VI PDFs + upload-only scan slots (including `STANDARD_ATTESTATION` & `NOMINEE_INDEMNITY_BOND`) + explicit `POST /api/citizen/employment/final-submit` gated by `allRequiredDocumentsUploaded`, add trilingual (`en`/`hi`/`bn`) seeds, modernize the Phase 1 Wizard & Phase 2 Checklist UI (`WizardShell`, `CasteSelect`, `CitizenFileUploader`, `NomineeSignedDocumentsSection`), safely remove dead legacy employment apply/pool code, and synchronize docs + `.agent-memory/business-rules.md`.
**Depends on:** Phase 16 (Employment Module M9/M10 Production-Readiness Remediation), Phase 18 (Generic Core Workflow Spine & Plugin SPI Refactoring)
**Plans:**
- [ ] `19-01-PLAN.md` (Wave 1) — Config, Dropdowns, Validation Schema & Dynamic 19-Doc Requirement Service (`employment.config.ts`, `employment-documents.config.ts` w/ `FORM_V`/`FORM_VI` `PRINT_SIGN_UPLOAD` and `STANDARD_ATTESTATION`/`NOMINEE_INDEMNITY_BOND` `UPLOAD_ONLY`, `CitizenFileUploader.tsx` `/download` fix, `employment-application.schema.ts` `.strict()` + conditional drivers + `phase_1_document_ids`, `ICitizenRepository` / `PrismaCitizenRepository` context projection, `EmploymentDocumentChecklistService` + unit tests)
- [ ] `19-02-PLAN.md` (Wave 2) — Phase 1 Apply Backend, Dynamic Upload/Delete APIs & `allRequiredDocumentsUploaded` Guard (`ApplyEmploymentUseCase` Phase 1 `file_attachment` linking, `apply/route.ts`, `CitizenCapabilitiesService` checklist summary, `upload-signed/route.ts` `GET`/`POST`/`DELETE` checklist hydration + scan uploads w/ zero auto-transition, new `final-submit/route.ts`, `allRequiredDocumentsUploaded` guard in `employment.guards.ts` & `employment.flow.ts`, updated route/guard tests)
- [ ] `19-03-PLAN.md` (Wave 2) — Localization Seeds (`en`, `hi`, `bn`) for Dropdowns, 19 Document Slots, Stepper Copy & Validation Keys (`prisma/seed/translations.seed.ts`, `prisma/seed/translations.bn.ts` w/ zero Devanagari + DB seed/parity verification)
- [ ] `19-04-PLAN.md` (Wave 3) — Reusable Citizen Step-by-Step Phase 1 Wizard & Dedicated Phase 2 Upload Checklist UI (`NomineeApplicationWizardView.tsx` w/ `WizardShell`/`CasteSelect`/`MineSelect`/`DatePicker`/`CitizenFileUploader`/conditionals, new `NomineeSignedDocumentsSection.tsx` w/ progress + `FORM_V`/`FORM_VI`-only printable PDFs + upload-only Attestation/Indemnity scan slots + delete + Final Submission gate, simplified `NomineeDocumentCenterModal.tsx`, unified `NomineeDashboardView.tsx` & `NomineeSubmissionSuccessDialog.tsx`, `CitizenEmploymentTwoPhaseFlow.test.tsx`)
- [ ] `19-05-PLAN.md` (Wave 4) — Dead/Unused Code Removal, Documentation & Full Verification (delete `EmploymentWizardView.tsx`, `/api/employment/apply`, `NomineeApplicationWizardModal.tsx`, `RegisterNomineePoolUseCase.ts` + alias, `VerifyNomineePoolUseCase.ts`, `/api/nominees/*`; clean `core.di.ts` & impacted unit tests; update `docs/employment.md`, `docs/usermanual/M09_Employment_Management.md`, `.agent-memory/business-rules.md`; run `tsc --noEmit` + Vitest suites + `schema-memory-fresh.test.ts`)

---

### Phase 20: `FORM_A` Resolver, Batched Query, Template, Signature & Additional Info Config Rectification
**Status:** ✅ Complete
**Goal:** Rectify `FORM_A` end-to-end across `FormAResolver`, `PrismaDocumentQueryService` batched queries, `Form-A-Template.docx` XML tags, `public.document_template` / `public.document_template_signature` metadata, and `public.document_template_field` user-supplied additional info fields (`FatherName`, `NomineeFatherName`, `NominationReason`, `NomineePanNo`), while wiring DI and PII audit logging in `/api/claims/nomination-form-a/download`.
**Depends on:** Phase 19 (Citizen Employment Application & Dynamic Signed Document Checklist Workflow)
**Plans:**
- [x] `20-01-PLAN.md` (Wave 1) — Repository & Optimized Batch Query + `FormAResolver` Rectification (`IDocumentQueryService.getFormAContext`, zero N+1 `$queryRawUnsafe`, zero `public.nominee_pool WHERE id = $1`, zero phantom column reads, config-driven ownership/acquisition labels in `document-engine.config.ts`, `LandLoserName` casing fix, DI wiring in `ResolverRegistry.ts` & `download/route.ts`, `Container.auditService` PII logging, unit tests)
- [x] `20-02-PLAN.md` (Wave 2, manual SQL `M120`) — `FORM_A` Template (`Form-A-Template.docx`), Signature Config & Additional Info (`document_template_field`) Config (close `{#Plots}...{/Plots}` & fix `/{OwnershipReference}`, align `{LandClerkSignature}`/`{SurveyorSignature}`/`{ManagerSignature}`, rectify `FORM_A` `module_code` -> `MODULE_CODES.EMPLOYMENT_APP`, add `FatherName`/`NomineeFatherName`/`NominationReason`/`NomineePanNo` `document_template_field` seeds + `M120_rectify_form_a_template_and_fields.sql` + `en`/`hi`/`bn` i18n keys, `dynamic-form.schema.ts` & `FormATemplateAndFields.test.ts`)

---

### Phase 21: `FORM_B` Resolver, Batched Query, Template, Signature & Additional Info Config Rectification
**Status:** 📋 Planned (Waves 1–2 Ready; `21-01`–`21-02`, 0/2 executed)
**Goal:** Rectify `FORM_B` end-to-end across `FormBResolver`, `PrismaDocumentQueryService` batched queries (`getFormBContext`), `Form-B-Template.docx` XML tags & `{#Plots}...{/Plots}` loop, `public.document_template` / `public.document_template_signature` metadata, and `public.document_template_field` user-editable/additional-info fields (`PackageDealReference`, `RelaxationReference`, `ObjectionStatus`, `WorkingAreaStatus`, `PreviousAcquisitionStatus`, `ErstwhileManagementStatus`, `NationalizationDamageStatus`, `StateGovernmentLandStatus`, `MutationStatus`, `LandInventoryStatus`).
**Depends on:** Phase 20 (`FORM_A` Resolver, Batched Query, Template, Signature & Additional Info Config Rectification)
**Plans:**
- [ ] `21-01-PLAN.md` (Wave 1) — Repository & Optimized Batch Query + `FormBResolver` Rectification (`FORM_B_CONFIG` with `ACQ_MODE_ID` in `document-engine.config.ts`, batched `IDocumentQueryService.getFormBContext` across 15 tables using real schema columns, DI-injected `FormBResolver` wired via `ResolverRegistry` & `document-engine.di.ts`, all 36 `Form-B-Template.docx` keys + `Plots` loop, `* 1000` epoch fix, `context.form_data` overrides, zero fabricated `'101'`/`new Date()` fallbacks, updated `FormB_C_D_VIII_Resolvers.test.ts` & new `FormBResolver.test.ts`)
- [ ] `21-02-PLAN.md` (Wave 2, manual SQL `M121`) — `Form-B-Template.docx`, Signature Config & Additional Info (`document_template_field`) Config (`{#Plots}...{/Plots}` + `{PlotTotalPossessedArea}` in Table 0 Row 3, remove stray `'Collection'` text, fix `'Weather'` -> `'Whether'`, align `{LandClerkSignature}`/`{SurveyorSignature}`/`{ManagerSignature}`/`{AgentSignature}`, rectify `FORM_B` `document_template` metadata, add `form_b.sign.land_clerk` + 4-row signature seed + `M121_rectify_form_b_template_and_fields.sql` removing duplicate `workflow_state = NULL` rows, 10 `document_template_field` seeds + `en`/`hi`/`bn` i18n keys, `FormBTemplateAndFields.test.ts`)

---

### Phase 22: `FORM_C` Resolver, Batched Query, Template, `generator.ts`, Signature & Additional Info Config Rectification
**Status:** 📋 Planned (Waves 1–2 Ready; `22-01`–`22-02`, 0/2 executed)
**Goal:** Rectify `FORM_C` end-to-end across `FormCResolver`, `PrismaDocumentQueryService` batched queries (`getFormCContext`), `Form-C-Template.docx` XML tags & signature placeholder, `src/lib/engines/docx/generator.ts` `{VoterCardNo}` handling, `public.document_template` / `public.document_template_signature` metadata, and `public.document_template_field` user-supplied/personnel verification fields (`NomineeFatherName`, `AadhaarNo`, `TechnicalQualification`, `IsPhysicallyChallenged`, `DisabilityDetails`, `MedicalCertificatePageNo`, `BelongsToECLFamily`, `ECLEmployeeName`, `PostingPlace`, `EmployeeDesignation`, `EmployeeUMNo`, `GenealogyVerified`, `RelationshipVerified`, `VerifiedNominator`).
**Depends on:** Phase 21 (`FORM_B` Resolver, Batched Query, Template, Signature & Additional Info Config Rectification)
**Plans:**
- [ ] `22-01-PLAN.md` (Wave 1) — Repository & Optimized Batch Query + `FormCResolver` Rectification (`FORM_C_DEFAULTS`/`FORM_C_CONFIG` in `document-engine.config.ts`, batched `IDocumentQueryService.getFormCContext` across 12 tables using real schema columns, DI-injected `FormCResolver` wired via `ResolverRegistry` & `document-engine.di.ts`, all 28 exact `Form-C-Template.docx` keys, `context.form_data` overrides, zero hardcoded `'Male'`/`'Hindu'`/`'Matriculation'`/`'Son'`/`'Yes'` or synthetic `'55'`/`'26'`/`'2.0000'`/`new Date()` fallbacks, updated `FormB_C_D_VIII_Resolvers.test.ts` & new `FormCResolver.test.ts`)
- [ ] `22-02-PLAN.md` (Wave 2, manual SQL `M122`) — `Form-C-Template.docx`, `generator.ts`, Signature Config & Additional Info (`document_template_field`) Config (clean `{EducationalQualification}` run, `{AreaPersonnelOfficerName}` -> `{AreaPersonnelManagerSignature}`, fix `generator.ts` `{VoterCardNo}` -> `{VoterNo}` global rewrite for `Form-C-Template.docx` & `Form-A-Template.docx`, rectify `FORM_C` `document_template` metadata, clean duplicate `workflow_state IS NULL` signature rows in `M122_rectify_form_c_template_and_fields.sql`, 14 `document_template_field` seeds + `en`/`hi`/`bn` i18n keys, `FormCTemplateAndFields.test.ts`)

---

### Phase 23: `FORM_D` Resolver, Batched Query, Template, Signature & Additional Info Config Rectification
**Status:** 📋 Planned (Waves 1–2 Ready; `23-01`–`23-02`, 0/2 executed)
**Goal:** Rectify `FORM_D` end-to-end across `FormDCompensationRegisterResolver`, `PrismaDocumentQueryService` batched queries (`getFormDContext`), `Form-D-Template.docx` XML tags & 5 signature placeholders, `public.document_template` / `public.document_template_signature` metadata, and `public.document_template_field` R&R / additional disbursement override fields (`SubsistenceGrantAmount`, `SubsistenceGrantPaymentDate`, `TransportationCostAmount`, `TransportationCostPaymentDate`, `CattleShedGrantAmount`, `CattleShedGrantPaymentDate`, `ArtisanGrantAmount`, `ArtisanGrantPaymentDate`, `OtherPaymentDetails`, `OtherPaymentAmount`, `OtherPaymentDate`).
**Depends on:** Phase 22 (`FORM_C` Resolver, Batched Query, Template, `generator.ts`, Signature & Additional Info Config Rectification)
**Plans:**
- [ ] `23-01-PLAN.md` (Wave 1) — Repository & Optimized Batch Query + `FormDCompensationRegisterResolver` Rectification (`FORM_D_DEFAULTS`/`FORM_D_CONFIG` in `document-engine.config.ts`, batched `IDocumentQueryService.getFormDContext` across 14+ tables with `isValidUuid` guards and real schema columns, DI-injected `FormDCompensationRegisterResolver` wired via `ResolverRegistry` & `document-engine.di.ts` exporting `formDResolver`, all 25 exact `Form-D-Template.docx` keys + 5 signature keys, `context.form_data` overrides, shared `formatDOB`/`formatINR`/`formatFixedNumber`/`maskPan`/`maskBankAccount` replacing local `formatDDMMYYYY()`, zero hardcoded `'500000'`/`'1000000'`/`'Colliery Mouza'`/`'101'`/`'2.0000'`/`'State Bank of India'`/`'9876'`/`'SBIN0001234'`/`new Date()` fallbacks, updated `FormB_C_D_VIII_Resolvers.test.ts` & new `FormDResolver.test.ts`)
- [ ] `23-02-PLAN.md` (Wave 2, manual SQL `M123`) — `Form-D-Template.docx`, Signature Config & Additional Info (`document_template_field`) Config (add 5 signature placeholders `{SurveyorSignature}`, `{ManagerSignature}`, `{AgentSignature}`, `{AreaLandOfficerSignature}`, `{AreaFinanceManagerSignature}` & clean 25 existing tags, rectify `FORM_D` `document_template` metadata with `MODULE_CODES.COMPENSATION_PAYROLL`, align `document_template_signature` with `WORKFLOW_STAGE` constants & remove duplicate `workflow_state IS NULL` rows in `M123_rectify_form_d_template_and_fields.sql`, 11 `document_template_field` seeds + `en`/`hi`/`bn` i18n keys, `FormDTemplateAndFields.test.ts`)

---

### Phase 24: `FORM_X` Resolver, Batched Query, Template, Signature & Additional Info Config Rectification
**Status:** 📋 Planned (Waves 1–2 Ready; `24-01`–`24-02`, 0/2 executed)
**Goal:** Rectify `FORM_X` end-to-end across `FormXResolver`, `PrismaDocumentQueryService` batched queries (`getFormXContext`), `Form-X-Template.docx` XML tags & 7 signature placeholders, `public.document_template` / `public.document_template_signature` metadata, and `public.document_template_field` user-editable override fields (`ApprovalReference`, `ApprovalDate`, `EmploymentsAlreadyOffered`, `CurrentEmploymentSerialNo`, `Remarks`).
**Depends on:** Phase 23 (`FORM_D` Resolver, Batched Query, Template, Signature & Additional Info Config Rectification)
**Plans:**
- [ ] `24-01-PLAN.md` (Wave 1) — Repository & Optimized Batch Query + `FormXResolver` Rectification (`FORM_X_DEFAULTS`/`FORM_X_CONFIG` in `document-engine.config.ts`, batched `IDocumentQueryService.getFormXContext` across `employment.application`, `employment.nominee_pool`, `master.project`, `master.proj_aprv`, `master.mine`, `master.area`, `acquisition.acq_proposal`, and `disbursement.entitlement_ledger` with `UUID_PATTERN` guards and real schema columns, DI-injected `FormXResolver` wired via `ResolverRegistry` & `document-engine.di.ts` exporting `formXResolver`, all 13 exact `Form-X-Template.docx` data keys + 7 signature keys, `context.form_data` overrides, shared `formatDOB`/`formatFixedNumber` replacing local `formatDDMMYYYY()`, zero hardcoded `'Area Name'`/`'0'`/`new Date()` fallbacks, `FormXResolver.test.ts`)
- [ ] `24-02-PLAN.md` (Wave 2, manual SQL `M124`) — `Form-X-Template.docx`, Signature Config & Additional Info (`document_template_field`) Config (align `{SurveyOfficerSignature}` -> `{SurveyorSignature}` and `{AreaPMSignature}` -> `{AreaPersonnelManagerSignature}` while keeping all 20 clean single-run XML tags including `{AMPCDESignature}`, rectify `FORM_X` `document_template` metadata with `MODULE_CODES.EMPLOYMENT_APP`, add `form_x.sign.am_pcde` in `role.seed.ts` & align all 7 `document_template_signature` rows with `WORKFLOW_STAGE` constants + remove 6 duplicate `workflow_state IS NULL` rows in `M124_rectify_form_x_template_and_fields.sql`, 5 `document_template_field` seeds + `en`/`hi`/`bn` i18n keys, `FormXTemplateAndFields.test.ts`)

---

## Progress Summary

| Phase | Status | Plans | Complete |
|-------|--------|-------|----------|
| 1 | ✅ | 3/3 | 100% |
| 2 | ✅ | 3/3 | 100% |
| 3 | ✅ | 3/3 | 100% |
| 4 | ✅ | 2/2 | 100% |
| 5 | ✅ | 2/2 | 100% |
| 6 | ✅ | 5/5 | 100% |
| 7 | ✅ | 6/6 | 100% |
| 8 | ✅ | 5/5 | 100% |
| 9 | ✅ | 8/8 | 100% |
| 10 | ✅ | 4/4 | 100% |
| 11 | ✅ | 3/3 | 100% |
| 12 | ✅ | 4/4 | 100% |
| 13 | ✅ | 4/4 | 100% |
| 14 | 🚧 | 9/10 | 90% |
| 15 | ✅ | 5/5 | 100% |
| 16 | 🚧 | 2/8 | 25% |
| 17 | 🚧 | 1/6 | 17% |
| 18 | 📋 | 0/9 | 0% |
| 19 | 📋 | 0/5 | 0% |
| 20 | ✅ | 2/2 | 100% |
| 21 | 📋 | 0/2 | 0% |
| 22 | 📋 | 0/2 | 0% |
| 23 | 📋 | 0/2 | 0% |
| 24 | 📋 | 0/2 | 0% |
