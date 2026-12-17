---
phase: 17
plan: 03C
wave: 5
depends_on:
  - "17-03B"
files_modified:
  - src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts
  - tests/unit/workflow/spine-endpoints.test.ts
  - tests/unit/workflow/land-acquisition-spine.test.ts
  - docs/land-acquisition.md
  - docs/m2.md
  - .agent-memory/decisions.md
  - .agent-memory/business-rules.md
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "Zero-production-caller AdvanceLandAcquisitionWorkflowUseCase.ts is deleted cleanly, and spine-endpoints.test.ts (C19) + land-acquisition-spine.test.ts are migrated cleanly to WorkflowSpineEngine + MODULE_PLUGINS / landAcquisitionPlugins."
    - "Documentation (docs/land-acquisition.md, docs/m2.md) reflects all Phase 17 production-readiness changes (M117/M118, Fixes 1-4, D2-D9, dead-code removal, and manual staging/local DB remediation guidance)."
    - "Agent Memory (.agent-memory/decisions.md DEC-64 and .agent-memory/business-rules.md BR-67, BR-68) is appended and schema-memory-fresh.test.ts + npx tsc --noEmit + full workflow/config/disbursement test suites pass cleanly."
  artifacts:
    - "src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts deleted cleanly"
    - "tests/unit/workflow/land-acquisition-spine.test.ts and tests/unit/workflow/spine-endpoints.test.ts migrated directly to WorkflowSpineEngine"
    - "docs/land-acquisition.md, docs/m2.md, .agent-memory/decisions.md, and .agent-memory/business-rules.md synchronized with Phase 17 Waves 1-5"
  key_links:
    - "land-acquisition-spine.test.ts exercises landAcquisitionCbaFlow, landAcquisitionDPFlow, and landAcquisitionRfctlarrFlow directly through WorkflowSpineEngine + MODULE_PLUGINS without wrapper indirection"
    - "Agent Memory SSoT (.agent-memory/) documents M117, M118, Fixes 1-4, and D2-D9 invariants per AGENTS.md Agent Memory Protocol"
---

# Plan 17.03C: Legacy M2 Spine Wrapper Removal, Docs & `.agent-memory/` Sync

## Objective
Remove zero-production-caller `AdvanceLandAcquisitionWorkflowUseCase.ts`, migrate its 2 remaining unit test references (`spine-endpoints.test.ts` and `land-acquisition-spine.test.ts`) onto canonical `WorkflowSpineEngine` + `landAcquisitionPlugins`, and finalize `docs/land-acquisition.md`, `docs/m2.md`, and `.agent-memory/` (`decisions.md`, `business-rules.md`) alongside full Phase 17 verification.

Purpose: Eliminate the last redundant M2 spine wrapper (`AdvanceLandAcquisitionWorkflowUseCase.ts` flagged in Category E dead-code audit) and leave documentation, `.agent-memory/`, and automated verification 100% synchronized at completion of the production-readiness M2 slice.
Output: Deleted `AdvanceLandAcquisitionWorkflowUseCase.ts`, clean `WorkflowSpineEngine`-backed `land-acquisition-spine.test.ts` & `spine-endpoints.test.ts`, updated `docs/*` + `.agent-memory/*`, and green `schema-memory-fresh.test.ts` + `tsc --noEmit` + Vitest suite.

## Context
- `.gsd/SPEC.md` and `AGENTS.md` (Agent Memory Protocol)
- `src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts`
- `tests/unit/workflow/spine-endpoints.test.ts` (lines 770-781 `C19`)
- `tests/unit/workflow/land-acquisition-spine.test.ts` (lines 21-26, 280-1143)
- `docs/land-acquisition.md`, `docs/m2.md`
- `.agent-memory/decisions.md`, `.agent-memory/business-rules.md`

## Tasks

<task type="auto">
  <name>Delete zero-caller AdvanceLandAcquisitionWorkflowUseCase.ts and migrate spine-endpoints.test.ts & land-acquisition-spine.test.ts to WorkflowSpineEngine</name>
  <files>src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts, tests/unit/workflow/spine-endpoints.test.ts, tests/unit/workflow/land-acquisition-spine.test.ts</files>
  <action>
    1. Delete `src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts` (verified 0 production callers; if `BOARD_ESCALATION_THRESHOLDS` is referenced by `land-acquisition-spine.test.ts` only, inline or read from `project.config.ts` / `ProjectLimitService` inside the test).
    2. Update `tests/unit/workflow/spine-endpoints.test.ts` (lines 770-781, `C19`):
       - Remove the `AdvanceLandAcquisitionWorkflowUseCase` import & instantiation; retain `AdvanceEmploymentWorkflowUseCase` AND verify `MODULE_PLUGINS` / `landAcquisitionPlugins` registration on `WorkflowSpineEngine` cleanly.
    3. Update `tests/unit/workflow/land-acquisition-spine.test.ts`:
       - Replace `AdvanceLandAcquisitionWorkflowUseCase` with direct `WorkflowSpineEngine({ prisma: mockPrisma.client, plugins: landAcquisitionPlugins, eventBus: mockEventBus })` (creating/routing processes via `engine.createProcess` / `engine.route`, keeping CBA, DP Mode 6, RFCTLARR, BR-29 justification, and `deedVerified` DB `deed_reg_no` assertions passing without removing test coverage!).

    AVOID: Weakening any statutory regime test scenario in `land-acquisition-spine.test.ts` or leaving unused imports in either test file.
  </action>
  <verify>npx vitest run tests/unit/workflow/spine-endpoints.test.ts tests/unit/workflow/land-acquisition-spine.test.ts</verify>
  <done>`AdvanceLandAcquisitionWorkflowUseCase.ts` is deleted, both migrated test suites execute against `WorkflowSpineEngine` + `landAcquisitionPlugins` cleanly, and all test assertions pass.</done>
</task>

<task type="auto">
  <name>Synchronize docs/land-acquisition.md, docs/m2.md, and .agent-memory/ with Phase 17 Waves 1-5 and verify schema-memory freshness + tsc</name>
  <files>docs/land-acquisition.md, docs/m2.md, .agent-memory/decisions.md, .agent-memory/business-rules.md</files>
  <action>
    1. Update `docs/land-acquisition.md` and `docs/m2.md`:
       - Document the hardened 18-state `LAND_SCHEDULE_DP` machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`; `EXECUTE_DEED` manual transition gated by DB `deedVerified` + `DP_DEED_EXECUTED`; `FORWARD_PAYMENT` & `APPLY_MUTATION` gates; explicit `PUBLISH` milestones across CBA/DP/RFCTLARR; Mode 6 `PAYMENT_READY` M8 convergence).
       - Document Fixes 1–4 (`ProposalMilestoneProgressionService` canonical/legacy code matching & M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`, atomic CBA `GAZETTE_S11_PUBLISHED` & RFCTLARR `SEC19_PUBLISHED` plot/share release via `ReleasePlotsToM3UseCase` + DP claim-first, `FORM_VII` `DRAFTING` signature lookup, `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup), safe dead-code removal (`17-03B`–`17-03C`), and manual SQL migrations `M117` & `M118`.
       - Include a concise **Manual Staging/Local DB Remediation Note** for operators if legacy test data exists in Postgres (`prop-dp-e2e-02` lacking `DP_MUTATION_COMPLETE`, or any historical non-canonical lowercase/PascalCase CBA status row outside M107): provide read-only diagnostic `SELECT` + manual operator guidance only (never auto-run SQL).
    2. Append (strictly append-only) to `.agent-memory/decisions.md` and `.agent-memory/business-rules.md`:
       - Append `DEC-64` (`M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation`: `DP_DEED_EXECUTED` / `RFT_S19_NOTIFIED` alignment, `chk_sf_event` freeze normalization, atomic CBA/RFCTLARR vesting plot & `claims.share_register` release via `ReleasePlotsToM3UseCase`, `FORM_VII` `DRAFTING` lookup, HTTP `meta.autoProgressed`/`bypassGuards` anti-spoof, canonical `claims.config.ts` + `ROLE_NAMES` RBAC cleanup, safe zero-caller workflow dead-code removal, and `M117`/`M118` manual SQL migrations).
       - Append `BR-67` (`Direct Purchase Mode 6 Fail-Closed Conveyance, Consideration & Mutation Gating`) & `BR-68` (`M4 DP PAYMENT_READY Convergence Equivalence & Statutory Vesting Atomic Plot Release`).
    3. Attempt `npx tsx scripts/audit/generate-schema-memory.ts` (note: if `DATABASE_URL` auth blocker documented in `.gsd/STATE.md` persists on this host, record exact exit status without fabricating output), then run `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`, the full Phase 17 test battery, and `npx tsc --noEmit`.

    AVOID: Modifying earlier entries in `.agent-memory/decisions.md` or `.agent-memory/business-rules.md` (append-only invariant per `AGENTS.md`).
  </action>
  <verify>npx vitest run tests/unit/memory/schema-memory-fresh.test.ts tests/unit/workflow/dp-mode6-hardening.test.ts tests/integration/workflow/m2-to-m3-handoff.test.ts tests/unit/workflow/flows.test.ts tests/unit/workflow/spine-endpoints.test.ts tests/unit/workflow/land-acquisition-spine.test.ts tests/unit/disbursement/convergence.test.ts && npx tsc --noEmit</verify>
  <done>Docs and `.agent-memory/` (`DEC-64`, `BR-67`, `BR-68`) are synchronized, `schema-memory-fresh.test.ts` + full Phase 17 tests pass, and `npx tsc --noEmit` exits 0.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `npx tsc --noEmit` passes with zero errors
- [ ] `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts tests/unit/workflow/dp-mode6-hardening.test.ts tests/integration/workflow/m2-to-m3-handoff.test.ts tests/unit/workflow/flows.test.ts tests/unit/workflow/spine-endpoints.test.ts tests/unit/workflow/land-acquisition-spine.test.ts tests/unit/disbursement/convergence.test.ts` passes
- [ ] `AdvanceLandAcquisitionWorkflowUseCase.ts` is deleted cleanly with zero broken imports
- [ ] `docs/land-acquisition.md`, `docs/m2.md`, `.agent-memory/decisions.md`, and `.agent-memory/business-rules.md` updated and consistent
</verification>

<success_criteria>
- [ ] All 2 tasks verified
- [ ] Complete Phase 17 Production-Readiness M2 Slice (`17-01` through `17-03C`) verified end-to-end with zero dead wrappers and synced docs/`.agent-memory/`
</success_criteria>
