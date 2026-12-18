---
updated: 2026-12-18T04:20:00Z
---

# Project State

## Current Position

**Milestone:** form-xiv-publication-freeze-hardening (Phase 17 Production-Readiness Slice committed on `biswajit`; Phase 20 Complete & Verified)
**Phase:** 20 Complete (`20-01`–`20-04` executed & verified in `20-VERIFICATION.md`, `4/4` Complete; Phase 17 Production-Readiness Slice `17-01`–`17-03C` complete & committed on `biswajit` with `17-04` deferred post-production; Phase 18 `18-01`–`18-09` Planned; Phase 19 `19-01`–`19-05` Planned, 0/5 executed)
**Status:** Phase 20 Complete (`4/4` plans verified on disk: `npx tsc --noEmit` exit `0`, 14/14 Vitest files / `161 passed | 1 skipped (162)`; `db/migrations/M119_align_form_xiv_template_and_signatures.sql`, `prisma/seed/translations.seed.ts` / `translations.bn.ts`, and `db/migrations/M117`/`M118` await manual DB application outside the sandbox)
**Plan:** `20-04` & `20-VERIFICATION.md` complete (`20-01`–`20-04` verified on disk; Phase 17 `17-01`–`17-03C` committed & pushed on `biswajit` in `10134bce`, follow-up `cc8f336e`).

## Last Action

Verified and completed **Phase 20 (`FORM_XIV Synopsis Resolver Fix, docx-engine Auto-Generation, 21-Day Timer & Proposal Freeze Lock`, `20-01`–`20-04`)** with [20-VERIFICATION.md](file:///d:/coalrrnextjs/.gsd/phases/20/20-VERIFICATION.md) (`22/22` must-haves verified on disk; `npx tsc --noEmit` exit `0`; consolidated 14 Vitest suites: `14/14` files passed, `161 passed | 1 DB-gated skipped`). Note: `db/migrations/M119_align_form_xiv_template_and_signatures.sql` + `translations` seed (`translations.seed.ts` / `translations.bn.ts`) + `db/migrations/M119` await manual DB application outside the sandbox before git commit/push:
- `20-01` (Wave 1): Rewrote `FormXIVResolver` to resolve all 20 real placeholders from `employment.application`, `nominee_pool`, `share_register`, `plot_schedule`, `acq_proposal`, and `land_owner` (plus `VoterNo` and batch-fetched plot/proposal data), cleaned split `{AcquisitionMode}` XML runs in `Form-XIV-Template.docx`, aligned `document_template.seed.ts` + `document_template_signature.seed.ts` (preserving `HQ_VETTING`), authored manual SQL `db/migrations/M119_align_form_xiv_template_and_signatures.sql`, and updated `FormXIVResolver.test.ts` + `StatutoryResolversPhase3.test.ts`.
- `20-02` (Wave 2): Added `WorkflowModulePlugin.resolveFreezeWindow` SPI (`types.ts`), `IWorkflowFreezeRepository` / `PrismaWorkflowFreezeRepository` / `WorkflowFreezeService`, closed `WorkflowSpineEngine.route()` publish bypass in `handleEmploymentTransition` with idempotent `WEBSITE_PUBLICATION` freeze + `publication_expires_ts` + `EMPLOYMENT_NOTICE_PUBLISHED` + idempotent `FORM_XIV` `docx-engine` auto-generation, aligned single-tx `PublishEmploymentApplicationUseCase.ts`, wired `workflow.di.ts` + `employment.di.ts`, enforced freeze lock on `WorkflowSpineEngine` (`route`/`claim`/`releaseClaim`) with post-expiry `APPOINT` auto-clear, exposed `freezeStatus` in `WorkflowHeaderService`, hardened `noticeWindowCleared` / `CheckApplicationGatesUseCase` Gate 4 / `employmentPublicationSweep.job.ts` with `nowEpoch()` and `capa_status` grievance guard, and updated `PublishEmploymentApplication.test.ts`.
- `20-03` (Wave 3): Enforced freeze lock across `UpdateChecklistSubmissionUseCase.ts`, `SaveDocumentFormUseCase.ts`, `SignDocumentUseCase.ts`, `GenerateDocumentInstanceUseCase.ts`, `/api/document-engine/*` (403 mapping), `/api/milestones/[entityType]/[entityId]` (`POST`/`PATCH`/`DELETE`), `/api/employment/[id]/medical-board` (`PATCH`), and `/api/employment/[id]` (`PATCH`); added frozen read-only passthrough in `StartDocumentWorkspaceUseCase.ts`; exposed batched `freezeStatus`, `form_xiv_pdf_file_id`, and `form_xiv_instance_id` on `/api/employment/[id]` `GET` and `/api/employment` `GET`; and added `freeze-lock-enforcement.test.ts`.
- `20-04` (Wave 4): Added `readOnly` + `readOnlyReason` mode to `DocumentWorkspaceModal.tsx`, built `PublicationFreezeCountdownBanner.tsx` (21-day live countdown + Form-XIV workspace preview + `/api/files/[fileId]/download?format=pdf`), propagated freeze locks and `readonly` across `GenericWorkflowActionCenter.tsx` (hiding unsupported `Review`), `EmploymentView.tsx`, `MedicalBoardPanel.tsx`, `GenericChecklistWorkspace.tsx`, and `ManualMilestonePanel.tsx`, added trilingual (`en`/`hi`/`bn`) seeds in `translations.seed.ts` + `translations.bn.ts`, updated `docs/employment.md`, and added `PublicationFreezeBanner.test.tsx` + `DocumentWorkspaceModal.test.tsx`.

Prior action completed, verified, and pushed **Phase 17 Production-Readiness Slice (`17-01`–`17-03C`)** on branch `biswajit` (19 suites / 250 passed, 1 skipped) in commit `10134bce` (followed by `cc8f336e`); `17-04-PLAN.md` (Modes 3/4/5 separation) remains deferred post-production (`M120+` when unlocked, since `M119` is now used by Form-XIV).

Prior action executed **Phase 17 Wave 2 (`17-02-PLAN.md`)** on disk (uncommitted by request; `M118` SQL authored for manual DBA review and not executed):
- `src/modules/land-acquisition/workflow/landAcquisition.guards.ts` & `src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts` — fail-closed `deedVerified` (removed `ctx.meta.deed_reg_no` bypass), `FORM_VII` `WORKFLOW_STAGE.DRAFTING` / `CROSS_COLLIERY_VERIFICATION` signature lookup, removed duplicate deed check + stripped `bypassGuards`/`autoProgressed`
- `src/core/workflow/services/ManualMilestoneService.ts`, `src/app/api/workflow/spine/route/route.ts`, `src/core/workflow/spine/engine.ts`, `src/core/workflow/services/ProposalMilestoneProgressionService.ts` — atomic `deed_reg_no` + `deed_reg_dt` persistence (`P2002` guard) before milestone auto-progression, HTTP 403 + stripping of reserved `meta` keys on `/api/workflow/spine/route`, `accessMode === 'user'` anti-spoof guard in `engine.ts` with `worker` scope propagation for server progression
- `src/core/workflow/flows/landAcquisition.flow.ts`, `src/lib/utils/acq-mode.ts`, `src/modules/land-acquisition/application/use-cases/FreezeAcquisitionBaselineUseCase.ts`, `src/modules/land-acquisition/services/SatelliteFreezeService.ts`, `tests/unit/lib/acq-mode.test.ts` — D2/D3/D5 flow gates (`EXECUTE_DEED` manual, `FORWARD_PAYMENT` & `APPLY_MUTATION` & `PUBLISH` requiredMilestones/guards), shared DB-valid `chk_sf_event` normalizers (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`)
- `src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts`, `src/modules/land-acquisition/application/use-cases/OpenClaimsWindowUseCase.ts`, `src/modules/land-acquisition/workflow/index.ts` — atomic vesting plot/share release (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, DP claim-first `DEED_EXECUTED`), `preserveProposalStatus`, `claims.share_register.register_locked_ts` & `claims.notification_publication`, idempotent terminal `PUBLISHED`, removed broken `employment_nominee_pool_contribution` & non-existent `m3_triggered_*` writes, progressive `overall_status` sync
- `src/modules/disbursement/services/ConvergenceService.ts`, `db/migrations/M118_convergence_dp_payment_ready.sql`, `db/migrations/README.md` — Mode 6 `PAYMENT_READY` Pillar 1 acceptance + BR-4 Pillar 3 hardening, manual SQL `M118` & registry
- `.gsd/phases/17/17-02-SUMMARY.md` & `.gsd/ROADMAP.md` (`17-02` checked, `2/6`)

Prior action executed **Phase 17 Wave 1 (`17-01-PLAN.md`)** (`17-01-SUMMARY.md`).

Prior planning updated **Phase 17 (`M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Safe Cleanup`)** to incorporate sequential migration renumbering (`M117` / `M118` / deferred `M119` since `M116` already exists on disk), verified live fixes 1–4, and safe zero-caller dead-code cleanup across Waves 1–5 (keeping `17-04` Modes 3/4/5 separation deferred in Wave 6):
- Updated `.gsd/phases/17/17-01-PLAN.md` (Wave 1 — D6, D7, D9, Fix 1 `ProposalMilestoneProgressionService` canonical/legacy matching + M4/M7 `autoProgressable`, `RFT_S19_NOTIFIED`/`DP_DEED_EXECUTED` alignment, `M117_dp_milestone_alignment_and_deps.sql`)
- Updated `.gsd/phases/17/17-02-PLAN.md` (Wave 2 — D2–D5, Fix 2 `chk_sf_event` `'S9_NOTIFIED'`/`'S19_NOTIFIED'`/`'DEED_EXECUTED'` freeze fixes, Fix 3 atomic CBA `GAZETTE_S11_PUBLISHED` & RFCTLARR `SEC19_PUBLISHED` plot/share release via `ReleasePlotsToM3UseCase` + `notification_publication` + DP claim-first replacing `employment_nominee_pool_contribution`, Fix 4 `FORM_VII` `DRAFTING` signature lookup in `landAcquisition.guards.ts`, `M118_convergence_dp_payment_ready.sql`)
- Updated `.gsd/phases/17/17-03-PLAN.md` (Wave 3 — D8 `claims.config.ts` SSoT w/ `GAZETTE_S11_PUBLISHED` for CBA, `TriggerM3ClaimsUseCase` schema-safe writes, Fix 4 UI role/tier cleanup in `ProposalHeaderBar`/`AcquisitionDetail`/`AcquisitionDetailTabs`, updated `m2-to-m3-handoff.test.ts` + `milestone-overhaul-phase2.test.ts` + `SatelliteFreezeService.test.ts`, comprehensive `dp-mode6-hardening.test.ts`)
- Authored `.gsd/phases/17/17-03B-PLAN.md` (Wave 4 — Safe Zero-Caller Dead-Code & `*_PHASE` Cleanup: delete `RoutingResolverRegistry.ts`, `WorkflowReactionService.ts`, `ChecklistTaskSpawnerService.ts`, `ProcessInstanceService.ts`, `WorkflowActionHistoryService.ts`; trim `src/core/workflow/index.ts` & 5 unused `*_PHASE` constants in `workflow-stages.ts` while preserving `POOLING`/`THRESHOLD_MET`, `STEP_GROUPS_CONFIG`, `WORKFLOW_STATE_TO_DOC_PHASE`, `PrismaWorkflowTaskRepository`, `StepTrackingService`, `EntityPrerequisiteRegistry`; clean 6 unit tests)
- Authored `.gsd/phases/17/17-03C-PLAN.md` (Wave 5 — Delete zero-caller `AdvanceLandAcquisitionWorkflowUseCase.ts`, migrate `spine-endpoints.test.ts` & `land-acquisition-spine.test.ts` to `WorkflowSpineEngine`, synchronize `docs/land-acquisition.md`, `docs/m2.md`, `.agent-memory/decisions.md` `DEC-64`, `.agent-memory/business-rules.md` `BR-67`/`BR-68`, and verify `schema-memory-fresh.test.ts` + `tsc --noEmit`)
- Updated `.gsd/phases/17/17-04-PLAN.md` (Wave 6 — `[DEFERRED POST-PRODUCTION — SCOPE-GATED]`, sequential `M119_separate_govt_forest_acq_modes.sql`)
- Reconciled `.gsd/ROADMAP.md` Phase 17 summary (`0/6`).

Prior action completed **Phase 16 Wave 4** (`16-07-PLAN.md` & `16-08-PLAN.md`):
- **`16.07`**: Frontend UI + Unit advisory `PROPOSAL_DRAFTED` form + `GM_LRE` Appoint modal + `NomineeDocumentCenterModal` remove/rollback & `NomineeDashboardView` Form-A completeness badges + en/hi/bn translations
- **`16.08`**: Reconciliation handler/script + Acceptance + Form-A/`REVOKED` & Part-F regression test suite + `docs/employment.md` + `.agent-memory/` regeneration (`DEC-63`, `schema-map.md`, `business-rules.md`)

Key deliverables in 16.08:
- `src/core/jobs/handlers/employmentReconciliation.job.ts` — state/outbox reconciliation handler with dry-run mode
- `src/core/jobs/services/JobDispatcherService.ts` — registered `employmentReconciliation` job
- `scripts/audit/reconcile-employment-state.ts` — CLI audit wrapper (dry-run default, `--fix` opt-in)
- `tests/unit/employment/employment-production-readiness.test.ts` — Part F static invariants + Part B2 8-state + 9-Gate + BR-56 + concurrency/rollback
- `docs/employment.md` — 9-gate table, BR-56 lifecycle, SOP 7.F, M114/M115 invariants
- `.agent-memory/business-rules.md` — BR-66 appended
- `.agent-memory/decisions.md` — DEC-63 appended
- `.gsd/phases/16/16-08-SUMMARY.md` — plan summary

## Next Steps

1. Review & execute manual SQL migrations `db/migrations/M117_dp_milestone_alignment_and_deps.sql`, `db/migrations/M118_convergence_dp_payment_ready.sql`, and `db/migrations/M119_align_form_xiv_template_and_signatures.sql` against PostgreSQL (per DEC-1), running `npx prisma db pull && npx prisma generate` after DB execution if schema sync is needed.
2. Run DB translation seeding (`prisma/seed/translations.seed.ts` / `prisma/seed/translations.bn.ts`) and verify Phase 20 changes (`20-01`–`20-04`) before creating the git commit and pushing to `biswajit`.
3. Keep Phase 17 Wave 6 (`17-04-PLAN.md` — Modes 3/4/5 separation; renumber SQL to `M120+` when unlocked since `M119` is now used by Form-XIV) deferred post-production unless explicitly unlocked by user decision.
4. Execute Phase 18 Waves 1–8 (`18-01-PLAN.md`–`18-09-PLAN.md`, 0/9 executed) in dependency order (`18-01` -> `18-02` -> `18-03` -> `18-04` -> `18-05` -> `[18-06 || 18-07]` -> `18-08` -> `18-09`), preserving Phase 17 and Phase 20 cross-note invariants on shared files.
5. Execute Phase 19 Waves 1–4 (`19-01-PLAN.md`–`19-05-PLAN.md`, 0/5 executed) in dependency order (`19-01` -> `[19-02 || 19-03]` -> `19-04` -> `19-05`).
6. Regenerate `.agent-memory/schema-map.md` via `npx tsx scripts/audit/generate-schema-memory.ts` once `DATABASE_URL` password authentication is restored, and run `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` + `npx tsc --noEmit`.
7. Resume remaining Phase 14 Wave 6 (`14.10`) and Phase 16 roadmap reconciliation (`ROADMAP.md` Phase 16 checkboxes).

## Active Decisions

Decisions made that affect current work:

| Decision | Choice | Made | Affects |
|----------|--------|------|---------|
| DEC-1 | develop-on: do not run prisma migrate dev without explicit approval | Ratified | Database migrations |
| DEC-2 | Clean Architecture: zero raw SQL outside repositories | Ratified | UseCase and Service architecture |
| DEC-3 | Cryptographic & Architectural Separation of Citizen and Enterprise Realms | Ratified | Citizen vs Employee auth |
| DEC-6 | Universal Naming & FK Name Identity (UUID chk_id) | Ratified | Multi-target context & submissions |
| DEC-9 | Dossier Seal Invariant (CR4) blocks mutations post-sanction | Ratified | GeneratedDocumentChecklistAdapter auto-complete gate |
| DEC-16 | Strict 4-Tier Clean Architecture Layering for API Routes | Ratified | Document Engine API routes & Use Cases |
| DEC-22 | Transactional Outbox for all domain events | Ratified | EventBus outbox events for document review, void, & return |
| DEC-38 | Form-I Citizen Intake vs Internal ECL Registry Boundary (`allowApply={false}`) | Ratified | Internal dashboard registry review mode |
| DEC-40 | Code-Defined Typed Workflow Spine with Derived Projections | Ratified | Universal single-writer workflow spine across all 10 modules |
| DEC-63 | Phase 16 Architecture Ratification — Single-Writer Spine, Atomic Proc Delegation, Dual Partial Unique Indexes, Canonical 8-State + 9-Gate Parity, Strict Operational Scope Boundaries | Ratified | Employment M9/M10 pipeline |

## Blockers

- `.agent-memory/schema-map.md` regeneration blocked by `DATABASE_URL` password authentication failure

## Concerns

None.

## Session Context

Plan 10.03 executed with atomic git commits (`69508d1`, `49b0d8b`, `b7e1c6e`).
Plan 10.02 executed with atomic git commit (`b2bffa5`).
Plan 10.01 executed with atomic git commits (`28bb439`, `2a4c15b`, `f211ff0`, `fa8be48`).
Plan 9.08 executed with atomic git commits (`53f8d55`, `248108f`).
Plan 9.07 executed with atomic git commits (`172d2b2`, `27ca2ea`).
Plan 9.06 executed with atomic git commits (`8466e23`).
Plan 9.05 executed with atomic git commits (`5efa760`, `ab1831f`).
Plan 9.04 executed with atomic git commit (`0e74f9d`).
Plan 9.03 executed with atomic git commits (`2b76a7b`, `55bc9be`).
Plan 9.02 executed with atomic git commits (`86576da`, `71b29a2`).
Plan 9.01 executed with atomic git commit (`0e74f9d`).
