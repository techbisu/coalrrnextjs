---
phase: 16
plan: "03"
type: execute
wave: 2
depends_on:
  - "16.01"
  - "16.02"
files_modified:
  - src/application/use-cases/employment/CheckApplicationGatesUseCase.ts
  - src/modules/employment/workflow/employment.guards.ts
  - src/core/workflow/spine/guards.ts
  - src/core/checklist/usecases/GetChecklistStatusUseCase.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "CheckApplicationGatesUseCase operates 100% fail-closed: removes OR threshold bypass, defaults Gate 3 canonical pre-appointment state to 'WEBSITE_PUBLICATION' (Part B2 predecessor of 'APPOINTED'), replaces '?? 50' quota fallback with employmentConfig.defaultQuotaFallback (0), enforces BR-8 'EMPLOYMENT_FROZEN' (plus legacy alias), uses nowEpoch(), and evaluates Gate 9 statutory/offline milestone clearances (MEDICAL_FITNESS_CERTIFICATE, POLICE_VERIFICATION_CLEARANCE, SCREENING_COMMITTEE_CLEARANCE, GAZETTE_PUBLICATION, DIRECTOR_PERSONNEL_SANCTION, CMD_SANCTION, BOARD_RESOLUTION)."
    - "src/modules/employment/workflow/employment.guards.ts (the actual codebase guard path per RESEARCH.md D1) executes all guards inside ctx.tx with fail-closed semantics, enforces multi-landowner Form-A BR-56 in formAUploaded / hasFormAAttachmentForPool (100% of ACTIVE contributions require NOMINEE_POOL_CONTRIBUTION signed Form-A; legacy NOMINEE_POOL fallback only when activeContribs.length <= 1; excludes REVOKED and GENERATED_FORM_A_DRAFT blank downloads; fails closed if activeContribs.length === 0 or pooled_acreage < minPoolAcreage), repairs medicalPassed, wires eightGatesPass directly to the CheckApplicationGatesUseCase tx-aware parity evaluator (expectedState: 'WEBSITE_PUBLICATION'), and exports br02XorCleared, pattaPossession, noticeWindowCleared, policeCleared, gazettePublished, screeningCommitteeCleared, boardSanctionsCleared, and proposalDraftValid."
    - "All apex corporate clearances (Director Personnel, CMD, Board) are evaluated purely via offline manual_milestone records in master.manual_milestone, never as interactive software users or role guards (AGENTS.md / BR-55)."
    - "src/core/workflow/spine/guards.ts registers every employment guard in GUARD_REGISTRY with zero duplicate business logic."
    - "GetChecklistStatusUseCase.ts updates EMPLOYMENT_STAGE_MAP cleanly for Part B2 (ACCEPTED & PROPOSAL_DRAFTED -> UNIT_VERIFICATION; AREA_VERIFICATION -> AREA_SCRUTINY; HQ_SCREENING..REJECTED -> HQ_SANCTION) so all 42 DB-seeded EMPLOYMENT_APP checklist rules (stage_code = NULL) map deterministically across the canonical 8-state machine."
  artifacts:
    - "src/application/use-cases/employment/CheckApplicationGatesUseCase.ts"
    - "src/modules/employment/workflow/employment.guards.ts"
    - "src/core/workflow/spine/guards.ts"
    - "src/core/checklist/usecases/GetChecklistStatusUseCase.ts"
  key_links:
    - "eightGatesPass in employment.guards.ts delegates to CheckApplicationGatesUseCase (or shared tx-aware gate evaluator) passing ctx.tx so intermediate uncommitted changes inside WorkflowSpineEngine.route() are seen immediately."
    - "GUARD_REGISTRY in src/core/workflow/spine/guards.ts exports exact guard names referenced by employment.flow.ts edges in Plan 16.04."
    - "EMPLOYMENT_STAGE_MAP in GetChecklistStatusUseCase.ts maps Part B2 states cleanly ('ACCEPTED' & 'PROPOSAL_DRAFTED' -> 'UNIT_VERIFICATION', 'AREA_VERIFICATION' -> 'AREA_SCRUTINY', 'HQ_SCREENING' -> 'HQ_SANCTION') for checklistComplete guard execution."
---

# Plan 16.03: Canonical 9-Gate Service, Spine Guards & Checklist Stage Resolution

<objective>
Consolidate and harden all statutory gate checks (`CheckApplicationGatesUseCase`), workflow spine guards (`src/modules/employment/workflow/employment.guards.ts` and `src/core/workflow/spine/guards.ts`), and checklist stage mappings (`GetChecklistStatusUseCase.ts`) so zero fail-open bypasses, hardcoded quotas, or missing milestone clearances remain anywhere in the employment verification pipeline.

Purpose: Guarantee strict parity between the API gate inspection endpoint (`/api/employment/[id]/gates`) and the transactional Spine guards executed by `WorkflowSpineEngine.route()`.
Output: Fail-closed 9-Gate evaluator, `tx`-aware Spine guard suite covering all statutory/offline milestones, and `ACCEPTED`/`PROPOSAL_DRAFTED` checklist resolution.
</objective>

<context>
Load these files for context:
- .gsd/phases/16/RESEARCH.md (Discrepancies D1, D5; Sections 3.2, 4.1, 4.2)
- .agent-memory/business-rules.md (BR-1, BR-2, BR-8, BR-55, BR-58, BR-60)
- AGENTS.md (Mandatory User Scope Boundary, Config constants)
- src/core/config/employment.config.ts (from Plan 16.02)
- src/application/use-cases/employment/CheckApplicationGatesUseCase.ts
- src/modules/employment/workflow/employment.guards.ts
- src/core/workflow/spine/guards.ts
- src/core/checklist/usecases/GetChecklistStatusUseCase.ts
</context>

<tasks>

<task type="auto">
  <name>Reconcile CheckApplicationGatesUseCase to fail-closed 9-gate parity with tx support</name>
  <files>
    src/application/use-cases/employment/CheckApplicationGatesUseCase.ts
  </files>
  <action>
    1. Add optional `tx?: DbClient` and `options?: { expectedState?: string | string[] }` parameters to `CheckApplicationGatesUseCase.execute(applicationId, options)` so both read-only API previews (`GET /api/employment/[id]/gates`) and in-transaction Spine guards (`eightGatesPass(ctx)` with `ctx.tx`) share one single source of truth.
    2. Fix existing 8 gates (strict fail-closed logic):
       - **Gate 1 (`poolThresholdMet`)**: Require `pool.status === employmentConfig.poolStatuses.THRESHOLD_MET || pool.status === employmentConfig.poolStatuses.APPLICATION_SUBMITTED` **AND** `Number(pool.pooled_acreage ?? 0) >= employmentConfig.minPoolAcreage` (remove the dangerous `||` bypass at `:49` that allowed `FORMING`/`CANCELLED` pools to pass).
       - **Gate 2 (`allContributionsActive`)**: Fail closed if `contributions.length === 0` or any contribution has `status !== 'ACTIVE'`.
       - **Gate 3 (`canonicalApplicationState`)**: Default expected pre-appointment state to **`'WEBSITE_PUBLICATION'`** (Part B2 immediate predecessor of `'APPOINTED'`, or caller-provided `options.expectedState`), eliminating arbitrary acceptance of early states.
       - **Gate 4 (`noticeWindowCleared`)**: Require `publication_data.notice_end_ts <= nowEpoch()` (never `Math.floor(Date.now() / 1000)`) AND zero active freezes in `disbursement.workflow_freeze` where `freeze_type IN [employmentConfig.freezeType, ...employmentConfig.legacyFreezeAliases]` (`'EMPLOYMENT_FROZEN'`, `'WEBSITE_PUBLICATION'`) and `status === 'ACTIVE'`.
       - **Gate 5 (`femaleCounsellingCleared`)**: Require `female_counselling_data !== null` when `nominee_gender === 'F'`.
       - **Gate 6 (`oneJobPerPan`)**: Query `disbursement.entitlement_ledger` for `delta_type = 'JOB_CONSUMED'` matching normalized `payee_pan_hash` across all projects (and fail closed if PAN/hash is missing).
       - **Gate 7 (`quotaAvailable`)**: Remove `:156` `?? 50` hardcoded fallback! Resolve `project.total_emp_sanctioned ?? employmentConfig.defaultQuotaFallback` (`0`) so missing project or `NULL`/`0` quota fails closed (`remaining_quota <= 0`).
       - **Gate 8 (`pattaLandPossession`)**: Check patta shares via pool contributions -> share register -> plot schedules verifying `poss_status === 'TAKEN'` on all patta parcels (fail closed on missing plot linkage when `has_patta_land` is active).
    3. Add **Gate 9 (`statutoryMilestonesCleared`)**:
       - Query `master.manual_milestone` (`entity_type = CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION`, `entity_id = applicationId`, `status = 'COMPLETED'`) using `employmentConfig.milestoneCodes` and verify mandatory offline statutory clearances are present:
         - `SCREENING_COMMITTEE_CLEARANCE`
         - `GAZETTE_PUBLICATION`
         - `MEDICAL_FITNESS_CERTIFICATE`
         - `POLICE_VERIFICATION_CLEARANCE`
         - `DIRECTOR_PERSONNEL_SANCTION`
         - `CMD_SANCTION`
         - `BOARD_RESOLUTION`
       - Return a deterministic `gates` array of 9 gates (with per-milestone sub-detail inside Gate 9), `all_passed`, `blocking_reasons`, and structured `summary` so UI & guards inspect exact blocking milestones without magic strings.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const s=fs.readFileSync('src/application/use-cases/employment/CheckApplicationGatesUseCase.ts','utf8'); if(s.includes('?? 50')||!s.includes('statutoryMilestonesCleared')||!s.includes('EMPLOYMENT_FROZEN')||!s.includes('WEBSITE_PUBLICATION')){process.exit(1);} console.log('9-Gate evaluator verified');"` -> passes cleanly.
  </verify>
  <done>`CheckApplicationGatesUseCase` supports `tx` injection, fails closed with `defaultQuotaFallback = 0`, drops the `OR` threshold bypass, checks `'EMPLOYMENT_FROZEN'`, uses `nowEpoch()`, and evaluates Gate 9 offline milestone clearances.</done>
</task>

<task type="auto">
  <name>Harden employment.guards.ts (tx-aware, fail-closed, 9-gate + offline milestone guards) & register in spine/guards.ts</name>
  <files>
    src/modules/employment/workflow/employment.guards.ts
    src/core/workflow/spine/guards.ts
  </files>
  <action>
    1. Inspect and update `src/modules/employment/workflow/employment.guards.ts` (note per `RESEARCH.md` D1, guards live here — do NOT create duplicate files under `src/core/workflow/guards/`):
       - Ensure **every** guard queries via `const db = ctx.tx ?? prisma` so uncommitted changes inside `WorkflowSpineEngine.route()` transaction are always observed.
       - Fix `hasFormAAttachmentForPool()` / `formAUploaded(ctx)` (Multi-Landowner Form-A Gate `BR-56`): query pool + `nominee_pool_contribution` inside `ctx.tx`; filter `activeContribs = contributions.filter(c => c.status === 'ACTIVE')`; fail closed immediately if `activeContribs.length === 0` or `Number(pool.pooled_acreage ?? 0) < employmentConfig.minPoolAcreage`; require **every** `ACTIVE` contribution in `activeContribs` to have a valid signed Form-A `file_attachment` (`entity_type = CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION`), falling back to a `NOMINEE_POOL` attachment ONLY when `activeContribs.length <= 1` (legacy single-owner pools); explicitly exclude `REVOKED` contributions from blocking AND filter out generated unsigned blank Form-A drafts (`module !== 'GENERATED_FORM_A_DRAFT'` / draft tag check matching `download/route.ts:217`). Export/share `hasFormAAttachmentForPool(db, poolId)` cleanly so `ApplyEmploymentUseCase` (Plan `16.05`) reuses the exact same evaluator with zero logic drift.
       - Fix `medicalPassed(ctx)`: fail closed unless `MEDICAL_FITNESS_CERTIFICATE` (`COMPLETED` in `master.manual_milestone`) or verified medical checklist/screening pass exists; remove any permissive catch/fallback.
       - Fix `oneJobPerPanCleared(ctx)` and `jobSerialAllocated(ctx)`: query `disbursement.entitlement_ledger` (`delta_type = 'JOB_CONSUMED'`) and `employment.application.job_serial_no` using `ctx.tx`, failing closed on errors.
       - Update `eightGatesPass(ctx)`: delegate directly to `CheckApplicationGatesUseCase` (passing `ctx.tx` and `expectedState: 'WEBSITE_PUBLICATION'`) so guard & gate endpoint share **identical** fail-closed semantics for all 9 gates (keeping exported guard name `eightGatesPass`, plus exporting `nineGatesPass` alias).
       - Add missing fail-closed canonical guards:
         - `br02XorCleared(ctx)`: queries pool contributions / land shares / `disbursement.entitlement_ledger` inside `ctx.tx` to enforce BR-02 Landowner Compensation vs Employment XOR burn invariant (never catch-and-proceed).
         - `pattaPossession(ctx)`: checks contributing patta shares inside `ctx.tx` (`has_patta_land`) and verifies every patta parcel has `poss_status === 'TAKEN'` (failing closed if missing; also export alias `pattaPossessionTaken` if referenced elsewhere).
         - `noticeWindowCleared(ctx)`: verifies inside `ctx.tx` that 21-day `publication_data.notice_end_ts <= nowEpoch()` and zero active freezes exist for `employmentConfig.freezeType` (`'EMPLOYMENT_FROZEN'`) or legacy alias (`'WEBSITE_PUBLICATION'`).
         - `policeCleared(ctx)`: checks `master.manual_milestone` (`milestone_code = employmentConfig.milestoneCodes.POLICE_VERIFICATION`, `status = 'COMPLETED'`).
         - `gazettePublished(ctx)`: checks `master.manual_milestone` (`milestone_code = employmentConfig.milestoneCodes.GAZETTE_PUBLICATION`, `status = 'COMPLETED'`).
         - `screeningCommitteeCleared(ctx)`: checks `master.manual_milestone` (`milestone_code = employmentConfig.milestoneCodes.SCREENING_COMMITTEE`, `status = 'COMPLETED'`).
         - `boardSanctionsCleared(ctx)`: checks `master.manual_milestone` for offline apex sanctions (`DIRECTOR_PERSONNEL_SANCTION`, `CMD_SANCTION`, `BOARD_RESOLUTION` with `status = 'COMPLETED'`). Explicitly document in JSDoc that Director Personnel / CMD / Board are strictly OFFLINE per `BR-55` / `AGENTS.md`.
         - `proposalDraftValid(ctx)`: validates optional advisory `employment.application.proposal_details` JSONB (`recommended_unit_cd`, `recommended_post_title`, `proposal_notes` — never requiring `joining_date`).
    2. Update `src/core/workflow/spine/guards.ts`:
       - Import and register all new/updated employment guards (`br02XorCleared`, `pattaPossession`, `noticeWindowCleared`, `policeCleared`, `gazettePublished`, `screeningCommitteeCleared`, `boardSanctionsCleared`, `proposalDraftValid`, `nineGatesPass` / `eightGatesPass`, `formAUploaded`, `medicalPassed`, `oneJobPerPanCleared`, `jobSerialAllocated`) inside `GUARD_REGISTRY` cleanly.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const g=fs.readFileSync('src/modules/employment/workflow/employment.guards.ts','utf8'); const sg=fs.readFileSync('src/core/workflow/spine/guards.ts','utf8'); for(const k of ['hasFormAAttachmentForPool','GENERATED_FORM_A_DRAFT','br02XorCleared','pattaPossession','noticeWindowCleared','policeCleared','gazettePublished','screeningCommitteeCleared','boardSanctionsCleared','proposalDraftValid','eightGatesPass']){if(!g.includes(k)){console.error('Missing in guards:',k); process.exit(1);}} for(const k of ['br02XorCleared','pattaPossession','noticeWindowCleared','policeCleared','gazettePublished','screeningCommitteeCleared','boardSanctionsCleared','proposalDraftValid','eightGatesPass']){if(!sg.includes(k)){console.error('Missing in spine:',k); process.exit(1);}} console.log('Guards & Spine registry verified');"` -> passes cleanly.
  </verify>
  <done>All employment workflow guards live in `employment.guards.ts`, run inside `ctx.tx` fail-closed, align `eightGatesPass` with `CheckApplicationGatesUseCase`, enforce offline milestone checks (`BR-55`), and are exported via `GUARD_REGISTRY` in `spine/guards.ts`.</done>
</task>

<task type="auto">
  <name>Extend EMPLOYMENT_STAGE_MAP in GetChecklistStatusUseCase for ACCEPTED and PROPOSAL_DRAFTED</name>
  <files>
    src/core/checklist/usecases/GetChecklistStatusUseCase.ts
  </files>
  <action>
    1. Inspect `EMPLOYMENT_STAGE_MAP` (`:137–162`) and `mapRuleToStatutoryStage` (`:337–376`) in `src/core/checklist/usecases/GetChecklistStatusUseCase.ts` (note per `RESEARCH.md` D5: all 42 `EMPLOYMENT_APP` rows in `master.checklist_requirement_rule` currently have `stage_code = NULL` and rely on dynamic resolution).
    2. Update `EMPLOYMENT_STAGE_MAP` cleanly to match Part B2 stage sequencing:
       - `FORM_V_SUBMITTED` -> `UNIT_VERIFICATION`
       - `ACCEPTED` -> `UNIT_VERIFICATION` (intake accepted prior to Unit verification & advisory proposal drafting)
       - `UNIT_VERIFICATION` -> `UNIT_VERIFICATION`
       - `PROPOSAL_DRAFTED` -> `UNIT_VERIFICATION` (evaluates `UNIT_VERIFICATION` statutory rules on `PROPOSAL_DRAFTED -> AREA_VERIFICATION`)
       - `AREA_VERIFICATION` -> `AREA_SCRUTINY` (evaluates `AREA_SCRUTINY` statutory rules on `AREA_VERIFICATION -> HQ_SCREENING`)
       - `HQ_SCREENING` -> `HQ_SANCTION` (evaluates `HQ_SANCTION` statutory rules on `HQ_SCREENING -> WEBSITE_PUBLICATION`)
       - `WEBSITE_PUBLICATION` -> `HQ_SANCTION`
       - `APPOINTED` -> `HQ_SANCTION`
       - `REJECTED` -> `HQ_SANCTION`
    3. Remove obsolete `'POOLING'` and `'THRESHOLD_MET'` application-state entries from `EMPLOYMENT_STAGE_MAP` (while keeping fail-closed fallback if an unrecognized stage string is passed). Verify `mapRuleToStatutoryStage` accurately covers all 42 `EMP_CL_*` codes without throwing or dropping rules when evaluating `ACCEPTED` or `PROPOSAL_DRAFTED`.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const s=fs.readFileSync('src/core/checklist/usecases/GetChecklistStatusUseCase.ts','utf8'); if(!s.includes('ACCEPTED')||!s.includes('PROPOSAL_DRAFTED')){process.exit(1);} console.log('Checklist stage map verified');"` -> passes cleanly.
  </verify>
  <done>`EMPLOYMENT_STAGE_MAP` resolves `'ACCEPTED'` and `'PROPOSAL_DRAFTED'` cleanly across all 42 dynamic `EMPLOYMENT_APP` checklist rules without relying on `'POOLING'` or `'THRESHOLD_MET'`.</done>
</task>

</tasks>

<verification>
1. `npx tsc --noEmit` succeeds cleanly across `CheckApplicationGatesUseCase`, `employment.guards.ts`, `spine/guards.ts`, and `GetChecklistStatusUseCase.ts`.
2. Zero `?? 50`, zero silent `catch` blocks inside guards, and every guard in `GUARD_REGISTRY` executes via `ctx.tx`.
</verification>

<success_criteria>
All 9 statutory gates and Spine workflow guards operate fail-closed inside `ctx.tx`, respect offline apex milestone governance (`BR-55`), and support the canonical 8-state machine (`ACCEPTED`, `PROPOSAL_DRAFTED`).
</success_criteria>

<output>
After completion, create `.gsd/phases/16/16-03-SUMMARY.md`
</output>
