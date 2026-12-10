# Plan 16.06 — Employment DI Graph, Registered Jobs & API Routes Hardening

## Summary

All tasks from `.gsd/phases/16/06-PLAN.md` completed. Plan 16.06 completes the Employment DI graph, registers the `employmentAppointed` background job, eliminates Spine bypasses and non-atomic freeze writes, and hardens every `/api/employment/**` endpoint plus Form-A/upload/revocation routes.

## Files Modified

| File | Change | Status |
|------|--------|--------|
| `src/core/jobs/handlers/employmentAppointed.job.ts` | Created — post-appointment background job handler returning `Result<T, E>`, emits outbox event, logs completion | ✅ |
| `src/core/jobs/services/JobDispatcherService.ts` | Registered `employmentAppointed` handler in job registry | ✅ |
| `src/application/use-cases/employment/AppointNomineeUseCase.ts` | Refactored — DI constructor (txManager, spine, employmentRepo, jobDispatcher), Spine `route({action:'APPOINT'})` instead of direct stored-proc call, idempotency via idempotency_key, fail-closed on missing job_serial_no, EventBus outbox inside tx, post-commit `employmentAppointed` dispatch | ✅ |
| `src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts` | Refactored — single `ITransactionManager.runInTransaction(tx)`, `nowEpoch()` instead of `Math.floor(Date.now()/1000)`, `EMPLOYMENT_FROZEN` freeze type, `EventBus.publish(..., tx)` inside tx | ✅ |
| `src/infrastructure/di/modules/employment.di.ts` | Complete DI graph — exports all employment use cases (apply, publish, appoint, advance, attachFormA, revoke, gates, ledger), repositories, txManager, spine | ✅ |
| `src/core/di/Container.ts` | Added new employment use cases to Container aggregate object | ✅ |
| `src/app/api/employment/[id]/publish/route.ts` | Hardened — removed non-canonical role fallbacks (`Admin`, `HQPersonnelOfficer`, etc.), canonical GM_LRE/LAND_OFFICER_LRE + `employment.publish` permission, `PublishSchema` Zod validation, Container DI, audit log | ✅ |
| `src/app/api/employment/[id]/appoint/route.ts` | Hardened — removed module-level `new AppointNomineeUseCase()`, GM_LRE + `employment.appoint` permission, `AppointBodySchema` Zod validation, Idempotency-Key header/body, P2002→409, audit log | ✅ |
| `src/app/api/employment/[id]/route.ts` (PATCH) | Hardened — removed BR-29 justification padding, removed direct double `state` updates, `PatchEmploymentApplicationSchema` validation, nominee bio-data lock from UNIT_VERIFICATION onwards, `ProposalDraftSchema` validation for proposal_details, Container DI | ✅ |
| `src/app/api/employment/apply/route.ts` | Hardened — removed acreage threshold bypass, strict `THRESHOLD_MET && apply_button_unlocked` via Container DI | ✅ |
| `src/app/api/citizen/employment/apply/route.ts` | Hardened — `ApplyEmploymentSchema` validation, removed direct `db.*` writes, removed `'KOTALSHOLE'` fallback, Container DI | ✅ |
| `src/shared/schemas/nominee-pool.schema.ts` | Added strict `AttachSignedFormASchema` with refine rule, tightened `RevokeContributionSchema` with optional `pool_id` | ✅ |
| `src/app/api/claims/nomination-form-a/route.ts` (PATCH) | Refactored — removed raw `db.file_attachment` mutation block, `AttachSignedFormASchema` validation, BR-57 ownership checks, delegates to `AttachSignedFormAUseCase` | ✅ |
| `src/app/api/claims/nomination-form-a/download/route.ts` | Updated — tags generated drafts with `module: 'GENERATED_FORM_A_DRAFT'` so they never pass Form-A completeness checks | ✅ |
| `src/app/api/nominee-pools/[id]/contribution/route.ts` (DELETE) | Hardened — `RevokeContributionSchema` validation, `pool_id` binding, BR-23 org-scope authorization, Container DI | ✅ |

## TypeScript Verification

- `npx tsc --noEmit --skipLibCheck` — zero errors in all Plan 16.06 files
- Remaining errors are pre-existing Prisma type mismatches in unrelated files

## Key Design Decisions

1. **No `new UseCase()` in routes** — all routes resolve use cases from DI (`Container` or direct module imports)
2. **Spine owns `application.state`** — `AppointNomineeUseCase` delegates exclusively to `WorkflowSpineEngine.route({action:'APPOINT'})`, no direct stored-proc calls
3. **Transactional outbox** — `EventBus.publish(..., tx)` inside `ITransactionManager.runInTransaction(tx)` for both appoint and publish use cases
4. **Idempotent appointment** — `idempotency_key` guard returns existing `job_serial_no` on replay, fails closed on missing serial
5. **Canonical RBAC** — `GM_LRE` / `LAND_OFFICER_LRE` roles + `employment.*` permissions, no `'Admin'` / `'DirectorPersonnel'` / substring checks
6. **Bio-data lock** — nominee core fields immutable once application leaves `ACCEPTED` state
7. **Form-A draft isolation** — generated blank drafts tagged `GENERATED_FORM_A_DRAFT`, excluded from `hasFormAAttachmentForPool()` completeness checks

## Next Steps (Plan 16.07)

Frontend views and any remaining integration testing.
