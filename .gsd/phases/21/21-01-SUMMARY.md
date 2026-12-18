---
phase: 21
plan: 01
completed_at: 2026-12-18T10:46:00+05:30
---

# Summary: Phase 21 Plan 01 — Repository & Optimized Batch Query + `FormBResolver` Rectification

## Results
- 3 tasks completed with atomic per-task commits (`3769d163`, `b14d748f`, `a38e076d`).
- Zero `@/lib/db` imports, zero silent `catch {}` swallows, zero magic mode literals (`6`/`2`/`1`), zero phantom column reads (`area_name`, `mouza_name`, `acqu_mode.name`, `share_register.plot_no`/`mouza`/`khatian_no`/`landowner_name`), zero fabricated fallback plots (`'101'`, `'Colliery Mouza'`), and zero `new Date()` fallbacks in `FormBResolver.ts`.
- All 36 `Form-B-Template.docx` placeholder keys + `{#Plots}...{/Plots}` loop rows (`fields.Plots` and `tables.Plots`) emitted via constructor-injected `IDocumentQueryService.getFormBContext` (`ResolverRegistry` + `document-engine.di.ts`).
- `tests/unit/documents/FormBResolver.test.ts` (7/7) and `tests/unit/modules/document-engine/FormB_C_D_VIII_Resolvers.test.ts` (11/11) passed (`18/18`), alongside all affected document resolver suites (`46/46` across 6 files).
- Zero TypeScript errors across all modified and created files (`npx tsc --noEmit` reported only one pre-existing unrelated error in `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)`).

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Add `FORM_B_CONFIG` & Batched `getFormBContext` on `IDocumentQueryService` / `PrismaDocumentQueryService` | `3769d163` | ✅ |
| 2 | Refactor `FormBResolver` (DI, 36 Template Keys, `* 1000` Epoch Fix, `form_data` Overrides) & Wire Registry/DI | `b14d748f` | ✅ |
| 3 | Update `FormB_C_D_VIII_Resolvers.test.ts` & Create `FormBResolver.test.ts` | `a38e076d` | ✅ |

## Deviations Applied
- **[Rule 3 - Blocking]**: Added `getFormBContext: vi.fn()` stub to the existing `IDocumentQueryService` mock objects in `tests/unit/documents/FormAResolver.test.ts`, `tests/unit/documents/FormATemplateAndFields.test.ts`, and `tests/unit/documents/FormVIIAdjacentColliery.test.ts` so adding required `getFormBContext` to `IDocumentQueryService` kept TypeScript compilation and all 3 test files green.
- **[Rule 1 - Lint/Config Compliance]**: Replaced `'VERIFIED'` literal in `FORM_B_DEFAULTS.verifiedStatus` (`src/core/config/document-engine.config.ts`) and test fixtures with `WORKFLOW_STAGE.VERIFIED` from `@/core/config/workflow-stages` to satisfy the ESLint `no-restricted-syntax` workflow-stage rule.
- **Utils Reuse-First**: Replaced the local `formatDDMMYYYY` helper in `FormBResolver.ts` with `parseTimestamp` (`@/shared/utils/epoch`) and `formatDOB` / `formatFixedNumber` (`@/lib/utils/formatters`), alongside `getDisplayPlotNo` (`@/shared/utils/plot.utils`).

## Files Changed
- `src/core/config/document-engine.config.ts` — Exported `FORM_B_DEFAULTS`, `FORM_B_CONFIG`, and `formBConfig` using `ACQ_MODE_ID`, `ACQ_MODE_REFERENCE_LABELS`, and `WORKFLOW_STAGE.VERIFIED`.
- `src/modules/document-engine/application/queries/IDocumentQueryService.ts` — Added `FormBBatchContext` and projection interfaces (`FormBApplicationProjection`, `FormBNomineePoolProjection`, `FormBContributionProjection`, `FormBShareRegisterProjection`, `FormBClaimProjection`, `FormBClaimPlotProjection`, `FormBLandOwnerProjection`, `FormBProposalProjection`, `FormBPlotScheduleProjection`, `FormBPossessionRecordProjection`, `FormBGrievanceProjection`) plus `getFormBContext(lookupId)`.
- `src/modules/document-engine/infrastructure/persistence/PrismaDocumentQueryService.ts` — Implemented batched `getFormBContext` across all 15 tables with UUID-safe filters, zero silent `catch {}`, real schema columns (`area_en`, `mouza_en`, `aquisition_method`, `projCd`/`projNm`), and `BigInt`/`Decimal` normalization.
- `src/modules/document-engine/application/resolvers/FormBResolver.ts` — Removed `@/lib/db` and silent `catch {}` blocks; injected `IDocumentQueryService`; implemented `buildFormBPlotRow` helper using `ACQ_MODE_ID` buckets (`FORM_B_CONFIG`), `* 1000` epoch conversion (`parseTimestamp`), `context.form_data` overrides, grievance-derived `ObjectionStatus`, and all 36 `Form-B-Template.docx` keys + `Plots` loop.
- `src/modules/document-engine/application/ResolverRegistry.ts` — Injected `this.queryService` into `new FormBResolver(this.queryService)` under `DOCUMENT_TEMPLATES.FORM_B`.
- `src/infrastructure/di/modules/document-engine.di.ts` — Exported `formBResolver = resolverRegistry.getResolver(DOCUMENT_TEMPLATES.FORM_B)`.
- `tests/unit/modules/document-engine/FormB_C_D_VIII_Resolvers.test.ts` — Updated `FormBResolver` describe block to inject `IDocumentQueryService`, replace phantom columns (`area_name`, `mouza_name`, `acqu_mode.name`), and assert canonical 36 keys + `Plots` loop.
- `tests/unit/documents/FormBResolver.test.ts` — Created 7-test suite verifying DI enforcement, single batched `getFormBContext` call, 36 template keys + `Plots` loop (contribution-backed and `plot_schedule` fallback), `ACQ_MODE_ID` bucketing (`CBA`, `DIRECT_PURCHASE`, `RFCTLARR`), `* 1000` epoch conversion, `form_data` overrides, `NOT_FOUND` (zero `'101'`/`new Date()`), and `ERROR` handling.
- `tests/unit/documents/FormAResolver.test.ts`, `tests/unit/documents/FormATemplateAndFields.test.ts`, `tests/unit/documents/FormVIIAdjacentColliery.test.ts` — Added `getFormBContext: vi.fn()` mock stubs to satisfy updated `IDocumentQueryService`.

## Verification
- `npx vitest run tests/unit/documents/FormBResolver.test.ts tests/unit/modules/document-engine/FormB_C_D_VIII_Resolvers.test.ts`: ✅ Passed (`2` test files, `18/18` tests: `7` in `FormBResolver.test.ts`, `11` in `FormB_C_D_VIII_Resolvers.test.ts`).
- `npx vitest run tests/unit/documents/FormBResolver.test.ts tests/unit/modules/document-engine/FormB_C_D_VIII_Resolvers.test.ts tests/unit/documents/FormAResolver.test.ts tests/unit/documents/FormATemplateAndFields.test.ts tests/unit/documents/FormVIIAdjacentColliery.test.ts tests/unit/modules/document-engine/StatutoryResolversPhase3.test.ts`: ✅ Passed (`6` test files, `46/46` tests).
- `npx eslint src/modules/document-engine/application/queries/IDocumentQueryService.ts src/modules/document-engine/infrastructure/persistence/PrismaDocumentQueryService.ts src/modules/document-engine/application/resolvers/FormBResolver.ts src/infrastructure/di/modules/document-engine.di.ts tests/unit/documents/FormBResolver.test.ts`: ✅ Passed (`0` errors, `0` warnings).
- `npx tsc --noEmit`: `0` errors in all Phase 21 Plan 01 modified/created files; `1` pre-existing unrelated error in `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)` (`Property 'screening_data' does not exist on type 'EmploymentApp'`).
- Static invariant check (`Select-String` on `FormBResolver.ts`, `PrismaDocumentQueryService.ts`, `FormBResolver.test.ts`): ✅ `0` matches for `@/lib/db`, `catch {}`, `SurveyOfficerSignature`, `Colliery Mouza`, `new Date(`, `area_name`, `mouza_name`, `acqu_mode.name`, `share_register.(plot_no|mouza|khatian_no|landowner_name)`, or `queryRawUnsafe`.

## Deferred
- `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)`: pre-existing TypeScript error outside Phase 21 Plan 01 scope.
- `src/lib/engines/docx/templates/Form-B-Template.docx` (`{#Plots}`/`{/Plots}`, `{PlotTotalPossessedArea}`, `{SurveyorSignature}`), `FORM_B` seed/SQL migration `M121`, and `docs/document-engine.md` update: handled in Phase 21 Wave 2 (`21-02-PLAN.md`).
- Legacy `FormCResolver`, `FormDCompensationRegisterResolver`, and `FormVIIIResolver` describe blocks in `tests/unit/modules/document-engine/FormB_C_D_VIII_Resolvers.test.ts`: outside Plan 21-01 `FormBResolver` scope.
