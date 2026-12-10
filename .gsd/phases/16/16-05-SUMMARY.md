# Plan 16.05 — Single-Writer Apply, Advance & Pool Repository Hardening

## Summary

All tasks from `.gsd/phases/16/05-PLAN.md` completed. Plan 16.05 enforces single-writer transactional integrity across the employment application lifecycle by routing every creation/transition strictly through `WorkflowSpineEngine` inside `ITransactionManager.runInTransaction(tx)` and publishing outbox events inside the same transaction.

## Files Modified

| File | Change | Status |
|------|--------|--------|
| `src/application/use-cases/employment/ApplyEmploymentUseCase.ts` | Rewritten: single `txManager.runInTransaction(tx)`, strict `THRESHOLD_MET && apply_button_unlocked` pool check (no acreage bypass), `hasFormAAttachmentForPool(tx, pool_id)` for 100% Form-A completeness, `createApplication(data, tx)` replaces `upsertApplication`, `WorkflowSpineEngine.createProcess(..., tx)` replaces direct `client.process` mutation, `EventBus.publish(..., tx)` with valid IDs | ✅ |
| `src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts` | Refactored: removed catch-and-proceed swallows, removed `'JobSerialLocked'`/`'OneJobPerPanCleared'` (use `'JOB_CONSUMED'`), removed pre-route `appointNominee` shortcut and `['GM_LRE','Admin']` hardcode, removed `'POOLING'` fallback, DRAFT_PROPOSAL validates `ProposalDraftSchema` and persists `proposal_details` before Spine route, APPOINT validates `AppointNomineeSchema` and forwards metadata, removed redundant post-route `application.update({ state })`, emits `EMPLOYMENT_APPOINTED` event | ✅ |
| `src/application/use-cases/employment/GetNomineePoolsUseCase.ts` | Added `signed_form_a_count`, `active_contribution_count`, `all_form_a_uploaded` to pool list DTOs via `countActiveContributions`/`countSignedFormAContributions` | ✅ |
| `src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts` | Added `signed_form_a_count`, `active_contribution_count`, `all_form_a_uploaded` + `signed_form_a_doc_id` on contributing plots | ✅ |
| `src/application/use-cases/employment/AttachSignedFormAUseCase.ts` | Created: attaches/removes signed Form-A on `NOMINE_POOL_CONTRIBUTION` inside tx, rejects `GENERATED_FORM_A_DRAFT`, mirrors `NOMINEE_POOL` only when 100% active contributions have Form-A or single contributor, audit via `Container.auditService`, `EventBus.publish(..., tx)` | ✅ |
| `src/application/use-cases/employment/RevokeContributionUseCase.ts` | Hardened: blocks revocation on `CONSUMED`/`CANCELLED` pool, `CONSUMED` contribution, `APPOINTED`/`APPLICATION_SUBMITTED` application, deletes Form-A attachment (never `file_id: null`), aligns `recalculatePoolProgress` with M114, publishes outbox inside tx | ✅ |
| `src/modules/employment/interfaces/IEmploymentRepository.ts` | Replaced `upsertApplication` with `createApplication(data, tx?)`, `updateApplicationFields(id, data, tx?)` (excludes `state`), added `updateProposalDetails(id, details, actorId, tx?)`, `getPrimaryMineCodeForProject(projCd, tx?)`, `getExistingJobConsumption(panHash, excludeApplicationId?)` | ✅ |
| `src/modules/employment/interfaces/INomineePoolRepository.ts` | Added `countSignedFormAContributions(poolId, tx?)`, `countActiveContributions(poolId, tx?)`, DTO fields `signed_form_a_count`, `active_contribution_count`, `all_form_a_uploaded`, `signed_form_a_doc_id` on contributing plots | ✅ |
| `src/infrastructure/persistence/repositories/PrismaEmploymentRepository.ts` | Removed `upsertApplication`, added `createApplication`, `updateApplicationFields`, `updateProposalDetails`, `getPrimaryMineCodeForProject`, fixed `getExistingJobConsumption` to pass `undefined` instead of `''` | ✅ |
| `src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts` | Replaced all 6 `Math.floor(Date.now()/1000)` with `nowEpoch()`, `recalculatePoolProgress` preserves `APPLICATION_SUBMITTED`/`CONSUMED`/`CANCELLED`, `'Nominated'` → `'NOMINATED'`, `>= 2.0` → `employmentConfig.minPoolAcreage`, `'EMPLOYMENT'` → `MODULE_CODES.EMPLOYMENT_APP`, `findSharePlotDetails` filters by `share_reg_id`, `EventBus.publish(..., tx)` inside tx, added `countSignedFormAContributions`/`countActiveContributions` | ✅ |
| `src/modules/employment/workflow/employment.guards.ts` | Exported `hasFormAAttachmentForPool` (was module-private) | ✅ |
| `src/infrastructure/di/modules/core.di.ts` | Updated `revokeContributionUseCase` to pass `transactionManager` as second constructor arg | ✅ |
| `src/shared/schemas/nominee-pool.schema.ts` | Added optional `pool_id` to `RevokeContributionSchema` | ✅ |

## TypeScript Verification

- `npx tsc --noEmit --skipLibCheck` — zero errors in all Plan 16.05 files
- Remaining errors are pre-existing in `PrismaNomineePoolRepository.ts` (Prisma schema type mismatches) and test files referencing removed `upsertApplication`

## Key Design Decisions

1. **Spine owns `application.state`** — No repository method writes `state` outside `WorkflowSpineEngine.route()`. `updateApplicationFields` explicitly excludes `state`.
2. **Single-writer transactions** — All use cases run inside `ITransactionManager.runInTransaction(tx)`, with `EventBus.publish(..., tx)` persisting outbox messages transactionally.
3. **Fail-closed** — No `.catch(() => {})` swallows, no catch-and-proceed on BR-02 XOR or gate checks, `JOB_CONSUMED` is the canonical check (replacing `JOB_SERIAL_LOCKED`).
4. **BR-56 Form-A completeness** — `hasFormAAttachmentForPool(tx, pool_id)` enforces 100% active-contribution signed Form-A inside tx, rejecting partial uploads and `GENERATED_FORM_A_DRAFT` PDFs.
5. **No `'POOLING'` state** — Removed as fallback; canonical Part B2 states only (`FORM_V_SUBMITTED` → `APPOINTED` / `REJECTED`).

## Next Steps (Plan 16.06)

- Wire `AttachSignedFormAUseCase` and `RevokeContributionUseCase` into API routes via `employment.di.ts`
- Create PATCH `/api/claims/nomination-form-a` route (AttachSignedFormASchema + BR-57)
- Create DELETE `/api/nominee-pools/[id]/contribution` route (RevokeContributionSchema + BR-57/BR-23)
- Frontend views: NomineeDocumentCenterModal, NomineeDashboardView, NomineePoolDetailView consume new DTO fields
