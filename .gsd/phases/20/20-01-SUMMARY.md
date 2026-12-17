---
phase: 20
plan: 01
completed_at: 2026-12-17T16:45:00+05:30
---

# Summary: Phase 20 Plan 01 — Repository & Optimized Batch Query + `FormAResolver` Rectification

## Results
- 3 tasks completed with atomic per-task commits (`9a12907b`, `3df46e9f`, `2823a610`).
- Zero `@/lib/db` imports, zero `$queryRawUnsafe` queries, zero `public.nominee_pool` queries, zero phantom columns, zero hardcoded statutory/business strings, and consistent `LandLoserName` casing in `FormAResolver.ts`.
- All targeted unit tests passed (`FormAResolver.test.ts` 7/7, `nomination-form-a-download-route.test.ts` 6/6, `FormVIIAdjacentColliery.test.ts` 4/4, `audit.test.ts` 3/3, `StatutoryResolversPhase3.test.ts` 13/13).
- Zero TypeScript errors across all modified and created files (`npx tsc --noEmit` only reported one pre-existing unrelated error in `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)`).

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Add `FORM_A` Config Mappings & Batched `getFormAContext` / `getFileStoragePath` on `IDocumentQueryService` / `PrismaDocumentQueryService` | `9a12907b` | ✅ |
| 2 | Rectify `FormAResolver` (Zero Phantom Columns, Zero Hardcoding, Consistent Casing, DI) + Wire `ResolverRegistry` & `document-engine.di.ts` | `3df46e9f` | ✅ |
| 3 | Wire DI & PII Audit Logging in `download/route.ts` + Add `FormAResolver.test.ts` & Update `nomination-form-a-download-route.test.ts` | `2823a610` | ✅ |

## Deviations Applied
- [Rule 3 - Blocking] Updated `mockQueryService` in `tests/unit/documents/FormVIIAdjacentColliery.test.ts` (+2 lines: `getFormAContext: vi.fn()`, `getFileStoragePath: vi.fn()`) so adding the required `FormABatchContext` / `getFileStoragePath` methods to `IDocumentQueryService` keeps TypeScript compilation and `FormVIIAdjacentColliery.test.ts` green.
- Reused shared helpers per `UTILS REUSE-FIRST`: imported `formatDOB`, `formatFixedNumber`, and `maskAadhaar` from `@/lib/utils/formatters`, `normalizePoolApplications` from `@/shared/utils/employment.utils`, and `getDisplayPlotNo` from `@/shared/utils/plot.utils` instead of duplicating local formatting/normalization logic in `FormAResolver.ts`.

## Files Changed
- `src/core/config/document-engine.config.ts` — Added `OWNERSHIP_SOURCE_LABELS` (mapped from `CLAIM_OWNERSHIP_SOURCES` + `HEIR`/`LEGAL_HEIR`/`TRANSFEREE`/`MUTATION_PENDING`), `OWNERSHIP_REFERENCE_DEFAULTS`, `ACQ_MODE_REFERENCE_LABELS` (keyed by `ACQ_MODE_ID`), `FORM_A_DEFAULTS`, `FORM_A_CONFIG`, and `formAConfig`.
- `src/modules/document-engine/application/queries/IDocumentQueryService.ts` — Defined `FormABatchContext` and projection DTOs; added `getFormAContext(lookupId: string)` and `getFileStoragePath(fileIdOrName: string)`.
- `src/modules/document-engine/infrastructure/persistence/PrismaDocumentQueryService.ts` — Implemented batched Prisma `getFormAContext` (across `employment_nominee_pool` -> `application`, `land_owner`, `nominee_pool_contribution -> share_register`; `form_i_claim` -> `form_i_claim_plot`; `land_owner`; `plot_schedule` -> `acq_proposal -> acqu_mode`, `mouza`) and `getFileStoragePath` (`file_record` -> latest `file_version`) with UUID validation and `BigInt`/`Decimal` normalization.
- `src/modules/document-engine/application/resolvers/FormAResolver.ts` — Removed `@/lib/db`, `$queryRawUnsafe`, `public.nominee_pool`, phantom column reads, hardcoded strings (`'Inherited'`, `'RS/LR Record'`, `'Direct Purchase'`, `'CBA Act'`, `'LA Act'`, `'NA'`), and `LandloserName` typos; injected `IDocumentQueryService` + optional `StorageProvider`; extracted shared `buildPlotRow` helper.
- `src/modules/document-engine/application/ResolverRegistry.ts` — Accepted optional `StorageProvider` and injected `this.queryService` + `storageProvider` into `FormAResolver` under `DOCUMENT_TEMPLATES.FORM_A`.
- `src/infrastructure/di/modules/document-engine.di.ts` — Passed `storageProvider` from `file.di.ts` into `resolverRegistry` and exported `formAResolver`.
- `src/app/api/claims/nomination-form-a/download/route.ts` — Replaced `new FormAResolver()` with `resolverRegistry.getResolver(DOCUMENT_TEMPLATES.FORM_A)`; added `Container.auditService.logCustomAction` PII download audit logging (`FORM_A_DOWNLOAD`, `CHECKABLE_ENTITY_TYPES.NOMINEE_POOL`, `poolId`, `{ contribution_id, format, role_scope }`) with safe error message logging.
- `tests/unit/documents/FormAResolver.test.ts` — Created 7 unit tests verifying DI enforcement, single batched `getFormAContext` call, `LandLoserName` casing across success/`NOT_FOUND`/error, config/DB ownership & acquisition mode resolution (`CBA`, `DIRECT_PURCHASE`, `RFCTLARR`), `form_data` & `application.form_v_data` fields, and `contribution_id` scoping.
- `tests/unit/claims/nomination-form-a-download-route.test.ts` — Updated mocks to test `resolverRegistry` DI resolution and `Container.auditService.logCustomAction` PII audit logging across staff & citizen downloads without plaintext PAN leakage.
- `tests/unit/documents/FormVIIAdjacentColliery.test.ts` — Added `getFormAContext` and `getFileStoragePath` stubs to `mockQueryService` (Rule 3 blocking type fix).

## Verification
- `npx vitest run tests/unit/documents/FormAResolver.test.ts tests/unit/claims/nomination-form-a-download-route.test.ts`: ✅ Passed (2 files, 13 tests: 7 in `FormAResolver.test.ts`, 6 in `nomination-form-a-download-route.test.ts`).
- `npx vitest run tests/unit/documents/FormVIIAdjacentColliery.test.ts tests/unit/documents/audit.test.ts tests/unit/modules/document-engine/StatutoryResolversPhase3.test.ts`: ✅ Passed (3 files, 20 tests).
- `npx tsc --noEmit`: 0 errors in all Phase 20 Plan 01 modified/created files; 1 pre-existing unrelated error in `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)` (`Property 'screening_data' does not exist on type 'EmploymentApp'`).
- Static invariant check (`Select-String` across `FormAResolver.ts`, `PrismaDocumentQueryService.ts`, `download/route.ts`): ✅ 0 matches for `queryRawUnsafe`, `public.nominee_pool`, `LandloserName`, `new FormAResolver`, and `@/lib/db` in `FormAResolver.ts`.

## Deferred
- `tests/unit/employment/MultiLandownerFormA.test.ts` (lines 196, 210, 1059–1169): Legacy Form-A tests invoke `new FormAResolver()` directly with `@/lib/db` mocks; compiles cleanly via optional `queryService?`, but runtime execution of those legacy test blocks requires migrating them to mock `IDocumentQueryService` / `resolverRegistry` (outside Plan 20-01 `files_modified` scope).
- `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)`: Pre-existing TypeScript error (`screening_data` on `EmploymentApp`) outside Phase 20 scope.
- `docs/document-engine.md`: Operational documentation update deferred until Phase 20 Wave 2 (`20-02-PLAN.md`) completes.
