---
phase: 16
plan: "05"
type: execute
wave: 3
depends_on:
  - "16.03"
  - "16.04"
files_modified:
  - src/application/use-cases/employment/ApplyEmploymentUseCase.ts
  - src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts
  - src/application/use-cases/employment/AttachSignedFormAUseCase.ts
  - src/application/use-cases/employment/RevokeContributionUseCase.ts
  - src/application/use-cases/employment/GetNomineePoolsUseCase.ts
  - src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts
  - src/modules/employment/interfaces/IEmploymentRepository.ts
  - src/modules/employment/interfaces/INomineePoolRepository.ts
  - src/infrastructure/persistence/repositories/PrismaEmploymentRepository.ts
  - src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "ApplyEmploymentUseCase executes inside ONE ITransactionManager.runInTransaction(tx), enforces strict pool.status === 'THRESHOLD_MET' && pool.apply_button_unlocked (zero OR acreage bypass) AND 100% active-contribution signed Form-A completeness via shared hasFormAAttachmentForPool(tx, pool_id) (BR-56, rejecting 1-of-2 partial uploads & GENERATED_FORM_A_DRAFT PDFs), fails closed on BR-02 XOR checks, removes upsertApplication check-then-write races (mapping P2002 on uq_emp_app_pool_active / uq_entitlement_ledger_job_consumed_pan to 409 Conflict), transitions pool to 'APPLICATION_SUBMITTED' without .catch(() => {}), delegates workflow initialization solely to WorkflowSpineEngine.createProcess(FORM_V_SUBMITTED, tx) (zero direct client.process mutation), and calls EventBus.publish(..., tx) with persisted application.id and pool_id (never undefined)."
    - "AdvanceEmploymentWorkflowUseCase fails closed on XOR/DP mode errors (removing catch-and-proceed at :101-138), uses canonical 'JOB_CONSUMED' check, delegates all transitions (including DRAFT_PROPOSAL at UNIT_VERIFICATION -> PROPOSAL_DRAFTED with advisory ProposalDraftSchema persistence inside tx, and APPOINT at WEBSITE_PUBLICATION -> APPOINTED forwarding post_title/unit_cd/joining_date into handleEmploymentTransition without pre-route appointNominee or ['GM_LRE','Admin'] hardcode) exclusively to WorkflowSpineEngine.route(..., tx), drops 'POOLING' initialization & redundant post-route application.update({ state }), and emits 'EMPLOYMENT_APPOINTED'."
    - "AttachSignedFormAUseCase runs inside ITransactionManager: verifies file_record exists and is not GENERATED_FORM_A_DRAFT, blocks CONSUMED/CANCELLED pools and REVOKED/CONSUMED contributions, attaches NOMINEE_POOL_CONTRIBUTION without mirroring NOMINEE_POOL on partial multi-owner uploads (mirrors only when activeContribs.length <= 1 OR 100% ACTIVE contributions have signed Form-A), supports clean remove/replace (deleting/unlinking attachment + clearing partial NOMINEE_POOL mirror, never writing file_id: null), audits via Container.auditService, and publishes EventBus.publish(..., tx)."
    - "RevokeContributionUseCase and PrismaNomineePoolRepository.revokeContribution run inside ITransactionManager: validate pool_id scope if supplied, block revocation on CONSUMED contribution/pool or APPOINTED / active APPLICATION_SUBMITTED application, delete/unlink revoked contribution's Form-A attachment (clearing stale NOMINEE_POOL mirror if incomplete), align recalculatePoolProgress() with M114 fn_update_pool_progress() (preserving APPLICATION_SUBMITTED/CONSUMED/CANCELLED, downgrading THRESHOLD_MET->FORMING below minPoolAcreage), use nowEpoch(), and emit EventBus.publish(..., tx)."
    - "GetNomineePoolsUseCase and GetNomineePoolDetailUseCase compute signed_form_a_count, active_contribution_count, and all_form_a_uploaded in DTOs while preserving M114's 5-state chk_pool_status (never inventing FORM_A_COLLECTED or POOLING DB statuses)."
    - "PrismaEmploymentRepository removes non-tx race-prone upsertApplication, adds getPrimaryMineCodeForProject helper (reading master.project_mine.mine_cd instead of hardcoded 'UNIT-01'), and never overwrites employment.application.state outside Spine; PrismaNomineePoolRepository fixes all 6 Math.floor(Date.now()/1000) calls, preserves APPLICATION_SUBMITTED, converts 'Nominated'->'NOMINATED', replaces >= 2.0 & 'EMPLOYMENT', scopes getNominationFormDOverview, and fixes findSharePlotDetails (:1627) to filter by share_reg_id."
  artifacts:
    - "src/application/use-cases/employment/ApplyEmploymentUseCase.ts"
    - "src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts"
    - "src/application/use-cases/employment/AttachSignedFormAUseCase.ts"
    - "src/application/use-cases/employment/RevokeContributionUseCase.ts"
    - "src/application/use-cases/employment/GetNomineePoolsUseCase.ts"
    - "src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts"
    - "src/modules/employment/interfaces/IEmploymentRepository.ts"
    - "src/modules/employment/interfaces/INomineePoolRepository.ts"
    - "src/infrastructure/persistence/repositories/PrismaEmploymentRepository.ts"
    - "src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts"
  key_links:
    - "ApplyEmploymentUseCase reuses shared hasFormAAttachmentForPool(tx, poolId) from src/modules/employment/workflow/employment.guards.ts (Plan 16.03) inside tx so submit & Spine transition enforce identical BR-56 multi-landowner Form-A rules."
    - "AttachSignedFormAUseCase and RevokeContributionUseCase coordinate cleanly inside ITransactionManager + EventBus.publish(..., tx) -> public.outbox_events and are wired into Plan 16.06 routes via employment.di.ts."
    - "AdvanceEmploymentWorkflowUseCase handles DRAFT_PROPOSAL (UNIT_VERIFICATION -> PROPOSAL_DRAFTED) by persisting validated advisory ProposalDraftSchema (auto-prefilled recommended_unit_cd from project_mine.mine_cd, recommended_post_title default 'General Mazdoor (Cat-I)', no joining_date) inside tx, and handles APPOINT (WEBSITE_PUBLICATION -> APPOINTED) by passing AppointNomineeSchema fields (post_title, unit_cd, joining_date) to handleEmploymentTransition on the same tx."
    - "Constructor parameters remain DI-compatible with Plan 16.06 employment.di.ts wiring (optional trailing params defaulting cleanly to Container singletons where needed)."
---

# Plan 16.05: Single-Writer Apply, Advance & Pool Repository Hardening

<objective>
Enforce single-writer transactional integrity across `ApplyEmploymentUseCase`, `AdvanceEmploymentWorkflowUseCase`, `PrismaEmploymentRepository`, and `PrismaNomineePoolRepository` by routing every application lifecycle creation/transition strictly through `WorkflowSpineEngine` inside `ITransactionManager.runInTransaction(tx)` and publishing outbox events (`public.outbox_events`) inside the same transaction.

Purpose: Eliminate multi-writer `application.state` races, catch-and-proceed swallows, `undefined` outbox payload IDs, non-atomic pool/process mutations, raw `Date.now()`, mixed-case states, and broken repository queries.
Output: Atomic `ApplyEmploymentUseCase`, Spine-pure `AdvanceEmploymentWorkflowUseCase`, and hardened employment/nominee-pool repositories + interfaces.
</objective>

<context>
Load these files for context:
- .gsd/phases/16/RESEARCH.md (Discrepancies D2, D3, D6; Sections 3.1, 3.3, 4.2)
- .agents/rules/service-layer.md
- .agents/rules/workflow-state-naming.md
- AGENTS.md (Single Source of Truth RBAC, Config constants, DEC-22 EventBus outbox)
- src/application/use-cases/employment/ApplyEmploymentUseCase.ts
- src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts
- src/modules/employment/interfaces/IEmploymentRepository.ts
- src/modules/employment/interfaces/INomineePoolRepository.ts
- src/infrastructure/persistence/repositories/PrismaEmploymentRepository.ts
- src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts
- src/core/workflow/spine/engine.ts
- src/core/notifications/EventBus.ts
</context>

<tasks>

<task type="auto">
  <name>Rewrite ApplyEmploymentUseCase around single tx, Spine createProcess, strict pool check & outbox IDs</name>
  <files>
    src/application/use-cases/employment/ApplyEmploymentUseCase.ts
  </files>
  <action>
    1. Keep constructor DI-compatible with `employment.di.ts` (if `ITransactionManager` / `WorkflowSpineEngine` / `EventBus` are optional trailing args, default cleanly via lazy Container/singleton lookup or clean injection completed in Plan `16.06`).
    2. Enforce strict fail-closed entry checks:
       - Remove `:68–70` catch-and-proceed on BR-02 XOR check — any XOR check failure or conflict aborts immediately with typed `Result.fail` (409/422).
       - Remove `:81–83` `|| pooledAcreage >= ...` bypass — require strict `pool.status === employmentConfig.poolStatuses.THRESHOLD_MET && Boolean(pool.apply_button_unlocked)` **AND** verify 100% active-contribution signed Form-A completeness inside tx via shared `hasFormAAttachmentForPool(tx, pool.pool_id)` (from Plan `16.03` `employment.guards.ts` — rejecting partial 1-of-2 uploads and `GENERATED_FORM_A_DRAFT` blank downloads while ignoring `REVOKED` siblings).
       - Fix `:175` `getExistingJobConsumption` so `excludeApplicationId` is omitted/`undefined` instead of empty string `''`, and check canonical `JOB_CONSUMED` (replacing obsolete `'JOB_SERIAL_LOCKED'` at `:187`).
    3. Execute creation atomically inside `ITransactionManager.runInTransaction(async (tx) => { ... })`:
       - Create `employment.application` directly via `employmentRepo.createApplication(..., tx)` (zero non-tx `upsertApplication` check-then-write race, and catch Prisma `P2002` cleanly to return 409 Conflict when `uq_emp_app_pool_active` or `uq_entitlement_ledger_job_consumed_pan` fires).
       - Transition `employment.nominee_pool` inside `tx` to `status = employmentConfig.poolStatuses.APPLICATION_SUBMITTED`, `apply_button_unlocked = false`, `updt_ts = nowEpoch()` (**remove `.catch(() => {})` at `:217`** — pool lock failure must roll back application creation!).
       - Initialize workflow process exclusively via `WorkflowSpineEngine.createProcess({ entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION, entityId: createdApp.id, initialState: 'FORM_V_SUBMITTED', actorId, actorRole, ... }, tx)` (**remove `:224–265` direct `client.process` mutation and `console.warn`!**).
       - Publish `employmentConfig.eventTypes.SUBMITTED` via `EventBus.publish({ eventType: employmentConfig.eventTypes.SUBMITTED, payload: { application_id: createdApp.id, pool_id: pool.pool_id, ... } }, tx)` fixing `:285, :291` where `application.id`/`pool.id` were `undefined`!
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const s=fs.readFileSync('src/application/use-cases/employment/ApplyEmploymentUseCase.ts','utf8'); if(s.includes('JOB_SERIAL_LOCKED')||s.includes('upsertApplication')||s.includes('.catch(() => {})')||s.includes('console.warn')||!s.includes('createProcess')||!s.includes('hasFormAAttachmentForPool')){process.exit(1);} console.log('ApplyEmploymentUseCase verified');"` -> passes cleanly.
  </verify>
  <done>`ApplyEmploymentUseCase` runs atomically inside `ITransactionManager`, enforces `THRESHOLD_MET && apply_button_unlocked`, fails closed on XOR, creates workflow process strictly through Spine `createProcess`, maps `P2002` to Conflict, and emits valid IDs inside `tx` outbox.</done>
</task>

<task type="auto">
  <name>Refactor AdvanceEmploymentWorkflowUseCase & add Form-A completeness DTOs in GetNomineePools/Detail UseCases</name>
  <files>
    src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts
    src/application/use-cases/employment/GetNomineePoolsUseCase.ts
    src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts
  </files>
  <action>
    1. Refactor `AdvanceEmploymentWorkflowUseCase.ts`:
       - Remove all catch-and-proceed blocks (`:101–138` on BR-02 XOR / Director Personnel sanction checks) — errors and unmet preconditions must return `Result.fail` and fail closed.
       - Replace `'JobSerialLocked'` (`:143`) and `'OneJobPerPanCleared'` with canonical `'JOB_CONSUMED'` check via repository / ledger lookup.
       - Remove `:188–221` pre-route `appointNominee` shortcut and `['GM_LRE', 'Admin']` hardcoded role array (`:193`) — `WorkflowSpineEngine.route()` owns role enforcement (`GM_LRE`), Spine guards (`eightGatesPass`, `boardSanctionsCleared`), and atomic `handleEmploymentTransition` (`appoint_nominee()` inside `ctx.tx`) from Plan `16.04`.
       - Remove `:244` stale `'POOLING'` fallback when initializing a missing process — if process record is absent, fail closed (or only allow clean backfill matching persisted `application.state` when explicitly authorized via reconciliation, never resetting to `'POOLING'`).
       - Run `ITransactionManager.runInTransaction(async (tx) => { ... })`:
         - If action is `'DRAFT_PROPOSAL'` (`UNIT_VERIFICATION -> PROPOSAL_DRAFTED`), validate optional advisory fields via `ProposalDraftSchema.safeParse()` (`validation.md`, auto-filling `recommended_unit_cd` from `employmentRepo.getPrimaryMineCodeForProject(proj_cd, tx)` and `recommended_post_title` from `employmentConfig.defaultPostTitle` if omitted; never accepting `joining_date`) and persist ONLY `proposal_details`, `updt_by`, `updt_ts = nowEpoch()` on `employment.application` inside `tx` **before** calling `WorkflowSpineEngine.route(..., tx)`.
         - If action is `'APPOINT'` (`WEBSITE_PUBLICATION -> APPOINTED`), validate `(post_title, unit_cd, joining_date)` via `AppointNomineeSchema.safeParse()` (`validation.md`) and pass `{ post_title, unit_cd, joining_date, idempotency_key }` in `WorkflowSpineEngine.route(..., tx)` metadata so `handleEmploymentTransition` forwards them into `M115 employment.appoint_nominee()`.
         - Call `WorkflowSpineEngine.route({ entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION, entityId: applicationId, action, actorId, actorRole, actorRoles, actorPermissions, justification, remarks, metadata, ... }, tx)`.
         - **Remove `:272–287` redundant post-route `application.update({ state })`** (Spine owns `application.state` unconditionally!).
         - When transitioning to `'APPOINTED'`, emit canonical `employmentConfig.eventTypes.APPOINTED` (`'EMPLOYMENT_APPOINTED'`, replacing `'NOMINEE_APPOINTED'` at `:293`) via `EventBus.publish(..., tx)` inside `tx`.
    2. Update `GetNomineePoolsUseCase.ts` & `GetNomineePoolDetailUseCase.ts`:
       - Compute and expose `signed_form_a_count`, `active_contribution_count`, and `all_form_a_uploaded` (`boolean`) cleanly in pool list & pool detail DTOs (excluding `REVOKED` contributions and excluding `GENERATED_FORM_A_DRAFT` downloads; preserving `CANCELLED` alongside `CONSUMED`, `APPLICATION_SUBMITTED`, `THRESHOLD_MET`, `FORMING` — keep `M114`'s 5-state `chk_pool_status` strictly intact without inventing `'FORM_A_COLLECTED'` or `'POOLING'` DB statuses!).
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const s=fs.readFileSync('src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts','utf8'); const gp=fs.readFileSync('src/application/use-cases/employment/GetNomineePoolsUseCase.ts','utf8'); const gd=fs.readFileSync('src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts','utf8'); if(s.includes('JobSerialLocked')||s.includes('OneJobPerPanCleared')||s.includes('NOMINEE_APPOINTED')||s.includes('POOLING')||s.includes(\"'Admin'\")||!gp.includes('all_form_a_uploaded')||!gd.includes('all_form_a_uploaded')){process.exit(1);} console.log('Advance & Pool Query UseCases verified');"` -> passes cleanly.
  </verify>
  <done>`AdvanceEmploymentWorkflowUseCase` drops catch-and-proceed swallows & pre-route shortcuts, handles advisory `PROPOSAL_DRAFTED` & `APPOINT` forwarding cleanly inside Spine tx, and `GetNomineePoolsUseCase` / `GetNomineePoolDetailUseCase` expose `signed_form_a_count`, `active_contribution_count`, and `all_form_a_uploaded`.</done>
</task>

<task type="auto">
  <name>Create AttachSignedFormAUseCase, harden RevokeContributionUseCase & harden Employment/Pool repositories</name>
  <files>
    src/application/use-cases/employment/AttachSignedFormAUseCase.ts
    src/application/use-cases/employment/RevokeContributionUseCase.ts
    src/modules/employment/interfaces/IEmploymentRepository.ts
    src/modules/employment/interfaces/INomineePoolRepository.ts
    src/infrastructure/persistence/repositories/PrismaEmploymentRepository.ts
    src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts
  </files>
  <action>
    1. Create Clean Architecture `src/application/use-cases/employment/AttachSignedFormAUseCase.ts` running inside `ITransactionManager.runInTransaction(async (tx) => { ... })`:
       - Verify pool exists and `pool.status` is NOT `'CONSUMED'` or `'CANCELLED'`.
       - When attaching (`action !== 'remove' && signed_form_a_doc_id`): verify `file_record` exists (`file_id`), is NOT tagged/stored as `GENERATED_FORM_A_DRAFT`, and if `contribution_id` is targeted, verify target contribution belongs to `pool_id` and has `status === 'ACTIVE'` (reject `'REVOKED'` or `'CONSUMED'` with `Result.fail`).
       - Upsert `file_attachment` for `CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION` (`contribution_id`). **Stop auto-mirroring `NOMINEE_POOL` on the first partial landowner upload** (`route.ts:1189` bug) — upsert `NOMINEE_POOL` `file_attachment` mirror **ONLY** when legacy `activeContribs.length <= 1` OR **100%** of `ACTIVE` contributions now have a signed Form-A attached!
       - When removing (`signed_form_a_doc_id === null || action === 'remove'`): delete/unlink the caller's `NOMINEE_POOL_CONTRIBUTION` `file_attachment` (NEVER write `file_id: null`!) and delete/clear any `NOMINEE_POOL` mirror attachment if pool completeness drops below 100%.
       - Audit via `Container.auditService` and publish `EventBus.publish(..., tx)` (`public.outbox_events`).
    2. Harden `src/application/use-cases/employment/RevokeContributionUseCase.ts` & `PrismaNomineePoolRepository.revokeContribution(...)`:
       - Validate optional `pool_id` match (`contribution.pool_id === request.pool_id`) when called from `/api/nominee-pools/[id]/contribution` (`DELETE`), plus `RevokeContributionSchema.safeParse()`.
       - Execute inside `ITransactionManager.runInTransaction(async (tx) => { ... })`:
         - Block revocation if `contribution.status === 'CONSUMED'`, `pool.status === 'CONSUMED'`, or linked `employment.application.state === 'APPOINTED'`.
         - If an active non-terminal application (`pool.status === 'APPLICATION_SUBMITTED'`) exists: block revocation until application is returned/rejected (failing cleanly with typed error so in-flight employment scrutiny cannot lose underlying pooled land; keep `CheckApplicationGatesUseCase` Gate 1/2 failing closed as defense-in-depth).
         - Delete/unlink the revoked contribution's `NOMINEE_POOL_CONTRIBUTION` Form-A `file_attachment` (and delete/clear any stale `NOMINEE_POOL` mirror if remaining `ACTIVE` contributions drop below 100% signed Form-A completeness) so revoked documents never satisfy `formAUploaded`.
         - Align `recalculatePoolProgress(poolId, tx)` with `M114` `fn_update_pool_progress()` (preserving `'APPLICATION_SUBMITTED'`, `'CONSUMED'`, `'CANCELLED'`; downgrading `'THRESHOLD_MET' -> 'FORMING'` if active acreage `< employmentConfig.minPoolAcreage`; `nowEpoch()`; `EventBus.publish(..., tx)`).
    3. Update `IEmploymentRepository.ts` & `PrismaEmploymentRepository.ts`:
       - Replace check-then-write `upsertApplication` (`:197`) with tx-aware `createApplication(data, tx?)` and data-only `updateApplicationFields(id, data, tx?)` (explicitly excluding `state` so no repository method acts as an unregulated state writer outside Spine; provide `updateProposalDetails(id, details, actorId, tx?)` and `getPrimaryMineCodeForProject(projCd, tx?)` querying `master.project_mine.mine_cd`).
       - Add optional `tx?: DbClient` support cleanly across read/write methods used inside transactions (`findById`, `getExistingJobConsumption`, etc.) and ensure `getExistingJobConsumption` queries `delta_type: 'JOB_CONSUMED'` without empty string `''`.
    4. Update `INomineePoolRepository.ts` & `PrismaNomineePoolRepository.ts`:
       - Replace ALL 6 occurrences of raw `BigInt(Math.floor(Date.now() / 1000))` (`:137, :150, :192, :297, :300, :322`) with `nowEpoch()`.
       - Fix `:178–184` pool recomputation logic so pools in `APPLICATION_SUBMITTED`, `CONSUMED`, or `CANCELLED` NEVER get overwritten back to `THRESHOLD_MET`.
       - Expose active-contribution Form-A attachment lookup queries (excluding `REVOKED` & `GENERATED_FORM_A_DRAFT`) for `GetNomineePoolsUseCase` & `GetNomineePoolDetailUseCase`.
       - Pass `tx` into `EventBus.publish(..., tx)` (`:199`) inside transaction boundaries; fix `:574` mixed-case `'Nominated'` -> `'NOMINATED'`, `:726` `>= 2.0` -> `employmentConfig.minPoolAcreage`, `:868` `'EMPLOYMENT'` -> `MODULE_CODES.EMPLOYMENT_APP`, optimize `getNominationFormDOverview` (`:877–1057`), and fix `findSharePlotDetails` (`:1627`) `{ id }` -> `{ share_reg_id }`.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const a=fs.readFileSync('src/application/use-cases/employment/AttachSignedFormAUseCase.ts','utf8'); const r=fs.readFileSync('src/application/use-cases/employment/RevokeContributionUseCase.ts','utf8'); const e=fs.readFileSync('src/infrastructure/persistence/repositories/PrismaEmploymentRepository.ts','utf8'); const p=fs.readFileSync('src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts','utf8'); if(!a.includes('NOMINEE_POOL_CONTRIBUTION')||!a.includes('GENERATED_FORM_A_DRAFT')||e.includes('upsertApplication')||p.includes('Math.floor(Date.now()')||p.includes(\"'Nominated'\")||p.includes(\"'EMPLOYMENT'\")||!p.includes('APPLICATION_SUBMITTED')){process.exit(1);} console.log('Form-A, Revoke & Repositories verified');"` -> passes cleanly.
  </verify>
  <done>`AttachSignedFormAUseCase` enforces active-contribution Form-A upload/removal without premature pool mirroring, `RevokeContributionUseCase` blocks `CONSUMED`/`APPOINTED`/`APPLICATION_SUBMITTED` & cleans orphaned attachments, and both repositories enforce `tx` + `nowEpoch()` + canonical statuses.</done>
</task>

</tasks>

<verification>
1. `npx tsc --noEmit` passes cleanly across updated use cases, interfaces, and repositories.
2. Zero occurrences of `upsertApplication`, `JOB_SERIAL_LOCKED`, `JobSerialLocked`, `NOMINEE_APPOINTED`, `'Nominated'`, `Math.floor(Date.now()`, or silent `.catch(() => {})` remain in these 6 files.
</verification>

<success_criteria>
Application submission (`ApplyEmploymentUseCase`), stage advancement (`AdvanceEmploymentWorkflowUseCase`), and repositories execute as single-writer atomic transactions with `WorkflowSpineEngine` owning `application.state` and `EventBus.publish(..., tx)` persisting outbox messages transactionally.
</success_criteria>

<output>
After completion, create `.gsd/phases/16/16-05-SUMMARY.md`
</output>
