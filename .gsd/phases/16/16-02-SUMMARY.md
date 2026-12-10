# Phase 16 Plan 02 Summary — Wave 1 Employment Configs, Strict i18n Schemas & Standalone Fixes

**Plan**: `.gsd/phases/16/02-PLAN.md`
**Phase**: `16` — Employment Module Part B2 Remediation & Production Readiness
**Status**: Complete (all 3 tasks implemented and verified; commits withheld per caller directive)
**Translations Status**: `skipped` (`prisma/seed/translations.seed.ts` was outside Plan `16-02` scope; `employment.stage.*` labels and new `validation.*` message keys are scheduled to be seeded in Wave 4 Plan `16.07`)

---

## 1. Completed Tasks & Changes

### Task 1 — Canonical Employment Config, Part B2 Stage Metadata, State Registry & Milestones
- **`src/core/config/employment.config.ts`**:
  - Exported canonical configuration keys: `defaultQuotaFallback: 0`, `defaultPostTitle: 'General Mazdoor (Cat-I)'`, `employmentNotificationDays: 21`, `freezeType: 'EMPLOYMENT_FROZEN' as const`, `legacyFreezeAliases: ['WEBSITE_PUBLICATION'] as const`, `workflowCode: WORKFLOW_CODES.EMPLOYMENT_APP`, `eventTypes` (`SUBMITTED`, `PUBLISHED`, `APPOINTED`, `POOL_UPDATED`), `milestoneCodes` (9 offline/statutory codes including `APPOINTMENT_ISSUED` and `FORM_A_EXECUTED`), and `poolStatuses` (including `APPLICATION_SUBMITTED` and `CANCELLED`).
  - Defined `canonicalAppStates` with strictly the 9 Part B2 states (`FORM_V_SUBMITTED`, `ACCEPTED`, `UNIT_VERIFICATION`, `PROPOSAL_DRAFTED`, `AREA_VERIFICATION`, `HQ_SCREENING`, `WEBSITE_PUBLICATION`, `APPOINTED`, `REJECTED`).
- **`src/core/config/workflow-stages.ts`**:
  - Added `'ACCEPTED'` and `'PROPOSAL_DRAFTED'` to `WorkflowStage` and `WORKFLOW_STAGE` in Part B2 progression order.
  - Exported `EMPLOYMENT_WORKFLOW_STAGES` (strictly 9 Part B2 stages, zero `POOLING`/`THRESHOLD_MET`) and `EMPLOYMENT_WORKFLOW_STAGE_META` (`order`, `labelKey`, `stepGroup`, `terminal`, and `DEC-62` semantic `colorToken` values such as `bg-info-soft text-info-soft-foreground border-info/30`, `bg-warning-soft`, `bg-success-soft`, `bg-destructive-soft`).
- **`src/core/workflow/config/workflow-states.config.ts`**:
  - Updated `WORKFLOW_STATES.EMPLOYMENT_APP` to the exact 9 canonical `UPPER_SNAKE_CASE` Part B2 states (`FORM_V_SUBMITTED` through `APPOINTED` and `REJECTED`), removing `POOLING` and `THRESHOLD_MET`.
- **`src/core/config/milestone.config.ts` & `prisma/seed/milestone_definition.seed.ts`**:
  - Aligned `EMPLOYMENT` milestone definitions in `getSeedMilestoneDefinitions()` to consume `employmentConfig.milestoneCodes.*` (`BOARD_RESOLUTION`, `CMD_SANCTION`, `DIRECTOR_PERSONNEL`, `SCREENING_COMMITTEE`, `GAZETTE_PUBLICATION`, `MEDICAL_FITNESS`, `POLICE_VERIFICATION`, `FORM_A_EXECUTED`, `APPOINTMENT_ISSUED`).
  - Removed unused `CHECKABLE_ENTITY_TYPES` import and `(db as any)` casts in `prisma/seed/milestone_definition.seed.ts`, querying typed `db.milestone_definition` and `db.milestone_dependency` directly from `getSeedMilestoneDefinitions()`.

### Task 2 — Deduplicated, Strict, i18n-Keyed Employment & Nominee Pool Zod Schemas
- **`src/shared/schemas/employment-application.schema.ts`**:
  - Consolidated shared primitives (`PAN_REGEX`, `PHONE_REGEX`, `DATE_REGEX`, `VOTER_EPIC_REGEX`, `isValidCalendarDate`, `RequiredStringSchema`, `UuidSchema`, `NomineeNameSchema`, `NomineePanSchema`, `NomineePanHashSchema`, `NomineeDateSchema`, `NomineePhoneSchema`, `NomineeGenderSchema`, `MaritalStatusSchema`, `VoterEpicSchema`, `ActorIdSchema`, `NomineeBioFieldsShape`) as single source of truth.
  - Enforced `.strict()` and `validation.*` translation keys across all schemas (`FormVSchema`, `FormVISchema`, `CitizenEmploymentApplySchema`, `RelativeEclEmployeeSchema`, `EclWitnessSchema`).
  - Exported `ApplyEmploymentSchema` (`pool_id`, `form_v`, optional `form_vi`, optional `declaration: true` with `'validation.declaration_required'`), `ProposalDraftSchema` (`recommended_unit_cd?` min 2, `recommended_post_title?` min 2, `proposal_notes?` max 1000 — explicitly omitting `joining_date`), `PatchEmploymentApplicationSchema` (optional bio fields + advisory `proposal_details` + canonical `canonicalAppStates` workflow trigger fields + >=20 char justification/reason), `AppointNomineeBodySchema` (`post_title`, `unit_cd`, `joining_date`, `justification?`, `idempotency_key?`), and `AppointNomineeSchema`.
- **`src/shared/schemas/nominee-pool.schema.ts`**:
  - Removed duplicated PAN/date/UUID/name regexes and validators; imported shared primitives from `./employment-application.schema`.
  - Enforced `.strict()` and `validation.*` keys across `AddContributionSchema`, `RevokeContributionSchema`, `CheckEligibilitySchema`, `InternalNominateSchema`, `ContributionPledgeItemSchema`, `CreateNomineePoolSchema`, `VerifyNomineePoolSchema`, and `NomineePoolQuerySchema`.

### Task 3 — Standalone Job, Router, Checklist Resolver & Custom Task Fixes
- **`src/core/jobs/handlers/poolThresholdCheck.job.ts`**:
  - Updated query filter to `status: { notIn: [employmentConfig.poolStatuses.CONSUMED, employmentConfig.poolStatuses.APPLICATION_SUBMITTED, employmentConfig.poolStatuses.CANCELLED] }` with defensive loop protection so submitted pools never regress to `THRESHOLD_MET`.
  - Replaced `BigInt(Math.floor(Date.now() / 1000))` with `nowEpoch()` from `@/shared/utils/epoch`, using `employmentConfig.minPoolAcreage`.
- **`src/core/workflow/services/TransitionRouter.ts`**:
  - Updated `loadEntityScope` for `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` to resolve deterministically via (1) `appointment_data.unit_cd` -> `mine`, (2) originating pool contribution -> `share_register.proposal_id` -> `acq_proposal`, and (3) `project_mine` ordered by `[{ is_primary: 'desc' }, { updt_ts: 'desc' }, { mine_cd: 'asc' }]` with structured `console.warn` when multiple active non-primary mines exist.
  - Added `resolveDefaultMachineCode(entityType)` mapping `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` / `MODULE_CODES.EMPLOYMENT_APP` -> `MODULE_CODES.EMPLOYMENT_APP` (preventing fallback to `LAND_SCHEDULE_CBA`).
- **`src/modules/employment/services/EmploymentChecklistResolver.ts`**:
  - Replaced hardcoded `>= 2.0`, `'ACTIVE'`, `'F'`, and `'FORMING'` literals with `employmentConfig.minPoolAcreage`, `employmentConfig.contributionStatuses.ACTIVE`, `employmentConfig.genders.FEMALE`, and `employmentConfig.poolStatuses.FORMING`.
- **`src/modules/employment/workflow/index.ts`**:
  - Updated **only** `handleEmploymentCustomTasks` to sum `Number(c.share_acres ?? 0)` (replacing nonexistent `c.contributed_area`) and compare against `employmentConfig.minPoolAcreage`. `handleEmploymentTransition` was left untouched for Wave 2 Plan `16.04`.

---

## 2. Files Modified
1. `src/core/config/employment.config.ts`
2. `src/core/config/workflow-stages.ts`
3. `src/core/workflow/config/workflow-states.config.ts`
4. `src/core/config/milestone.config.ts`
5. `prisma/seed/milestone_definition.seed.ts`
6. `src/shared/schemas/employment-application.schema.ts`
7. `src/shared/schemas/nominee-pool.schema.ts`
8. `src/core/jobs/handlers/poolThresholdCheck.job.ts`
9. `src/core/workflow/services/TransitionRouter.ts`
10. `src/modules/employment/services/EmploymentChecklistResolver.ts`
11. `src/modules/employment/workflow/index.ts`

*Pre-existing / parallel uncommitted files untouched by `16-02` were observed in `git status --short` (`M114_employment_production_readiness_ddl.sql`, `prisma/schema.prisma`, `.gsd/ROADMAP.md`, `.gsd/STATE.md`, claim adjudication files, etc.). Zero temporary files remain from `16-02`.*

---

## 3. Deviations & Wave 1 Compatibility Bridges
1. **Path resolution for `workflow-states.config.ts`**: Plan `16-02` listed `src/core/config/workflow-states.config.ts`, which does not exist; `src/core/workflow/config/workflow-states.config.ts` is the existing SSoT re-exported by `src/core/config/module-codes.config.ts`. Applied updates directly to `src/core/workflow/config/workflow-states.config.ts` to avoid duplicate state files.
2. **Wave 1 `@deprecated` compatibility bridges (to preserve `tsc --noEmit` exit `0` until Waves 2–3)**:
   - `WORKFLOW_STAGE` in `workflow-stages.ts` keeps `@deprecated` `POOLING` and `THRESHOLD_MET` members until Plan `16.04` updates `src/core/workflow/flows/employment.flow.ts`.
   - `employmentConfig.appStates` keeps `@deprecated` `POOLING` and `THRESHOLD_MET` until Plan `16.05` refactors `ApplyEmploymentUseCase.ts` and `PrismaEmploymentRepository.ts` (`canonicalAppStates` omits them).
   - `AppointNomineeSchema` extends `AppointNomineeBodySchema` with optional `@deprecated` `application_id` and `actor` defaulted via `.transform((v) => v ?? '')` until Plan `16.06` refactors `AppointNomineeUseCase.ts`.
   - `AddContributionSchema`, `RevokeContributionSchema`, `InternalNominateSchema`, and `CreateNomineePoolSchema` permit optional `actor_id` inside `.strict()` objects because existing Wave 3 use cases pass `actor_id` into `.safeParse(request)`.
3. **Git commit policy**: No `git commit` or `git push` was run per parent orchestration directive.

---

## 4. Verification Results (Observed After Final Edit)
- **TypeScript (`node node_modules/typescript/bin/tsc --noEmit --pretty false`)**: Exit code `0` (zero errors across codebase).
- **Plan `16-02` static verification (`node -e`)**: Exit code `0` — printed `Configs & states verified`, `Schemas OK`, `Standalone fixes OK`; confirmed absence of inline `2.0`, `contributed_area`, and `Math.floor(Date.now()` in modified files.
- **Runtime assertions for Tasks 1 & 2 (`npx tsx -e`)**: Exit code `0` — printed `ALL_TASK1_TASK2_ASSERTIONS_PASSED` (verified Part B2 config values, stage metadata, milestone codes, strict `ProposalDraftSchema` rejection of `joining_date`, `AppointNomineeBodySchema` calendar date validation & 20-char justification, `ApplyEmploymentSchema` `declaration: false` rejection with `validation.*` keys, and strict `nominee-pool.schema.ts` rules).
- **Runtime assertions for Task 3 (`npx tsx -e` with mocked Prisma DB)**: Exit code `0` — printed `ALL_TASK3_RUNTIME_PASSED` (verified `poolThresholdCheckJob` `notIn` filter + `nowEpoch()` `bigint` update + `APPLICATION_SUBMITTED` guard, `TransitionRouter.resolveRoute` routing `EMPLOYMENT_APPLICATION` to `MODULE_CODES.EMPLOYMENT_APP` + deterministic multi-mine `console.warn`, `EmploymentChecklistResolver.resolve` `pool_threshold_met`, and `handleEmploymentCustomTasks` summing `share_acres`).
- **Vitest 14-suite run (`task-351`)**: Exit code `0` — **14 passed (14)** test files, **133 passed (133)** tests:
  - `tests/unit/workflow/workflow-role-matching.test.ts` (8)
  - `tests/unit/workflow/resolveCurrentState.test.ts` (6)
  - `tests/unit/validation/schemas.test.ts` (7)
  - `tests/unit/employment/EmploymentChecklistResolver.test.ts` (5)
  - `tests/unit/employment/GetNomineePoolsUseCase.test.ts` (4)
  - `tests/unit/employment/nominate-and-apply-statutory-remediation.test.ts` (10)
  - `tests/unit/employment/citizen-employment-apply.test.ts` (6)
  - `tests/unit/modules/employment/NomineePoolAggregation.test.ts` (12)
  - `tests/unit/employment/employment-guards-hardening.test.ts` (18)
  - `tests/unit/employment/EmploymentWorkflowDiscrepancies.test.ts` (8)
  - `tests/unit/workflow/workflow-snapshot-and-repair.test.ts` (15)
  - `tests/unit/workflow/transition-router-multientity.test.ts` (6)
  - `tests/unit/employment/employment-patch-gating.test.ts` (21)
  - `tests/unit/employment/PublishEmploymentApplication.test.ts` (7)

---

## 5. Deferred / Pre-Existing Issues Outside `16-02` Scope
- `tests/integration/employment/concurrent-appointment.test.ts` (`1 failed | 5 passed` — `Race Condition: Concurrent Appointment Calls with Quota = 1` timed out at 5000ms) and `tests/unit/employment/pool-threshold.test.ts` (`2 failed | 3 passed` — `Adding another contribution of 0.8 acres...` and `Adding more contributions preserves THRESHOLD_MET...` timed out at 5000ms): unmocked `EventBus.publish(...)` dynamically imports `@/infrastructure/di/Container` in `AppointNomineeUseCase` / `PrismaNomineePoolRepository`. Deferred to Plans `16.05` / `16.06`.
- `tests/unit/workflow/transition-router.test.ts` (`8 failed | 4 passed`) and `tests/unit/workflow/transition-router-multitier.test.ts` (`6 failed | 6 passed`): fail at pre-existing `TransitionRouter.ts:872` (`db.user_org_scope.findFirst` absent in older DB mocks) and unit-peer assignee fixture.
- `tests/unit/workflow/flows.test.ts` (`LAND_SCHEDULE_DP` `"DRAFT"` edge), `tests/unit/application/use-cases/AcquisitionModesDeepReview.test.ts` (`5 failed | 4 passed`), `tests/unit/workflow/milestone-overhaul-phase2.test.ts` (`1 failed | 8 passed`), and `tests/unit/workflow/milestone-staircase.test.ts` (`1 failed | 11 passed`): pre-existing failures outside Plan `16-02`.
- `TransitionRouter.loadEntityScope` currently inspects `appointment_data.unit_cd` for explicit unit scope; once Plan `16.01` `M114` (`proposal_details` column) is synced in `prisma/schema.prisma`, Wave 2/3 can extend the selector to check `proposal_details.recommended_unit_cd` as well.
