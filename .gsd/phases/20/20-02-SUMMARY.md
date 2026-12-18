---
phase: 20
plan: 02
completed_at: 2026-12-17T18:00:00+05:30
status: complete_on_disk
---

# Summary: Phase 20 Plan 02 — Close Publish Bypass, Auto-Generate Form-XIV & Enforce Generic 21-Day Freeze Lock

## Results
- All 2 tasks in [20-02-PLAN.md](file:///d:/coalrrnextjs/.gsd/phases/20/20-02-PLAN.md) completed on disk.
- `npx tsc --noEmit` exited with code `0` (`0` TypeScript errors across the entire codebase after final edits).
- Vitest suites: **8/8 files passed, 105/105 tests passed**:
  - `tests/unit/employment/PublishEmploymentApplication.test.ts`: **12 passed (12)**
  - `tests/unit/workflow/workflow-freeze.test.ts`: **4 passed (4)**
  - `tests/unit/workflow/spine-engine.test.ts`: **17 passed (17)**
  - `tests/unit/workflow/spine-endpoints.test.ts`: **25 passed (25)**
  - `tests/unit/employment/employment-workflow-routing.test.ts`: **5 passed (5)**
  - `tests/unit/workflow/claim-desk-guards.test.tsx`: **5 passed (5)**
  - `tests/unit/employment/employment-guards-hardening.test.ts`: **32 passed (32)**
  - `tests/unit/modules/document-engine/FormXIVResolver.test.ts`: **5 passed (5)**
- Static check confirmed **zero** module-specific hardcoding (`employmentConfig`, `EMPLOYMENT_APP`, `employment_application`, hardcoded `21`, or `db.application`) in `IWorkflowFreezeRepository`, `PrismaWorkflowFreezeRepository`, `WorkflowFreezeService`, `WorkflowSpineEngine` freeze enforcement, and `WorkflowHeaderService` freeze integration.

## Execution Notes, Tooling Transparency & Deviations
- **Code discovery (`codebase-memory`):** Used `codebase-memory` MCP (`list_projects`, `search_graph`, `trace_path`, `get_code_snippet`) for existing freeze artifacts, `WorkflowHeaderService`, `PublishEmploymentApplicationUseCase`, `RunLeasedDocumentGenerationUseCase`, `FormXIVResolver`, `noticeWindowCleared`, `employmentPublicationSweepJob`, and `prisma/schema.prisma` models (`workflow_freeze`, `grievance`, `application`, `document_instance`), plus `read_file` on target files.
- **Git commit note:** Skipped `git commit` per instructions because the sandbox blocks `.git/objects` writes; all changes remain cleanly saved on disk for review and commit outside the sandbox.

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Add `FreezeWindowResolution` + `resolveFreezeWindow` SPI in `types.ts`; create `IWorkflowFreezeRepository`, `PrismaWorkflowFreezeRepository`, and module-agnostic `WorkflowFreezeService` | Uncommitted (sandbox `.git/objects` read-only) | ✅ |
| 2 | Close `PUBLISH_NOTICE` bypass + lazy `docx-engine` `FORM_XIV` auto-gen in `handleEmploymentTransition`; refactor single-tx `PublishEmploymentApplicationUseCase`; wire `workflow.di.ts` & `employment.di.ts`; enforce freeze lock in `WorkflowSpineEngine` (`route`/`claim`/`releaseClaim`); expose `freezeStatus` in `WorkflowHeaderService`; harden `noticeWindowCleared`, Gate 4 (`CheckApplicationGatesUseCase`), and `employmentPublicationSweep.job.ts` (`nowEpoch()` + `capa_status`/`resolved_at` grievances); add/update tests | Uncommitted (sandbox `.git/objects` read-only) | ✅ |

## Deviations Applied
- **[Rule 1 - Bug] `FormXIVResolver.ts` `form_data` fallback for uncommitted `tx`:** Added a 2-line fallback in [FormXIVResolver.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/resolvers/FormXIVResolver.ts) to merge `ctx.form_data?.publication_data` and `ctx.form_data?.publication_expires_ts` with `app?.publication_data` / `app?.publication_expires_ts` so `WebsitePublicationDate` resolves accurately even when invoked during an uncommitted `handleEmploymentTransition` transaction.
- **[Rule 1 - Bug] `PrismaTransactionManager` in `employmentPublicationSweep.job.ts`:** Replaced direct `db.$transaction(...)` with `new PrismaTransactionManager().runInTransaction(...)` in [employmentPublicationSweep.job.ts](file:///d:/coalrrnextjs/src/core/jobs/handlers/employmentPublicationSweep.job.ts) (matching `form3WindowExpirySweep.job.ts` and ensuring clean transaction mocking against `src/lib/db.ts`'s Proxy wrapper).
- **[Rule 3 - Blocking] Added `db.grievance.findMany` spy to `employment-guards-hardening.test.ts`:** Added `vi.spyOn(db.grievance, 'findMany').mockResolvedValue([] as any)` in the two `eightGatesPass` DB-spy tests in [employment-guards-hardening.test.ts](file:///d:/coalrrnextjs/tests/unit/employment/employment-guards-hardening.test.ts) because Gate 4 now queries `claims.grievance` for unresolved objections.
- **Extra Test Added:** Created [workflow-freeze.test.ts](file:///d:/coalrrnextjs/tests/unit/workflow/workflow-freeze.test.ts) alongside updating [PublishEmploymentApplication.test.ts](file:///d:/coalrrnextjs/tests/unit/employment/PublishEmploymentApplication.test.ts) to verify `WorkflowFreezeService`, `WorkflowSpineEngine`, and `WorkflowHeaderService` freeze behavior in isolation.
- **Note on pre-existing `employment-di-wiring.test.ts`:** When checked separately, `tests/unit/employment/employment-di-wiring.test.ts` has 2 pre-existing unrelated failures against `ApplyEmploymentUseCase` (`SIGNED_COPY_PENDING` / `globalForEmploymentDI`), unrelated to `20-02`.

## Files Changed
- [types.ts](file:///d:/coalrrnextjs/src/core/workflow/spine/types.ts) — Added `FreezeWindowResolution` and optional `WorkflowModulePlugin.resolveFreezeWindow?(entityId, tx)`.
- [IWorkflowFreezeRepository.ts](file:///d:/coalrrnextjs/src/core/workflow/repositories/IWorkflowFreezeRepository.ts) — Created module-agnostic `FreezeStatusDTO`, `WorkflowFreezeRecord`, and `IWorkflowFreezeRepository` port.
- [PrismaWorkflowFreezeRepository.ts](file:///d:/coalrrnextjs/src/infrastructure/persistence/repositories/PrismaWorkflowFreezeRepository.ts) — Created Prisma adapter over `disbursement.workflow_freeze` with entity-type variant normalization and zero module branching.
- [WorkflowFreezeService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/WorkflowFreezeService.ts) — Created module-agnostic `WorkflowFreezeService` (`getFreezeStatus`, `getFreezeStatusBatch`, `assertEntityUnfrozen` with post-expiry auto-clear, `createOrGetActiveFreeze`, `clearFreeze`).
- [index.ts](file:///d:/coalrrnextjs/src/modules/employment/workflow/index.ts) — Closed `WEBSITE_PUBLICATION` bypass in `handleEmploymentTransition` (idempotent freeze + `publication_expires_ts` + `publication_data` + `EMPLOYMENT_NOTICE_PUBLISHED` event + lazy `docx-engine` `ensureFormXivGeneratedForApplication` via dynamic `import('@/infrastructure/di/modules/document-engine.di')`), added `resolveEmploymentFreezeWindow`, and wired `resolveFreezeWindow` on `employmentPlugin`.
- [FormXIVResolver.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/resolvers/FormXIVResolver.ts) — Merged `ctx.form_data?.publication_data` and `ctx.form_data?.publication_expires_ts` fallback for `WebsitePublicationDate`.
- [PublishEmploymentApplicationUseCase.ts](file:///d:/coalrrnextjs/src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts) — Refactored to delegate to `WorkflowSpineEngine.route(..., tx)` in a single transaction (preserving `advanceWorkflowUseCase` mock fallback), support idempotent already-published responses, and ensure `FORM_XIV` `pdf_file_id` post-commit.
- [engine.ts](file:///d:/coalrrnextjs/src/core/workflow/spine/engine.ts) — Enforced generic `freezeService.assertEntityUnfrozen` in `executeRoute()` (with `modulePlugin.resolveFreezeWindow` & `clearExpiredOnAllow`), `claim()`, and `releaseClaim()`.
- [WorkflowHeaderService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/WorkflowHeaderService.ts) — Added `freezeStatus?: FreezeStatusDTO | null` to `WorkflowHeaderSummary`, resolved generically via `MODULE_PLUGINS` + `workflowFreezeService`.
- [workflow.di.ts](file:///d:/coalrrnextjs/src/infrastructure/di/modules/workflow.di.ts) — Exported `workflowFreezeRepository`, `workflowFreezeService`, and wired `freezeService: workflowFreezeService` into `workflowSpineEngine`.
- [employment.di.ts](file:///d:/coalrrnextjs/src/infrastructure/di/modules/employment.di.ts) — Reused `workflowSpineEngine` from `./workflow.di` and wired `spine` + `freezeService` into `publishEmploymentApplicationUseCase`.
- [employment.guards.ts](file:///d:/coalrrnextjs/src/modules/employment/workflow/employment.guards.ts) — Added shared `findUnresolvedEmploymentGrievances` (`resolved_at: null`, `capa_status` check) and hardened `noticeWindowCleared` with `nowEpoch()`, grievance blocking, and post-expiry `APPOINT` unblock.
- [CheckApplicationGatesUseCase.ts](file:///d:/coalrrnextjs/src/application/use-cases/employment/CheckApplicationGatesUseCase.ts) — Updated Gate 4 (`PUBLICATION_WINDOW_CLEARED`) to pass when 21-day window elapsed with zero unresolved `claims.grievance` objections and fail when objections remain.
- [employmentPublicationSweep.job.ts](file:///d:/coalrrnextjs/src/core/jobs/handlers/employmentPublicationSweep.job.ts) — Replaced `Date.now()` with `nowEpoch()`, added `findUnresolvedEmploymentGrievances` check + `blocked_by_grievance_ids`, and cleared via `workflowFreezeService.clearFreeze` inside `PrismaTransactionManager`.
- [workflow-freeze.test.ts](file:///d:/coalrrnextjs/tests/unit/workflow/workflow-freeze.test.ts) — New unit tests for `WorkflowFreezeService`, `WorkflowSpineEngine` freeze lock & post-expiry `APPOINT` unlock, and `WorkflowHeaderService.freezeStatus`.
- [PublishEmploymentApplication.test.ts](file:///d:/coalrrnextjs/tests/unit/employment/PublishEmploymentApplication.test.ts) — Extended with tests for `handleEmploymentTransition` `WEBSITE_PUBLICATION` freeze + `FORM_XIV` `docx-engine` generation + deduplication, unified Spine `PublishEmploymentApplicationUseCase`, Gate 4 grievance gating, and `employmentPublicationSweepJob`.
- [employment-guards-hardening.test.ts](file:///d:/coalrrnextjs/tests/unit/employment/employment-guards-hardening.test.ts) — Added `db.grievance.findMany` spy for Gate 4 checks.

## Verification
- `npx tsc --noEmit`: ✅ Exited with code `0` (`0` errors).
- `npx vitest run tests/unit/employment/PublishEmploymentApplication.test.ts tests/unit/workflow/workflow-freeze.test.ts tests/unit/workflow/spine-engine.test.ts tests/unit/workflow/spine-endpoints.test.ts tests/unit/employment/employment-workflow-routing.test.ts tests/unit/workflow/claim-desk-guards.test.tsx tests/unit/employment/employment-guards-hardening.test.ts tests/unit/modules/document-engine/FormXIVResolver.test.ts`: ✅ **8/8 files passed, 105/105 tests passed**.
- Static check (`Select-String`) on `IWorkflowFreezeRepository.ts`, `PrismaWorkflowFreezeRepository.ts`, `WorkflowFreezeService.ts`, and `engine.ts`: ✅ Zero module hardcoding added in core freeze infrastructure.
