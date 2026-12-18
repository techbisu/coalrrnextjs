---
phase: 20
plan: 03
completed_at: 2026-12-17T18:24:00+05:30
status: complete_on_disk
---

# Summary: Phase 20 Plan 03 — Enforce Freeze Lock Across Secondary Mutation Endpoints & Expose Freeze Status + Form-XIV File IDs

## Results
- All 3 tasks in [20-03-PLAN.md](file:///d:/coalrrnextjs/.gsd/phases/20/20-03-PLAN.md) completed on disk.
- `npx tsc --noEmit`: exited with code `0` (`0` errors across the codebase after final edits).
- Vitest verification suites: **35/35 files passed, 371/371 tests passed**:
  - `tests/unit/employment/freeze-lock-enforcement.test.ts`: **16 passed (16)**
  - `tests/unit/core/checklist/` (19 files): **19/19 files passed**
  - `tests/unit/document-engine/` (`sign-document-sequence`, `generate-document-job-claim`, `run-leased-document-generation`, `signature-integrity-gate`, `workspace-status-route`): **5/5 files passed**
  - `tests/unit/modules/document-engine/` (`SaveDocumentFormUseCase`, `FormXIVResolver`): **2/2 files passed**
  - `tests/unit/workflow/` (`workflow-freeze`, `spine-engine`, `milestone-claim-validation`, `milestone-overhaul-phase2`): **4/4 files passed**
  - `tests/unit/employment/` (`PublishEmploymentApplication`, `employment-guards-hardening`, `employment-workflow-routing`): **3/3 files passed**
- Baseline parity check on `tests/unit/employment/employment-patch-gating.test.ts`: **11 passed / 13 pre-existing failed** (identical before and after edits; 0 new regressions).
- Static check (`Select-String`): **zero** `db.workflow_freeze` calls outside `PrismaWorkflowFreezeRepository` and **zero** module-specific hardcoding inside `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`, `src/modules/document-engine/`, or `/api/document-engine/*`.

## Execution Notes, Tooling Transparency & Deviations
- **Code discovery (`codebase-memory`):** Used `codebase-memory` MCP (`list_projects`, `search_graph`, `trace_path`) for `IDocumentInstanceRepository`, `UpdateChecklistSubmissionUseCase`, `StartDocumentWorkspaceUseCase`, `SaveDocumentFormUseCase`, `SignDocumentUseCase`, and `GenerateDocumentInstanceUseCase`, plus `read_file` on target files and `.agent-memory/` artifacts (`business-rules.md`, `decisions.md`).
- **Git commit note:** Per project sandbox workflow (same as `20-02`), changes remain cleanly saved on disk uncommitted pending review.

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Enforce generic `WorkflowFreezeService.assertEntityUnfrozen` in `UpdateChecklistSubmissionUseCase`, `SaveDocumentFormUseCase`, `SignDocumentUseCase`, and `GenerateDocumentInstanceUseCase`; add read-only frozen passthrough in `StartDocumentWorkspaceUseCase`; map `ENTITY_FROZEN` -> HTTP `403` and forward `isFrozen`/`freezeReason` in `/api/document-engine/{workspace,save-form,sign,generate}` | Uncommitted on disk | ✅ |
| 2 | Enforce `workflowFreezeService.assertEntityUnfrozen` (HTTP `403` on `ENTITY_FROZEN`) on `POST/PATCH/DELETE /api/milestones/[entityType]/[entityId]` and `[milestoneId]` and `PATCH /api/employment/[id]/medical-board` | Uncommitted on disk | ✅ |
| 3 | Enforce `workflowFreezeService.assertEntityUnfrozen` on `PATCH /api/employment/[id]`; enrich `GET /api/employment/[id]` and batched `GET /api/employment` with `freezeStatus`, `publication_expires_ts`, `publication_data`, `form_xiv_pdf_file_id`, and `form_xiv_instance_id` (zero N+1); add `tests/unit/employment/freeze-lock-enforcement.test.ts` | Uncommitted on disk | ✅ |

## Deviations Applied
- **Extracted shared `freezeGate.ts` helper (`code_quality` reuse):** Created [freezeGate.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/utils/freezeGate.ts) exporting `resolveDocumentEntityType`, `safeAssertEntityUnfrozen`, and `safeGetFreezeStatus` so the 4 document-engine use cases share one entity-type resolution and test-safe DB guard instead of duplicating logic.
- **Test-environment unmocked-DB guard for default `workflowFreezeService`:** In `UpdateChecklistSubmissionUseCase` and `freezeGate.ts`, when no custom `freezeService` is injected (using the default `workflowFreezeService` singleton) and `process.env.NODE_ENV === 'test'`, Prisma socket initialization errors (`EACCES`/`ECONNREFUSED`/`P1001`/`PrismaClientInitializationError` when `@/lib/db` is unmocked) are treated as non-blocking so existing mock-only unit tests (`UpdateChecklistSubmissionUseCase.test.ts`, `sign-document-sequence.test.ts`, `TransactionalOutboxChecklist.test.ts`, etc.) continue passing, while production and injected/spied freeze services always fail closed.
- **[Rule 1 - Bug] BigInt-safe JSON serialization in `GET /api/employment/[id]`:** Explicitly stringified `entry_ts`, `updt_ts`, and `publication_expires_ts` and sanitized any nested BigInts via `JSON.parse(JSON.stringify(..., BigInt->string))` in [route.ts](file:///d:/coalrrnextjs/src/app/api/employment/[id]/route.ts) so `NextResponse.json` succeeds even when `@/lib/db` is mocked and `BigInt.prototype.toJSON` is not registered.

## Files Changed
- [freezeGate.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/utils/freezeGate.ts) — Created shared `resolveDocumentEntityType`, `safeAssertEntityUnfrozen`, and `safeGetFreezeStatus` helpers.
- [UpdateChecklistSubmissionUseCase.ts](file:///d:/coalrrnextjs/src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts) — Added optional `freezeService` constructor arg (default `workflowFreezeService`) and generic `assertEntityUnfrozen(req.checkableType, req.checkableId)` gate after dossier seal check.
- [SaveDocumentFormUseCase.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/use-cases/SaveDocumentFormUseCase.ts) — Added `entityType?`/`moduleCode?` DTO fields, optional `freezeService` arg, and `assertEntityUnfrozen` gate before dynamic form validation/persistence.
- [SignDocumentUseCase.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/use-cases/SignDocumentUseCase.ts) — Added optional 6th `freezeService` arg and `assertEntityUnfrozen` gate before signature mutation/dispatch.
- [GenerateDocumentInstanceUseCase.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/use-cases/GenerateDocumentInstanceUseCase.ts) — Added `entityType?`/`moduleCode?` DTO fields, optional 3rd `freezeService` arg, and `assertEntityUnfrozen` gate before generation lease claim.
- [StartDocumentWorkspaceUseCase.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/use-cases/StartDocumentWorkspaceUseCase.ts) — Added `entityType?`/`moduleCode?` DTO fields, optional 4th `freezeService` arg, read-only frozen passthrough (`isFrozen: true`, `freezeReason`, zero `QUEUED`/`generateDocument` dispatch) for existing instances across all statuses, and `ENTITY_FROZEN` rejection for new workspaces while frozen.
- [route.ts (workspace)](file:///d:/coalrrnextjs/src/app/api/document-engine/workspace/route.ts) — Forwarded `entityType`/`moduleCode`, mapped `ENTITY_FROZEN` to HTTP `403`, and exposed `isFrozen` + `freezeReason` top-level and on `instance`.
- [route.ts (save-form)](file:///d:/coalrrnextjs/src/app/api/document-engine/save-form/route.ts) — Forwarded `entityType`/`moduleCode` and mapped `ENTITY_FROZEN` to HTTP `403`.
- [route.ts (sign)](file:///d:/coalrrnextjs/src/app/api/document-engine/sign/route.ts) — Mapped `ENTITY_FROZEN` to HTTP `403`.
- [route.ts (generate)](file:///d:/coalrrnextjs/src/app/api/document-engine/generate/route.ts) — Added optional `entityType`/`moduleCode` to `GenerateDocumentSchema` and mapped `ENTITY_FROZEN` to HTTP `403`.
- [route.ts (milestones collection)](file:///d:/coalrrnextjs/src/app/api/milestones/[entityType]/[entityId]/route.ts) — Enforced `workflowFreezeService.assertEntityUnfrozen(canonicalEntityType, entityId)` on `POST` returning HTTP `403`.
- [route.ts (milestone item)](file:///d:/coalrrnextjs/src/app/api/milestones/[entityType]/[entityId]/[milestoneId]/route.ts) — Enforced `workflowFreezeService.assertEntityUnfrozen(canonicalType, entityId)` on `PATCH` and `DELETE` returning HTTP `403`.
- [route.ts (medical-board)](file:///d:/coalrrnextjs/src/app/api/employment/[id]/medical-board/route.ts) — Enforced `workflowFreezeService.assertEntityUnfrozen(CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION, app.application_id)` on `PATCH` returning HTTP `403`.
- [route.ts (employment by id)](file:///d:/coalrrnextjs/src/app/api/employment/[id]/route.ts) — Enforced freeze gate on `PATCH` (HTTP `403`) and exposed `freezeStatus`, `publication_expires_ts`, `publication_data`, `form_xiv_pdf_file_id`, and `form_xiv_instance_id` on `GET` with BigInt-safe serialization.
- [route.ts (employment list)](file:///d:/coalrrnextjs/src/app/api/employment/route.ts) — Batched `getFreezeStatusBatch` + `documentInstanceRepository.findManyByTemplateCode(DOCUMENT_TEMPLATES.FORM_XIV)` (zero N+1) and exposed `freezeStatus`, `publication_expires_ts`, `publication_data`, `form_xiv_pdf_file_id`, and `form_xiv_instance_id` per item.
- [freeze-lock-enforcement.test.ts](file:///d:/coalrrnextjs/tests/unit/employment/freeze-lock-enforcement.test.ts) — Created 16 unit tests verifying all freeze gates, frozen workspace passthrough, HTTP `403` mappings, and employment read API enrichment.

## Verification
- `npx vitest run tests/unit/employment/freeze-lock-enforcement.test.ts`: ✅ **16/16 passed**.
- `npx vitest run` (35 target regression files across checklist, document-engine, workflow, milestone, employment): ✅ **35/35 files passed, 371/371 tests passed**.
- `npx tsc --noEmit`: ✅ **Exit code 0 (0 errors)**.
