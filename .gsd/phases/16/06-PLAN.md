---
phase: 16
plan: "06"
type: execute
wave: 3
depends_on:
  - "16.03"
  - "16.04"
files_modified:
  - src/infrastructure/di/modules/employment.di.ts
  - src/infrastructure/di/Container.ts
  - src/core/jobs/handlers/employmentAppointed.job.ts
  - src/core/jobs/services/JobDispatcherService.ts
  - src/application/use-cases/employment/AppointNomineeUseCase.ts
  - src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts
  - src/app/api/employment/[id]/appoint/route.ts
  - src/app/api/employment/[id]/publish/route.ts
  - src/app/api/employment/[id]/route.ts
  - src/app/api/employment/apply/route.ts
  - src/app/api/citizen/employment/apply/route.ts
  - src/shared/schemas/nominee-pool.schema.ts
  - src/app/api/claims/nomination-form-a/route.ts
  - src/app/api/claims/nomination-form-a/download/route.ts
  - src/app/api/nominee-pools/[id]/contribution/route.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "employment.di.ts and Container.ts export appointNomineeUseCase, advanceEmploymentWorkflowUseCase, checkApplicationGatesUseCase, attachSignedFormAUseCase, revokeContributionUseCase, and employmentLedgerTemporalService alongside applyEmploymentUseCase and publishEmploymentApplicationUseCase — zero route-level `new UseCase()` instantiation remains."
    - "employmentAppointed job handler is implemented and registered in JobDispatcherService.ts (background-jobs.md compliant), replacing dead unregistered dispatch at AppointNomineeUseCase:60."
    - "AppointNomineeUseCase validates AppointNomineeSchema (post_title, unit_cd, joining_date, justification?, idempotency_key?), routes appointment strictly via WorkflowSpineEngine.route({ action: 'APPOINT', metadata: { post_title, unit_cd, joining_date, idempotency_key } }) / AdvanceEmploymentWorkflowUseCase inside tx (never calling appoint_nominee directly), enforces Idempotency-Key deduplication, emits 'EMPLOYMENT_APPOINTED' via EventBus.publish(..., tx), fails closed on empty job_serial_no (no out_serial_code || ''), and dispatches 'employmentAppointed' post-commit."
    - "PublishEmploymentApplicationUseCase wraps workflow_freeze ('EMPLOYMENT_FROZEN' per BR-8) + WorkflowSpineEngine.route('PUBLISH_NOTICE', tx) + EventBus.publish(..., tx) inside ONE ITransactionManager tx using nowEpoch(), preventing orphaned freezes on failed routing."
    - "appoint/route.ts validates AppointNomineeSchema (retaining post_title, unit_cd, joining_date entered/confirmed by GM_LRE), enforces canonical hasRole(user, 'GM_LRE') + employment.appoint permission + HQ project/org scope + Idempotency-Key; publish/route.ts removes inline fallback role arrays ('Admin', 'HQPersonnelOfficer', 'HQLandOfficer') and uses canonical HQ L&RE RBAC + scope; PATCH /api/employment/[id] eliminates BR-29 justification padding & double state writes while locking nominee bio-data fields once leaving ACCEPTED (immutable from UNIT_VERIFICATION onwards) and validating advisory proposal_details via ProposalDraftSchema; apply & citizen/employment/apply enforce strict THRESHOLD_MET && apply_button_unlocked and remove 'KOTALSHOLE' fallback."
    - "PATCH /api/claims/nomination-form-a validates via strict AttachSignedFormASchema in nominee-pool.schema.ts, preserves authorizeApi + getCurrentCitizen() + BR-57 landowner/candidate ownership checks, and delegates raw DB attachment logic (:1149-1214) to Container.attachSignedFormAUseCase; GET /api/claims/nomination-form-a/download tags generated unsigned blank Form-A drafts (GENERATED_FORM_A_DRAFT at :217-221); DELETE /api/nominee-pools/[id]/contribution uses Container.revokeContributionUseCase, strict RevokeContributionSchema, pool_id binding, and BR-57 / BR-23 scope checks."
  artifacts:
    - "src/infrastructure/di/modules/employment.di.ts"
    - "src/infrastructure/di/Container.ts"
    - "src/core/jobs/handlers/employmentAppointed.job.ts"
    - "src/core/jobs/services/JobDispatcherService.ts"
    - "src/application/use-cases/employment/AppointNomineeUseCase.ts"
    - "src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts"
    - "src/app/api/employment/[id]/appoint/route.ts"
    - "src/app/api/employment/[id]/publish/route.ts"
    - "src/app/api/employment/[id]/route.ts"
    - "src/app/api/employment/apply/route.ts"
    - "src/app/api/citizen/employment/apply/route.ts"
    - "src/shared/schemas/nominee-pool.schema.ts"
    - "src/app/api/claims/nomination-form-a/route.ts"
    - "src/app/api/claims/nomination-form-a/download/route.ts"
    - "src/app/api/nominee-pools/[id]/contribution/route.ts"
  key_links:
    - "appoint/route.ts -> AppointNomineeSchema (post_title, unit_cd, joining_date) -> Container.appointNomineeUseCase -> AdvanceEmploymentWorkflowUseCase / WorkflowSpineEngine.route('APPOINT') -> handleEmploymentTransition (Plan 16.04) -> M115 employment.appoint_nominee() (checking WEBSITE_PUBLICATION + writing appointment_data) inside single tx."
    - "publish/route.ts -> Container.publishEmploymentApplicationUseCase -> single tx (workflow_freeze 'EMPLOYMENT_FROZEN' + WorkflowSpineEngine.route('PUBLISH_NOTICE') + EventBus.publish(..., tx))."
    - "PATCH /api/employment/[id] separates data edits (PatchEmploymentApplicationSchema / advisory ProposalDraftSchema in UNIT_VERIFICATION/PROPOSAL_DRAFTED, nominee bio-data locked from UNIT_VERIFICATION onwards) from transitions routed via Container.advanceEmploymentWorkflowUseCase."
    - "PATCH /api/claims/nomination-form-a -> AttachSignedFormASchema + BR-57 -> Container.attachSignedFormAUseCase; DELETE /api/nominee-pools/[id]/contribution -> RevokeContributionSchema + BR-57/BR-23 -> Container.revokeContributionUseCase (Plan 16.05)."
---

# Plan 16.06: Employment DI Graph, Registered Jobs & API Routes Hardening

<objective>
Complete the Employment DI graph (`employment.di.ts` + `Container.ts`, exporting `AttachSignedFormAUseCase` & `RevokeContributionUseCase` alongside appointment/workflow use cases), register the `employmentAppointed` background job, eliminate Spine bypasses and non-atomic freeze writes in `AppointNomineeUseCase` and `PublishEmploymentApplicationUseCase`, lock down every `/api/employment/**` endpoint, and refactor signed Form-A upload/download/revocation routes (`PATCH /api/claims/nomination-form-a`, `GET /api/claims/nomination-form-a/download`, `DELETE /api/nominee-pools/[id]/contribution`) to Clean Architecture + strict Zod/RBAC/BR-57/BR-23 guards.

Purpose: Guarantee every API surface obeys Clean Architecture (`service-layer.md`), canonical RBAC (`security.md` / `AGENTS.md`), multi-landowner signed Form-A integrity (`BR-56`), transactional outbox publishing (`DEC-22`), and single-writer workflow control (`DEC-63`).
Output: Complete DI bindings, registered `employmentAppointed` handler, Spine-backed `AppointNomineeUseCase` & `PublishEmploymentApplicationUseCase`, strict Form-A/revoke schemas, and hardened employment + nomination API routes.
</objective>

<context>
Load these files for context:
- .gsd/phases/16/RESEARCH.md (Discrepancies D6, D7; Sections 3.1, 3.2, 4.1)
- .agents/rules/security.md
- .agents/rules/background-jobs.md
- .agents/rules/validation.md
- AGENTS.md (Role & Permission Verification, Mandatory User Scope Boundary)
- src/infrastructure/di/modules/employment.di.ts
- src/infrastructure/di/Container.ts
- src/core/jobs/services/JobDispatcherService.ts
- src/application/use-cases/employment/AppointNomineeUseCase.ts
- src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts
- src/app/api/employment/[id]/appoint/route.ts
- src/app/api/employment/[id]/publish/route.ts
- src/app/api/employment/[id]/route.ts
- src/app/api/employment/apply/route.ts
- src/app/api/citizen/employment/apply/route.ts
- src/shared/schemas/nominee-pool.schema.ts
- src/app/api/claims/nomination-form-a/route.ts
- src/app/api/claims/nomination-form-a/download/route.ts
- src/app/api/nominee-pools/[id]/contribution/route.ts
- src/shared/schemas/employment-application.schema.ts (from Plan 16.02)
</context>

<tasks>

<task type="auto">
  <name>Complete employment.di.ts + Container, register employmentAppointed job & refactor AppointNominee / Publish UseCases</name>
  <files>
    src/infrastructure/di/modules/employment.di.ts
    src/infrastructure/di/Container.ts
    src/core/jobs/handlers/employmentAppointed.job.ts
    src/core/jobs/services/JobDispatcherService.ts
    src/application/use-cases/employment/AppointNomineeUseCase.ts
    src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts
  </files>
  <action>
    1. Create `src/core/jobs/handlers/employmentAppointed.job.ts` (pure typed handler returning `Result<T, E>` per `background-jobs.md`, logging/dispatching post-appointment audit/notification side effects safely) and register `'employmentAppointed'` cleanly inside `JobDispatcherService.ts` typed job registry.
    2. Update `src/application/use-cases/employment/AppointNomineeUseCase.ts`:
       - Accept `ITransactionManager`, `WorkflowSpineEngine`, `IEmploymentRepository`, `EventBus`, and `JobDispatcherService` via DI constructor (zero module-level instantiation).
       - Validate input via `AppointNomineeSchema.safeParse()` (`post_title`, `unit_cd`, `joining_date`, optional `justification`, `idempotency_key` — failing closed on missing/invalid posting order data or `'UNIT-01'` hardcoding).
       - Implement **idempotency guard** using `idempotencyKey`: if application is already `'APPOINTED'` and matches the recorded appointment key (or already consumed via this request key), return `{ success: true, idempotent_replay: true, job_serial_no: existingApp.job_serial_no }`; if already `'APPOINTED'`/`'REJECTED'` otherwise, return 409 Conflict (`Result.fail`).
       - Inside `ITransactionManager.runInTransaction(async (tx) => { ... })`, delegate appointment **exclusively** via `AdvanceEmploymentWorkflowUseCase` / `WorkflowSpineEngine.route({ entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION, entityId: applicationId, action: 'APPOINT', actorId, actorRole, actorRoles, actorPermissions, justification, metadata: { post_title, unit_cd, joining_date, idempotency_key: idempotencyKey }, ... }, tx)` (**remove `:30` direct stored-proc bypass!** — Spine runs guards + Plan `16.04` `handleEmploymentTransition` which atomically executes `M115 appoint_nominee()` passing `(post_title, unit_cd, joining_date)`).
       - Reload/read persisted `job_serial_no` inside `tx`; fail closed if missing (`!updatedApp?.job_serial_no` -> throw/abort, **removing `out_serial_code || ''` at `:72`!**).
       - Emit `employmentConfig.eventTypes.APPOINTED` via `EventBus.publish(..., tx)` inside `tx` (`public.outbox_events`), and post-commit dispatch `'employmentAppointed'` via `Container.jobDispatcher.dispatch('employmentAppointed', ...)` (non-blocking, `background-jobs.md` compliant).
    3. Refactor `src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts`:
       - Replace `Math.floor(Date.now() / 1000)` (`:92`) with `nowEpoch()`.
       - Wrap `disbursement.workflow_freeze` insert (`freeze_type: employmentConfig.freezeType` = `'EMPLOYMENT_FROZEN'` per BR-8, replacing raw `'WEBSITE_PUBLICATION'`) + `publication_data` update + `WorkflowSpineEngine.route({ action: 'PUBLISH_NOTICE', ... }, tx)` + `EventBus.publish(..., tx)` inside **ONE** `ITransactionManager.runInTransaction(tx)` block (`:96–129` previously created freeze outside tx before route!).
    4. Update `src/infrastructure/di/modules/employment.di.ts` & `src/infrastructure/di/Container.ts`:
       - Export full employment module graph (`employmentRepository`, `applyEmploymentUseCase`, `publishEmploymentApplicationUseCase`, `appointNomineeUseCase`, `advanceEmploymentWorkflowUseCase`, `checkApplicationGatesUseCase`, `attachSignedFormAUseCase`, `revokeContributionUseCase`, `employmentLedgerTemporalService`), passing compatible args matching Plan `16.05` & `16.06` use-case constructors.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const u=fs.readFileSync('src/application/use-cases/employment/AppointNomineeUseCase.ts','utf8'); const p=fs.readFileSync('src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts','utf8'); const j=fs.readFileSync('src/core/jobs/services/JobDispatcherService.ts','utf8'); const di=fs.readFileSync('src/infrastructure/di/modules/employment.di.ts','utf8'); if(u.includes(\"|| ''\")||!u.includes('route(')||p.includes('Math.floor(Date.now()')||!j.includes('employmentAppointed')||!di.includes('appointNomineeUseCase')||!di.includes('attachSignedFormAUseCase')||!di.includes('revokeContributionUseCase')){process.exit(1);} console.log('DI, Job, Appoint & Publish UseCases verified');"` -> passes cleanly.
  </verify>
  <done>`employment.di.ts` + `Container` export all employment/nomination use cases (including `attachSignedFormAUseCase` & `revokeContributionUseCase`), `'employmentAppointed'` is registered in `JobDispatcherService`, `AppointNomineeUseCase` delegates strictly to Spine `'APPOINT'`, and `PublishEmploymentApplicationUseCase` creates `'EMPLOYMENT_FROZEN'` atomically inside Spine tx.</done>
</task>

<task type="auto">
  <name>Harden employment lifecycle routes (publish, appoint, PATCH [id], apply & citizen/apply)</name>
  <files>
    src/app/api/employment/[id]/publish/route.ts
    src/app/api/employment/[id]/appoint/route.ts
    src/app/api/employment/[id]/route.ts
    src/app/api/employment/apply/route.ts
    src/app/api/citizen/employment/apply/route.ts
  </files>
  <action>
    1. Harden `src/app/api/employment/[id]/publish/route.ts`:
       - Remove `:22–38` non-canonical role fallbacks (`'Admin'`, `'HQPersonnelOfficer'`, `'HQLandOfficer'`).
       - Guard via `authorizeApi(...)` + canonical `hasPermission`/`hasAnyRole(user, ['LAND_OFFICER_LRE', 'GM_LRE'])` + project/org scope check (`RoleHierarchyResolver` / HQ tier permission check).
       - Validate payload with shared `.strict()` Zod schema `.safeParse()`, invoke `Container.publishEmploymentApplicationUseCase`, audit-log action, and never return raw stack traces.
    2. Harden `src/app/api/employment/[id]/appoint/route.ts`:
       - Remove `:9` module-level `new AppointNomineeUseCase()` — resolve exclusively from `Container.appointNomineeUseCase`.
       - Enforce strict canonical `GM_LRE` role (`hasRole(user, 'GM_LRE')` + `hasPermission(user, 'employment.appoint')`) AND project/org-scope authorization (no `'Admin'`, `'DirectorPersonnel'`, or substring checks!).
       - Validate body via `AppointNomineeSchema.safeParse()` (`validation.md` — retaining `post_title`, `unit_cd`, `joining_date` `YYYY-MM-DD`, optional `justification`), extract optional/header `Idempotency-Key`, pass into `Container.appointNomineeUseCase.execute(...)`, map `P2002` / already-appointed conflicts to `409 Conflict`, and audit-log via `Container.auditService`.
    3. Refactor `src/app/api/employment/[id]/route.ts` (`PATCH`):
       - **Remove `:133–136` BR-29 justification fabrication/padding** — if transition requires justification (e.g. `REJECT`, deviation/override), reject missing/short justification with `400 Bad Request`.
       - **Remove `:147` and `:164` direct double `state` updates** — any workflow transition triggers strictly via `Container.advanceEmploymentWorkflowUseCase.execute(...)`.
       - For data-only edits: validate strictly with `PatchEmploymentApplicationSchema.safeParse()`, enforce **nominee core bio-data state lock once leaving `ACCEPTED`** (i.e., reject attempts to modify `nominee_name`, `nominee_pan`, `nominee_pan_hash`, `aadhaar_no`, `dob`, `nominee_gender` once `application.state` is `UNIT_VERIFICATION` or later — editable ONLY in `FORM_V_SUBMITTED` or `ACCEPTED`!), permit optional advisory `proposal_details` validation (`ProposalDraftSchema`: `recommended_unit_cd`, `recommended_post_title`, `proposal_notes` — NO `joining_date`) strictly in `'UNIT_VERIFICATION'` / `'PROPOSAL_DRAFTED'`, check project/org-scope authorization + canonical `hasPermission`, and audit-log before/after field diffs via `Container.auditService`.
    4. Harden `src/app/api/employment/apply/route.ts` and `src/app/api/citizen/employment/apply/route.ts`:
       - Remove `:33` and `:65–68` `OR` acreage threshold bypass (`pooledAcreage >= ...`) — validate pool readiness strictly through `Container.applyEmploymentUseCase` (`THRESHOLD_MET && apply_button_unlocked` + 100% active-contribution signed Form-A).
       - In `citizen/employment/apply/route.ts`: remove direct `db.*` writes (`service-layer.md`), remove hardcoded `'KOTALSHOLE'` project fallback (`:261` -> derive `proj_cd` cleanly from verified pool/project DB record or fail closed), preserve strict DEC-3 / DEC-38 citizen ownership (`pan_hash` / `citizen_id` check verified in Phase 15), validate payload with `ApplyEmploymentSchema.safeParse()`, and delegate strictly through `Container.applyEmploymentUseCase`.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const pr=fs.readFileSync('src/app/api/employment/[id]/publish/route.ts','utf8'); const ar=fs.readFileSync('src/app/api/employment/[id]/appoint/route.ts','utf8'); const idr=fs.readFileSync('src/app/api/employment/[id]/route.ts','utf8'); const sa=fs.readFileSync('src/app/api/employment/apply/route.ts','utf8'); const ca=fs.readFileSync('src/app/api/citizen/employment/apply/route.ts','utf8'); if(pr.includes('HQPersonnelOfficer')||pr.includes('HQLandOfficer')||ar.includes('new AppointNomineeUseCase')||!ar.includes('GM_LRE')||ca.includes('KOTALSHOLE')||idr.includes('padEnd(')||idr.includes('application.update')||sa.includes('>= 2')||ca.includes('>= 2')){console.error('Blocked pattern remained in employment route'); process.exit(1);} console.log('Employment routes verified');"` -> passes cleanly.
  </verify>
  <done>`publish`, `appoint`, `PATCH [id]`, `apply`, and `citizen/employment/apply` enforce canonical RBAC (`GM_LRE` / HQ L&RE / org scope / DEC-38 citizen ownership), zero BR-29 justification padding, bio-data lock from `UNIT_VERIFICATION` onwards, strict `THRESHOLD_MET && apply_button_unlocked`, and Container DI.</done>
</task>

<task type="auto">
  <name>Refactor Form-A upload/download & contribution revocation routes + strict nominee-pool schemas</name>
  <files>
    src/shared/schemas/nominee-pool.schema.ts
    src/app/api/claims/nomination-form-a/route.ts
    src/app/api/claims/nomination-form-a/download/route.ts
    src/app/api/nominee-pools/[id]/contribution/route.ts
  </files>
  <action>
    1. Update `src/shared/schemas/nominee-pool.schema.ts`:
       - Export strict `AttachSignedFormASchema` (`.strict()`: `pool_id` UUID, optional `contribution_id` UUID, `signed_form_a_doc_id` nullable UUID, optional `action?: z.enum(['attach', 'remove'])`, i18n `validation.*` messages; disallow non-null doc missing when `action === 'attach'`).
       - Tighten `RevokeContributionSchema` (`.strict()`: `contribution_id` UUID, `reason` min 10/20 matching statutory reason rule, optional `pool_id` UUID, all `validation.*` i18n keys).
    2. Refactor `PATCH /api/claims/nomination-form-a` (`src/app/api/claims/nomination-form-a/route.ts`):
       - Remove raw `db.file_attachment` mutation block (`:1149–1214`, `service-layer.md`).
       - Validate request payload via `AttachSignedFormASchema.safeParse()`.
       - Preserve `authorizeApi` + `getCurrentCitizen()` + **BR-57** landowner/candidate ownership checks cleanly before invoking `Container.attachSignedFormAUseCase.execute(...)` (passing `pool_id`, `contribution_id`, `signed_form_a_doc_id`, `action`, `actor_id`).
    3. Update `GET /api/claims/nomination-form-a/download/route.ts` (`:211–221`):
       - Pass explicit unsigned-draft discriminator (`module: 'GENERATED_FORM_A_DRAFT'` / draft tag in `uploadFileUseCase.execute(...)`) so unsigned blank Form-A PDFs generated for download NEVER pass `hasFormAAttachmentForPool()` or `formAUploaded(ctx)`.
    4. Harden `DELETE /api/nominee-pools/[id]/contribution/route.ts` (and verify `POST`):
       - Resolve `revokeContributionUseCase` & `submitFormAUseCase` cleanly from `@/infrastructure/di/Container`.
       - Validate body with `RevokeContributionSchema.safeParse()`, pass route param `pool_id: id` into `Container.revokeContributionUseCase.execute(...)`.
       - Enforce **BR-57** (citizen landowner/nominee ownership on pool/contribution when called by citizen) AND **BR-23** (staff project/unit/area org-scope authorization alongside `authorizeApi('pool.revoke_contribution')`), failing closed with 403 on cross-project/cross-citizen revocation attempts.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const np=fs.readFileSync('src/shared/schemas/nominee-pool.schema.ts','utf8'); const fa=fs.readFileSync('src/app/api/claims/nomination-form-a/route.ts','utf8'); const dl=fs.readFileSync('src/app/api/claims/nomination-form-a/download/route.ts','utf8'); const cr=fs.readFileSync('src/app/api/nominee-pools/[id]/contribution/route.ts','utf8'); if(!np.includes('AttachSignedFormASchema')||!fa.includes('attachSignedFormAUseCase')||fa.includes('db.file_attachment.')||!dl.includes('GENERATED_FORM_A_DRAFT')||!cr.includes('pool_id')){process.exit(1);} console.log('Form-A & Contribution routes verified');"` -> passes cleanly.
  </verify>
  <done>`PATCH /api/claims/nomination-form-a` validates `AttachSignedFormASchema` + `BR-57` and delegates to `AttachSignedFormAUseCase`, `download/route.ts` tags generated blank drafts `GENERATED_FORM_A_DRAFT`, and `DELETE /api/nominee-pools/[id]/contribution` enforces `RevokeContributionSchema` + `pool_id` + `BR-57`/`BR-23` scope checks.</done>
</task>

</tasks>

<verification>
1. `npx tsc --noEmit` succeeds cleanly across DI, jobs, schemas, use cases, and API routes.
2. Zero route handlers call `new *UseCase()`, mutate `db.file_attachment` directly, or write `employment.application.state` directly.
</verification>

<success_criteria>
All Employment & Form-A/Pool API routes execute through `Container` DI, enforce canonical RBAC (`GM_LRE` / HQ L&RE / `BR-23` org-scope / `BR-57` & `DEC-38` citizen ownership), isolate blank generated drafts from signed Form-A uploads, validate `.strict()` Zod schemas, and preserve single-writer Spine semantics.
</success_criteria>

<output>
After completion, create `.gsd/phases/16/16-06-SUMMARY.md`
</output>
