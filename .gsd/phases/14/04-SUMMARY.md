---
phase: 14
plan: "04"
status: complete
completed_at: 2026-11-27T12:21:00+05:30
---

# Summary: Plan 14.04 (Real Form-IV Certificate Generation, Conditional DP Skip & POSSESSION_VERIFIED EventBus Wiring)

## Overview
Plan 14.04 replaces `DOC-FORM-IV-*` stub document IDs with genuine `FORM_IV_POSSESSION` DOCX generation via `DocxGeneratorEngine`, `FormIVPossessionResolver`, `UploadFileUseCase`, and `IDocumentInstanceRepository` for CBA (Mode 1) and RFCTLARR (Mode 2); wires conditional Direct Purchase (Mode 6) `SYMBOLIC` bypass with `deed_reference` validation and seller acknowledgment or documented refusal (`>= 20` characters + witness note); publishes `POSSESSION_VERIFIED` from `LockPossessionUseCase` to `EventBus`; hardens the `POSSESSION_VERIFIED` handler in `processDomainEvent.job.ts` to synchronize the `POSSESSION_TAKEN` milestone cleanly without swallowing errors; and expands possession unit tests.

---

## Tasks Completed

### Task 1: Harden `GenerateFormIvCertificateUseCase` to generate & persist real DOCX artifact or symbolic DP bypass ✅
- **Files:**
  - `src/application/use-cases/possession/GenerateFormIvCertificateUseCase.ts`
  - `src/modules/possession/interfaces/IPossessionRepository.ts`
  - `src/infrastructure/persistence/repositories/PrismaPossessionRepository.ts`
  - `tests/unit/possession/generate-form-iv.test.ts`
- **Commit:** N/A (uncommitted per parent directive: `Do NOT git commit`)
- **Summary:**
  - Injected Clean Architecture dependencies (`IPossessionRepository`, `FormIVPossessionResolver`, `IDocumentTemplateRepository`, `IDocumentInstanceRepository`, `UploadFileUseCase`, optional `IPdfConversionAdapter`) with lazy DI fallback resolving from `document-engine.di.ts` and `file.di.ts` when omitted so Wave 4 `possession.di.ts` can wire explicit singletons cleanly without circular imports.
  - Resolved `acq_mode_id` from `findProposalById` (failing closed on missing proposal/mode; falling back to `findProposalAcqMode` only on partial test mocks).
  - For **Direct Purchase (`ACQ_MODE_ID.DIRECT_PURCHASE`)** or **`SYMBOLIC`** handover: validates `deed_reference` / `proposal.deed_reg_no` (or `BoundaryDemarcationService.validateHandoverEligibility` for non-DP symbolic cases) and returns `Ok({ skipped: true, handoverType: 'SYMBOLIC', instanceId: null, documentInstanceId: null, fileId: null, pdfFileId: null, templateCode: null, certificateUrl: null, closureErrorMeters: 0 })` without generating Form-IV.
  - For **CBA (`1`) & RFCTLARR (`2`)**: verifies BR-45 pillars & zero standing structures, loads active `DOCUMENT_TEMPLATES.FORM_IV_POSSESSION` (failing closed with `FORM_IV_POSSESSION template missing or inactive`), fetches plot schedules via `findPlotSchedulesByIds`, resolves plot/khatian/mouza/pillar/closure/Manager/Collector/memo payload via `FormIVPossessionResolver`, renders real DOCX bytes via `DocxGeneratorEngine.generate`, stores via `UploadFileUseCase` (DEC-18 partitioned storage under `MODULE_CODES.POSSESSION` / `CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD`), converts optional baked PDF when `IPdfConversionAdapter` is provided (or outside test mode), persists `public.document_instance` (`status: 'SIGNED_AND_LOCKED'`, `generated_docx_path` & `generated_docx_id` = `docxFileId`, optional `pdf_file_id`, `resolver_tables_json` with `PLOT_SCHEDULE_TABLE` & `DEMARCATION_PILLARS_TABLE`), updates `possession.record.form_iv_instance_id`, and returns download URL `/api/files/${downloadFileId}/download`.
  - Removed all `DOC-FORM-IV-*` stub generation and swallowing `catch` blocks.

### Task 2: Wire `GenerateFormIvCertificateUseCase` & `POSSESSION_VERIFIED` `EventBus` publication in `LockPossessionUseCase` ✅
- **Files:**
  - `src/application/use-cases/possession/LockPossessionUseCase.ts`
  - `src/shared/schemas/possession.schema.ts`
  - `src/modules/possession/interfaces/IPossessionRepository.ts`
  - `src/infrastructure/persistence/repositories/PrismaPossessionRepository.ts`
- **Commit:** N/A (uncommitted per parent directive)
- **Summary:**
  - Updated constructor to `constructor(private repo: IPossessionRepository, private generateFormIvUseCase?: GenerateFormIvCertificateUseCase)` with lazy `GenerateFormIvCertificateUseCase` fallback.
  - Extended strict `LockPossessionSchema` with optional `deed_reference`, `collector_memo_no`, `remarks`, `justification`, `witness_note`, `surveyor_name`, and `actor_id` fields.
  - Resolved `acq_mode_id` via `findProposalById` (failing closed if missing):
    - **Direct Purchase (Mode 6):** Validates `deed_reference` / `deed_reg_no`; accepts seller acknowledgment (`seller_acknowledged`, `seller_signed_name`, `seller_signed_date`, `seller_proof_file_id`) OR documented seller refusal/unavailability (`remarks`/`justification` `>= 20` chars per BR-29 + `witness_note`); enforces `handover_type: 'SYMBOLIC'` and `form_iv_instance_id: null` without calling `generateFormIvUseCase`.
    - **CBA (Mode 1) & RFCTLARR (Mode 2):** Validates `geofence_valid`, collector signature/name/proof file (plus mandatory `collector_memo_no` for RFCTLARR), invokes `generateFormIvUseCase.execute(...)`, and fails closed if Form-IV generation fails or yields no instance ID.
  - Sealed `possession.record` to `WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED` via `lockRecord` (delegating to `updateRecord` transaction; leaving `acquisition.plot_schedule.poss_status = 'TAKEN'` strictly to the `possession.on_possession_locked()` PostgreSQL trigger per BR-33).
  - Published `POSSESSION_VERIFIED` via `EventBus.publish` carrying `{ proposal_id, possession_id, acq_mode_id, schedule_ids, locked_ts, actor, handover_type, form_iv_instance_id, deed_reference, collector_memo_no, seller_refusal_documented }`, and logged structured audit entry via `Audit.logCustomAction`.

### Task 3: Fix `POSSESSION_VERIFIED` domain event handler & expand `lock-possession.test.ts` ✅
- **Files:**
  - `src/core/jobs/handlers/processDomainEvent.job.ts`
  - `tests/unit/possession/lock-possession.test.ts`
  - `docs/possession.md`
- **Commit:** N/A (uncommitted per parent directive)
- **Summary:**
  - Updated `domainEventRegistry.POSSESSION_VERIFIED` in `processDomainEvent.job.ts` to extract `proposal_id`, `actor`, `handover_type`, `possession_id`, and `reference_no` (`deed_reference || collector_memo_no || form_iv_instance_id`) across both nested `payload.data` and `EventBus`-flattened top-level outbox payloads; return `{ handled: false, action: 'POSSESSION_MILESTONE_MISSING_PROPOSAL_ID' }` when `proposal_id` is empty; call `manualMilestoneService.recordMilestone` for `POSSESSION_TAKEN` on `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE` using `'system'` execution identity (preserving originating actor in `remarks` and audit log so terminal `Published` M2 workflows do not reject automated post-lock milestone sync); and log explicit `console.warn` + `Audit.logCustomAction` returning `{ handled: false, action: 'POSSESSION_MILESTONE_SYNC_FAILED' }` on failure rather than swallowing via `catch {}`.
  - Expanded `tests/unit/possession/lock-possession.test.ts` to 10 tests covering standing structures, CBA physical lock + Form-IV generation + `EventBus.publish('POSSESSION_VERIFIED')`, CBA fail-closed missing collector proof, fail-closed Form-IV generation error, RFCTLARR `collector_memo_no` enforcement + lock, Direct Purchase `deed_reference` + `SYMBOLIC` bypass + seller acknowledgment, Direct Purchase documented seller refusal (`>= 20` chars + `witness_note`), missing `acq_mode_id` fail-closed, `SIGNED_LOCKED` immutability, and `POSSESSION_VERIFIED` handler sync/failure/missing-proposal behavior.
  - Updated `docs/possession.md` §13.2 & §14 per `.agents/rules/documentation.md`.

---

## Deviations Applied
1. **[Rule 3 - Blocking] Added optional `findProposalById?` and `lockRecord?` to `IPossessionRepository` and implemented both on `PrismaPossessionRepository`:** `04-PLAN.md` referenced `this.repo.findProposalById` and `this.repo.lockRecord`, neither of which existed on `IPossessionRepository` / `PrismaPossessionRepository`. Defining them as optional on `IPossessionRepository` and implementing them in `PrismaPossessionRepository` satisfied Plan 14.04 without breaking existing strict mock implementations in `m5-usecases.test.ts` or `direct-and-cba-possession.test.ts`.
2. **[Rule 2 - Missing Critical] Extended strict `LockPossessionSchema` in `src/shared/schemas/possession.schema.ts`:** Because `LockPossessionSchema` uses `.strict()`, optional `deed_reference`, `collector_memo_no`, `remarks`, `justification`, `witness_note`, `surveyor_name`, and `actor_id` fields were added so Direct Purchase refusal/deed fields and RFCTLARR memo numbers pass Zod validation.
3. **[Rule 1 - Bug / Alignment] Updated `tests/unit/possession/generate-form-iv.test.ts` and noted `DocumentGenerator` class naming:** `src/lib/engines/docx/generator.ts` exports `DocxGeneratorEngine` (there is no `DocumentGenerator` symbol), so `GenerateFormIvCertificateUseCase` uses `DocxGeneratorEngine.generate(...)` and maps DB `plot_schedule` fields (`total_ror_area`, `to_be_acquired_area`) cleanly into `FormIVPossessionResolver`. Existing `generate-form-iv.test.ts` asserted retired `DOC-FORM-IV-*` stub IDs and pre-Plan-14.04 `SYMBOLIC` output, so it was updated to test real `Form-IV-Template.docx` rendering, `UploadFileUseCase` / `document_instance` persistence, fail-closed template/upload errors, and Mode 6 DP bypass.
4. **System-identity milestone sync in `processDomainEvent.job.ts`:** Passing `user_id: 'system'` to `manualMilestoneService.recordMilestone` (while recording the originating `actor` in `remarks` and `Audit.logCustomAction`) avoids `validateWorkflowClaim` rejection when the parent `acq_land_schedule` workflow process is already in terminal `Published` state by the time M5 possession completes.
5. **Documentation sync & uncommitted tree:** Updated `docs/possession.md` per `documentation.md`; no translations changed (`LockPossessionSchema` reuses existing `'validation.required'`); left all edits uncommitted per explicit parent instruction (`Do NOT git commit`).

---

## Files Changed (10 files)
- `src/application/use-cases/possession/GenerateFormIvCertificateUseCase.ts` — Real `FORM_IV_POSSESSION` DOCX rendering, file upload, `document_instance` persistence, fail-closed gates, and Mode 6 DP `SYMBOLIC` bypass.
- `src/application/use-cases/possession/LockPossessionUseCase.ts` — Mode-aware locking, Form-IV orchestration, DP `deed_reference` & seller acknowledgment/refusal handling, `lockRecord` seal, and `EventBus.publish('POSSESSION_VERIFIED')`.
- `src/core/jobs/handlers/processDomainEvent.job.ts` — Hardened `POSSESSION_VERIFIED` handler syncing `POSSESSION_TAKEN` across nested/flattened payloads with explicit failure logging.
- `src/modules/possession/interfaces/IPossessionRepository.ts` — Added `ProposalSummaryForPossession` and optional `findProposalById?` / `lockRecord?` contracts.
- `src/infrastructure/persistence/repositories/PrismaPossessionRepository.ts` — Implemented `findProposalById` and `lockRecord`.
- `src/shared/schemas/possession.schema.ts` — Added optional DP/RFCTLARR fields to strict `LockPossessionSchema`.
- `tests/unit/possession/lock-possession.test.ts` — Expanded to 10 unit tests covering CBA, RFCTLARR, DP symbolic bypass/refusal, fail-closed errors, `EventBus`, and milestone sync.
- `tests/unit/possession/generate-form-iv.test.ts` — Updated 9 unit tests for real DOCX rendering (`Form-IV-Template.docx`), fail-closed template/upload gates, and Mode 6 DP bypass.
- `docs/possession.md` — Documented Plan 14.04 Form-IV generation, DP symbolic bypass, and `POSSESSION_VERIFIED` milestone sync.
- `.gsd/phases/14/04-SUMMARY.md` — Plan execution summary.

---

## Verification
1. **TypeScript Type Check (`npx tsc --noEmit`):**
   - Executed after final code/test edit (`task-224`): **Exited with code `0`** (0 errors).
2. **Possession Unit Tests (`npx vitest run tests/unit/possession/`):**
   - Executed after all edits and concurrent workspace updates (`task-246`): **10 passed (10 files), 96 passed (96 tests), 0 failed** (`boundary-demarcation.test.ts` [12], `sync-capture.test.ts` [3], `direct-and-cba-possession.test.ts` [8], `m5-usecases.test.ts` [12], `unlock-gate-and-convergence.test.ts` [16], `convergence-encroachment-gate.test.ts` [5], `possession-gate.test.ts` [14], `encroachment-management.test.ts` [7], `generate-form-iv.test.ts` [9], `lock-possession.test.ts` [10]).
3. **Domain Event Unit Tests (`npx vitest run tests/unit/core/jobs/processDomainEvent.test.ts`):**
   - Run 1 (`task-198`, immediately after our `processDomainEvent.job.ts` edit): **1 passed (1 file), 16 passed (16 tests)**.
   - Run 2 (`task-231`, after a concurrent workspace edit modified `src/core/workflow/services/ManualMilestoneService.ts` adding `validateProcessStateForMilestone`): **14 passed | 2 failed** because `tests/unit/core/jobs/processDomainEvent.test.ts` mocks `@/lib/db` without `process.findFirst`, triggering `Process repository unavailable for workflow state validation` inside `ManualMilestoneService.ts` (previously masked when `processDomainEvent.job.ts` ignored `!res.isSuccess`). Both `ManualMilestoneService.ts` and `tests/unit/core/jobs/processDomainEvent.test.ts` are outside Plan 14.04 scope and left untouched.

---

## Deferred / Out-of-Scope Notes
- **Concurrent `ManualMilestoneService.ts` vs `tests/unit/core/jobs/processDomainEvent.test.ts` mock:** Adding `process: { findFirst: vi.fn().mockResolvedValue(null) }` to the `vi.mock('@/lib/db', ...)` block in `tests/unit/core/jobs/processDomainEvent.test.ts` (or handling missing `db.process` in `ManualMilestoneService.ts`) is needed for `processDomainEvent.test.ts` to pass with the concurrently updated `ManualMilestoneService.ts`.
- **Wave 4 DI wiring (`src/infrastructure/di/modules/possession.di.ts`):** Explicit singleton injection of `GenerateFormIvCertificateUseCase` (with `documentTemplateRepository`, `documentInstanceRepository`, `uploadFileUseCase`) into `lockPossessionUseCase` remains scheduled for Wave 4 (Plan 14.04 uses clean lazy container resolution in the interim).
