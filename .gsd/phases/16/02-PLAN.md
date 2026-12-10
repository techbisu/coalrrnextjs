---
phase: 16
plan: "02"
type: execute
wave: 1
depends_on: []
files_modified:
  - src/core/config/employment.config.ts
  - src/core/config/workflow-stages.ts
  - src/core/config/workflow-states.config.ts
  - src/core/config/milestone.config.ts
  - prisma/seed/milestone_definition.seed.ts
  - src/shared/schemas/employment-application.schema.ts
  - src/shared/schemas/nominee-pool.schema.ts
  - src/core/jobs/handlers/poolThresholdCheck.job.ts
  - src/core/workflow/services/TransitionRouter.ts
  - src/modules/employment/services/EmploymentChecklistResolver.ts
  - src/modules/employment/workflow/index.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "employmentConfig exports canonical freezeType ('EMPLOYMENT_FROZEN'), defaultQuotaFallback (0, fail-closed), defaultPostTitle ('General Mazdoor (Cat-I)'), employmentNotificationDays (21), and canonical offline milestone codes (MEDICAL_FITNESS_CERTIFICATE, POLICE_VERIFICATION_CLEARANCE, SCREENING_COMMITTEE_CLEARANCE, GAZETTE_PUBLICATION, DIRECTOR_PERSONNEL_SANCTION, CMD_SANCTION, BOARD_RESOLUTION, APPOINTMENT_ISSUED)."
    - "workflow-stages.ts and workflow-states.config.ts register ACCEPTED and PROPOSAL_DRAFTED in exact Part B2 sequence (FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED, plus REJECTED) and remove POOLING/THRESHOLD_MET from application stage lists."
    - "milestone.config.ts and milestone_definition.seed.ts define matching EMPLOYMENT_APP milestone codes (adding APPOINTMENT_ISSUED if absent) aligned cleanly with handleEmploymentTransition."
    - "employment-application.schema.ts and nominee-pool.schema.ts eliminate duplicate bio schemas, enforce .strict() + validation.* i18n keys, export ProposalDraftSchema (optional advisory recommended_unit_cd, recommended_post_title, proposal_notes — NO joining_date per SOP Step 7.F), PatchEmploymentApplicationSchema (separating bio/advisory proposal edits from state transitions & locked identity), and AppointNomineeSchema (retaining post_title, unit_cd, joining_date YYYY-MM-DD, justification?, idempotency_key?)."
    - "poolThresholdCheck.job.ts excludes APPLICATION_SUBMITTED alongside CONSUMED/CANCELLED and uses nowEpoch(); TransitionRouter.ts deterministically resolves project/mine scope and maps CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION instead of defaulting to LAND_SCHEDULE_CBA; EmploymentChecklistResolver.ts uses employmentConfig.minPoolAcreage; handleEmploymentCustomTasks reads c.share_acres instead of non-existent c.contributed_area."
  artifacts:
    - "src/core/config/employment.config.ts"
    - "src/core/config/workflow-stages.ts"
    - "src/core/config/workflow-states.config.ts"
    - "src/core/config/milestone.config.ts"
    - "prisma/seed/milestone_definition.seed.ts"
    - "src/shared/schemas/employment-application.schema.ts"
    - "src/shared/schemas/nominee-pool.schema.ts"
    - "src/core/jobs/handlers/poolThresholdCheck.job.ts"
    - "src/core/workflow/services/TransitionRouter.ts"
    - "src/modules/employment/services/EmploymentChecklistResolver.ts"
    - "src/modules/employment/workflow/index.ts"
  key_links:
    - "employmentConfig constants exported in Task 1 are consumed by Plan 16.03 gates, Plan 16.04 flow transitions, Plan 16.05/16.06 use cases/routes, and Plan 16.07 frontend views."
    - "ProposalDraftSchema (advisory Unit draft without joining_date), AppointNomineeSchema (HQ GM_LRE final posting fields: post_title, unit_cd, joining_date), and PatchEmploymentApplicationSchema in Task 2 provide the single client+server Zod SSoT for Plan 16.06 PATCH/Appoint routes and Plan 16.07 modals."
---

# Plan 16.02: Config, Stage Map, Milestones, Schemas & Standalone Bugfixes

<objective>
Establish all canonical configuration constants (`defaultPostTitle`, `defaultQuotaFallback`, `EMPLOYMENT_FROZEN`), workflow stage metadata in Part B2 order (`FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED`), offline milestone definitions, deduplicated `.strict()` Zod schemas (`ProposalDraftSchema` vs `AppointNomineeSchema`), and fix verified standalone bugs in `poolThresholdCheck.job.ts`, `TransitionRouter.ts`, `EmploymentChecklistResolver.ts`, and `handleEmploymentCustomTasks` (`c.share_acres`).

Purpose: Eliminate magic strings/numbers (`?? 50`, `>= 2.0`, `'POOLING'` app stage, `Math.floor(Date.now()/1000)`), fix broken runtime lookups before Wave 2 gate/flow consolidation, and enforce `validation.md` + `config-management.md`.
Output: Canonical employment configs, deduplicated schemas, aligned milestone seed config, and repaired standalone services.
</objective>

<context>
Load these files for context:
- .gsd/phases/16/RESEARCH.md (Sections 3.2, 3.3, 4.2)
- .agents/rules/config-management.md
- .agents/rules/validation.md
- .agents/rules/workflow-state-naming.md
- src/core/config/employment.config.ts
- src/core/config/workflow-stages.ts
- src/core/config/workflow-states.config.ts
- src/core/config/milestone.config.ts
- prisma/seed/milestone_definition.seed.ts
- src/shared/schemas/employment-application.schema.ts
- src/shared/schemas/nominee-pool.schema.ts
- src/core/jobs/handlers/poolThresholdCheck.job.ts
- src/core/workflow/services/TransitionRouter.ts
- src/modules/employment/services/EmploymentChecklistResolver.ts
- src/modules/employment/workflow/index.ts
</context>

<tasks>

<task type="auto">
  <name>Align employment config, stage metadata, state lists & milestone definitions</name>
  <files>
    src/core/config/employment.config.ts
    src/core/config/workflow-stages.ts
    src/core/config/workflow-states.config.ts
    src/core/config/milestone.config.ts
    prisma/seed/milestone_definition.seed.ts
  </files>
  <action>
    1. Update `src/core/config/employment.config.ts`:
       - Add canonical constants (reusing `MODULE_CODES` / `CHECKABLE_ENTITY_TYPES` from `@/core/config/module-codes.config`):
         - `defaultQuotaFallback: 0` (fail-closed BR-60; never 50 or 100)
         - `defaultPostTitle: 'General Mazdoor (Cat-I)'` (config-driven default advisory/posting designation per SOP; never hardcoded inline in modals)
         - `employmentNotificationDays: 21` (if not already exported under this canonical key, expose clearly)
         - `freezeType: 'EMPLOYMENT_FROZEN' as const` (BR-8) and `legacyFreezeAliases: ['WEBSITE_PUBLICATION'] as const`
         - `eventTypes: { SUBMITTED: 'EMPLOYMENT_APPLICATION_SUBMITTED', PUBLISHED: 'EMPLOYMENT_NOTICE_PUBLISHED', APPOINTED: 'EMPLOYMENT_APPOINTED', POOL_UPDATED: 'NOMINEE_POOL_UPDATED' } as const`
         - `milestoneCodes: { SCREENING_COMMITTEE: 'SCREENING_COMMITTEE_CLEARANCE', MEDICAL_FITNESS: 'MEDICAL_FITNESS_CERTIFICATE', POLICE_VERIFICATION: 'POLICE_VERIFICATION_CLEARANCE', GAZETTE_PUBLICATION: 'GAZETTE_PUBLICATION', DIRECTOR_PERSONNEL: 'DIRECTOR_PERSONNEL_SANCTION', CMD_SANCTION: 'CMD_SANCTION', BOARD_RESOLUTION: 'BOARD_RESOLUTION', APPOINTMENT_ISSUED: 'APPOINTMENT_ISSUED', FORM_A_EXECUTED: 'FORM_A_EXECUTED' } as const`
         - `poolStatuses: { FORMING: 'FORMING', THRESHOLD_MET: 'THRESHOLD_MET', APPLICATION_SUBMITTED: 'APPLICATION_SUBMITTED', CONSUMED: 'CONSUMED', CANCELLED: 'CANCELLED' } as const`
    2. Update `src/core/config/workflow-states.config.ts` and `src/core/config/workflow-stages.ts`:
       - Ensure `EMPLOYMENT` workflow state enum/array contains exact `UPPER_SNAKE_CASE` states in canonical **Part B2 order**: `FORM_V_SUBMITTED`, `ACCEPTED`, `UNIT_VERIFICATION`, `PROPOSAL_DRAFTED`, `AREA_VERIFICATION`, `HQ_SCREENING`, `WEBSITE_PUBLICATION`, `APPOINTED`, `REJECTED`.
       - Remove stale `POOLING` and `THRESHOLD_MET` from application workflow states/stages (keeping pool status config cleanly separated).
       - Map `'ACCEPTED'` (order step 2, intake accepted) and `'PROPOSAL_DRAFTED'` (order step 4, Unit advisory recommendation) in `workflow-stages.ts` (order, display label key, step group, terminal=false, UI color token using semantic tokens per `DEC-62`).
    3. Update `src/core/config/milestone.config.ts` and check `prisma/seed/milestone_definition.seed.ts`:
       - Ensure `getSeedMilestoneDefinitions()` under `MODULE_CODES.EMPLOYMENT_APP` (`CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION`) includes all statutory offline milestones referenced in `docs/employment.md` plus `APPOINTMENT_ISSUED` (replacing any stale `'APPOINTED'`/`'ACHIEVED'` mismatch) and ensure `milestone_definition.seed.ts` imports directly from `getSeedMilestoneDefinitions()` with zero hardcoding.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const cfg=fs.readFileSync('src/core/config/employment.config.ts','utf8'); const st=fs.readFileSync('src/core/config/workflow-states.config.ts','utf8'); if(!cfg.includes('EMPLOYMENT_FROZEN')||!cfg.includes('APPOINTMENT_ISSUED')||!st.includes('ACCEPTED')||!st.includes('PROPOSAL_DRAFTED')){process.exit(1);} console.log('Configs & states verified');"` -> passes cleanly with exit 0.
  </verify>
  <done>All employment workflow states (`ACCEPTED`, `PROPOSAL_DRAFTED`), freeze types (`EMPLOYMENT_FROZEN`), fail-closed quota fallback (`0`), event names, and milestone codes exist as canonical exported configs with zero `POOLING`/`THRESHOLD_MET` app-stage leakage.</done>
</task>

<task type="auto">
  <name>Deduplicate & enforce .strict() i18n Zod schemas across employment-application & nominee-pool schemas</name>
  <files>
    src/shared/schemas/employment-application.schema.ts
    src/shared/schemas/nominee-pool.schema.ts
  </files>
  <action>
    1. Inspect both `src/shared/schemas/employment-application.schema.ts` and `src/shared/schemas/nominee-pool.schema.ts` for duplicated Form-A / Form-V / nominee bio field validators and consolidate shared field primitives cleanly inside `employment-application.schema.ts` (or shared re-export) so neither file duplicates regexes or validation rules.
    2. Enforce `.strict()` on all payload schemas and verify **all** error messages use `validation.*` translation keys (no raw English strings per `.agents/rules/validation.md`).
    3. Define/export explicit, strongly-typed schemas aligned with SOP Step 7.F:
       - `ProposalDraftSchema`: `.strict()` object for Unit `PROPOSAL_DRAFTED` capturing optional/advisory `{ recommended_unit_cd?: string (min 2), recommended_post_title?: string (min 2), proposal_notes?: string (max 1000) }` — **explicitly NO `joining_date` field** (Unit level cannot know joining date or lock final posting order).
       - `PatchEmploymentApplicationSchema`: `.strict()` object permitting mutable bio/address/supporting-field updates (enforced server-side as locked from `UNIT_VERIFICATION` onwards) plus optional advisory `proposal_details` (`ProposalDraftSchema`) and optional workflow trigger fields cleanly validated.
       - `AppointNomineeSchema`: `.strict()` object **retaining** `{ post_title: string min 2, unit_cd: string min 2, joining_date: string (YYYY-MM-DD regex + valid date), justification?: string (min 20 when provided), idempotency_key?: string }` used exclusively by HQ `GM_LRE` on `POST /api/employment/[id]/appoint` (disallowing PAN/name identity mutations at appoint time).
       - `ApplyEmploymentSchema`: `.strict()` with `pool_id` UUID, full `FormV` bio-data + declaration boolean (`literal(true)` / refine `'validation.declaration_required'`).
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const s=fs.readFileSync('src/shared/schemas/employment-application.schema.ts','utf8'); if(!s.includes('ProposalDraftSchema')||!s.includes('AppointNomineeSchema')||!s.includes('recommended_unit_cd')||!s.includes('joining_date')||!s.includes('.strict(')){process.exit(1);} console.log('Schemas OK');"` -> passes cleanly.
  </verify>
  <done>Shared employment and nominee-pool Zod schemas are deduplicated, strict (`.strict()`), i18n-keyed (`validation.*`), and export SOP-accurate `ProposalDraftSchema` (advisory Unit draft, no `joining_date`), `AppointNomineeSchema` (`post_title`, `unit_cd`, `joining_date`), `PatchEmploymentApplicationSchema`, and `ApplyEmploymentSchema`.</done>
</task>

<task type="auto">
  <name>Fix poolThresholdCheck job, TransitionRouter fallback, EmploymentChecklistResolver threshold & share_acres bug</name>
  <files>
    src/core/jobs/handlers/poolThresholdCheck.job.ts
    src/core/workflow/services/TransitionRouter.ts
    src/modules/employment/services/EmploymentChecklistResolver.ts
    src/modules/employment/workflow/index.ts
  </files>
  <action>
    1. Update `src/core/jobs/handlers/poolThresholdCheck.job.ts`:
       - Change pool query (`:17`) from `status: { not: 'CONSUMED' }` to `status: { notIn: [employmentConfig.poolStatuses.CONSUMED, employmentConfig.poolStatuses.APPLICATION_SUBMITTED, employmentConfig.poolStatuses.CANCELLED] }` so submitted pools never regress to `'THRESHOLD_MET'`.
       - Replace raw `BigInt(Math.floor(Date.now() / 1000))` (`:53`) with `nowEpoch()` imported from `@/shared/utils/...` (verify exact existing import path used in repo).
       - Use `employmentConfig.minPoolAcreage` rather than any hardcoded number.
    2. Update `src/core/workflow/services/TransitionRouter.ts`:
       - Fix `:169–188` where `db.project_mine.findFirst` ran without deterministic ordering or entity mine/project linkage — look up the entity's project/mine scope deterministically first, or apply deterministic `orderBy: { updt_ts: 'desc' }` fallback with explicit project match and structured warning if multiple active mines exist without `mine_id`.
       - Fix `:735–753` entity-to-module mapping switch/map by explicitly adding `case CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION: return MODULE_CODES.EMPLOYMENT_APP;` so Employment applications no longer default silently to `MODULE_CODES.LAND_SCHEDULE_CBA`.
    3. Update `src/modules/employment/services/EmploymentChecklistResolver.ts`:
       - Replace hardcoded `>= 2.0` (`:133`) with `>= employmentConfig.minPoolAcreage`.
    4. Update ONLY `handleEmploymentCustomTasks` in `src/modules/employment/workflow/index.ts` (`:125`):
       - Fix reading non-existent `c.contributed_area` to read `Number(c.share_acres ?? 0)` cleanly (matching `employment_nominee_pool_contribution.share_acres`). Leave `handleEmploymentTransition` untouched in this task so Wave 2 Plan `16.04` modifies it atomically with `M115`.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const j=fs.readFileSync('src/core/jobs/handlers/poolThresholdCheck.job.ts','utf8'); const tr=fs.readFileSync('src/core/workflow/services/TransitionRouter.ts','utf8'); const idx=fs.readFileSync('src/modules/employment/workflow/index.ts','utf8'); if(!j.includes('APPLICATION_SUBMITTED')||!tr.includes('EMPLOYMENT_APPLICATION')||idx.includes('contributed_area')){process.exit(1);} console.log('Standalone fixes OK');"` -> passes cleanly.
  </verify>
  <done>`poolThresholdCheck.job.ts` protects `APPLICATION_SUBMITTED` pools and uses `nowEpoch()`, `TransitionRouter.ts` maps `EMPLOYMENT_APPLICATION` -> `EMPLOYMENT_APP` and scopes mines deterministically, `EmploymentChecklistResolver.ts` uses `employmentConfig.minPoolAcreage`, and `handleEmploymentCustomTasks` uses `share_acres`.</done>
</task>

</tasks>

<verification>
1. `npx tsc --noEmit` passes cleanly across all Wave 1 modified config, schema, job, router, resolver, and workflow files.
2. Zero hardcoded `2.0`, `50`, `contributed_area`, or `Math.floor(Date.now() / 1000)` remain in any modified files.
</verification>

<success_criteria>
Wave 1 foundation provides canonical config constants, workflow stages (`ACCEPTED`, `PROPOSAL_DRAFTED`), strict i18n schemas, and standalone bugfixes with zero file overlap with Plan `16.01`.
</success_criteria>

<output>
After completion, create `.gsd/phases/16/16-02-SUMMARY.md`
</output>
