---
phase: 20
verified: 2026-12-18T04:20:00Z
status: passed
score: 22/22 must-haves verified
is_re_verification: false
---

# Phase 20 Verification

**Goal:** Remediate the `FORM_XIV` 21-day Website Publication Notice pipeline and statutory proposal freeze enforcement strictly reusing `docx-engine` (`GenerateDocumentUseCase` / `DocxGeneratorEngine` / `FormXIVResolver` + `PdfService`), `DocumentWorkspaceModal` (`readOnly` mode), and `GET /api/files/[fileId]/download?format=pdf` across Plans `20-01` through `20-04`.

---

## Must-Haves

### Truths

#### Plan 20-01 (`FormXIVResolver`, DOCX XML Alignment & DB Template Config)
| Truth | Status | Evidence |
|-------|--------|----------|
| `FormXIVResolver` resolves all 20 DOCX placeholders (plus `VoterNo` alias and `Status` + `SynopsisPlotsTable`) from real `employment.application`, `nominee_pool`, `nominee_pool_contribution` -> `share_register`, batch-fetched `plot_schedule` (`mouza`, `poss_status`), `acq_proposal` (`project`, `area`, `acqu_mode`), `land_owner`, and `form_i_claim`, with zero legacy dummy literals (`MUT/REV/2026/089`, `Area Name`, `ECL-KHATIAN-901`). | ✓ VERIFIED | [FormXIVResolver.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/resolvers/FormXIVResolver.ts#L84-L460); `FormXIVResolver.test.ts` (5/5 passed) and `StatutoryResolversPhase3.test.ts` (13/13 passed). |
| `Form-XIV-Template.docx` normalizes the split XML `<w:r>` run around `{AcquisitionMode}` into a single contiguous `<w:t>{AcquisitionMode}</w:t>` run with all 20 placeholders intact. | ✓ VERIFIED | `pizzip`/`Docxtemplater` inspection on [Form-XIV-Template.docx](file:///d:/coalrrnextjs/src/lib/engines/docx/templates/Form-XIV-Template.docx): `contiguousAcqMode: true`, `strippedTagsCount: 20`, `rawXmlTagsCount: 20`, `missingFromRaw: []`. |
| `FORM_XIV` reuses platform `docx-engine` pipeline (`GenerateDocumentUseCase` / `DocxGeneratorEngine` / `FormXIVResolver` + `PdfService` + `GET /api/files/[fileId]/download?format=pdf`) with zero duplicate PDF service or download route. | ✓ VERIFIED | `FormXIVResolver.test.ts` exercises `DocxGeneratorEngine.generate('Form-XIV-Template.docx', ...)`; `PublicationFreezeCountdownBanner.tsx` & `EmploymentView.tsx` link to `/api/files/${id}/download?format=pdf`. |
| `document_template` & `document_template_signature` seeds + manual SQL `M119_align_form_xiv_template_and_signatures.sql` align `FORM_XIV` to `MODULE_CODES.EMPLOYMENT_APP` and deduplicate signature rules preserving canonical `workflow_state: 'HQ_VETTING'`. | ✓ VERIFIED (pending manual DB run) | [document_template.seed.ts](file:///d:/coalrrnextjs/prisma/seed/document_template.seed.ts), [document_template_signature.seed.ts](file:///d:/coalrrnextjs/prisma/seed/document_template_signature.seed.ts), and [M119_align_form_xiv_template_and_signatures.sql](file:///d:/coalrrnextjs/db/migrations/M119_align_form_xiv_template_and_signatures.sql#L1-L207). Manual SQL awaits DBA execution outside sandbox per DEC-1. |

#### Plan 20-02 (Publish Bypass Closure, Auto-Gen `FORM_XIV` & Generic 21-Day Freeze Lock)
| Truth | Status | Evidence |
|-------|--------|----------|
| `IWorkflowFreezeRepository` + `PrismaWorkflowFreezeRepository` + `WorkflowFreezeService` + `WorkflowModulePlugin.resolveFreezeWindow` SPI provide a 100% module-agnostic freeze abstraction over `disbursement.workflow_freeze`, with zero Prisma outside repositories and zero module hardcoding in `src/core/`. | ✓ VERIFIED | [IWorkflowFreezeRepository.ts](file:///d:/coalrrnextjs/src/core/workflow/repositories/IWorkflowFreezeRepository.ts), [PrismaWorkflowFreezeRepository.ts](file:///d:/coalrrnextjs/src/infrastructure/persistence/repositories/PrismaWorkflowFreezeRepository.ts), [WorkflowFreezeService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/WorkflowFreezeService.ts), [types.ts](file:///d:/coalrrnextjs/src/core/workflow/spine/types.ts); static check confirmed `coreHardcoding: []`. |
| `handleEmploymentTransition` closes the `WorkflowSpineEngine.route()` publish bypass: `toState === 'WEBSITE_PUBLICATION'` idempotently creates/reuses `EMPLOYMENT_FROZEN` freeze, persists `publication_expires_ts` + `publication_data`, and emits `EMPLOYMENT_NOTICE_PUBLISHED`; `PublishEmploymentApplicationUseCase` delegates inside one `tx`. | ✓ VERIFIED | [index.ts](file:///d:/coalrrnextjs/src/modules/employment/workflow/index.ts#L257-L401), [PublishEmploymentApplicationUseCase.ts](file:///d:/coalrrnextjs/src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts#L98-L299); `PublishEmploymentApplication.test.ts` (12/12 passed). |
| Entering `WEBSITE_PUBLICATION` lazily auto-generates `FORM_XIV` via dynamic `import('@/infrastructure/di/modules/document-engine.di')` (`ensureFormXivGeneratedForApplication`), skipping duplicate generation if `pdf_file_id` already exists. | ✓ VERIFIED | [index.ts](file:///d:/coalrrnextjs/src/modules/employment/workflow/index.ts#L39-L170) & [index.ts](file:///d:/coalrrnextjs/src/modules/employment/workflow/index.ts#L308-L338); [PublishEmploymentApplicationUseCase.ts](file:///d:/coalrrnextjs/src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts#L406-L428). |
| `WorkflowSpineEngine.route()`, `claim()`, and `releaseClaim()` enforce `WorkflowFreezeService.assertEntityUnfrozen()` generically via `modulePlugin.resolveFreezeWindow`, locking mutations while frozen and unlocking + clearing expired freeze on `APPOINT` once `nowEpoch() >= expiresAtTs` with zero unresolved `claims.grievance` rows. | ✓ VERIFIED | [engine.ts](file:///d:/coalrrnextjs/src/core/workflow/spine/engine.ts#L419-L450), [engine.ts](file:///d:/coalrrnextjs/src/core/workflow/spine/engine.ts#L985-L1004), [engine.ts](file:///d:/coalrrnextjs/src/core/workflow/spine/engine.ts#L1128-L1140); `workflow-freeze.test.ts` (4/4 passed) & `spine-engine.test.ts` (17/17 passed). |
| `WorkflowHeaderService.getHeaderSummary()` enriches `WorkflowHeaderSummary` with `freezeStatus` generically via `MODULE_PLUGINS` + `WorkflowFreezeService`. | ✓ VERIFIED | [WorkflowHeaderService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/WorkflowHeaderService.ts#L195-L214); tested in `workflow-freeze.test.ts`. |
| `noticeWindowCleared`, Gate 4 (`CheckApplicationGatesUseCase`), and `employmentPublicationSweep.job.ts` use `nowEpoch()` and query `claims.grievance` via `resolved_at: null` + `capa_status`, unblocking `APPOINT` automatically when 21 days elapse with zero unresolved objections. | ✓ VERIFIED | [employment.guards.ts](file:///d:/coalrrnextjs/src/modules/employment/workflow/employment.guards.ts#L264-L380), [employment.guards.ts](file:///d:/coalrrnextjs/src/modules/employment/workflow/employment.guards.ts#L1225-L1289), [CheckApplicationGatesUseCase.ts](file:///d:/coalrrnextjs/src/application/use-cases/employment/CheckApplicationGatesUseCase.ts#L227-L294), [employmentPublicationSweep.job.ts](file:///d:/coalrrnextjs/src/core/jobs/handlers/employmentPublicationSweep.job.ts#L32-L153). |

#### Plan 20-03 (Secondary Mutation Freeze Enforcement & Read API Enrichment)
| Truth | Status | Evidence |
|-------|--------|----------|
| `UpdateChecklistSubmissionUseCase`, `SaveDocumentFormUseCase`, `SignDocumentUseCase`, and `GenerateDocumentInstanceUseCase` call `assertEntityUnfrozen()` and fail closed with `ENTITY_FROZEN` (mapped to HTTP `403` on `/api/document-engine/save-form`, `/sign`, `/generate`). | ✓ VERIFIED | [UpdateChecklistSubmissionUseCase.ts](file:///d:/coalrrnextjs/src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts#L146-L155), [freezeGate.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/utils/freezeGate.ts#L17-L111), [SaveDocumentFormUseCase.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/use-cases/SaveDocumentFormUseCase.ts#L72-L89), [SignDocumentUseCase.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/use-cases/SignDocumentUseCase.ts#L81-L98), [GenerateDocumentInstanceUseCase.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/use-cases/GenerateDocumentInstanceUseCase.ts#L95-L112), and routes [save-form](file:///d:/coalrrnextjs/src/app/api/document-engine/save-form/route.ts#L40-L43), [sign](file:///d:/coalrrnextjs/src/app/api/document-engine/sign/route.ts#L73-L76), [generate](file:///d:/coalrrnextjs/src/app/api/document-engine/generate/route.ts#L79-L82). |
| `StartDocumentWorkspaceUseCase` returns existing `document_instance` with `isFrozen: true` & `freezeReason` without dispatching background regeneration when frozen, and rejects new frozen instances with `ENTITY_FROZEN`; `POST /api/document-engine/workspace` forwards `isFrozen`/`freezeReason` and maps `ENTITY_FROZEN` to `403`. | ✓ VERIFIED | [StartDocumentWorkspaceUseCase.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/use-cases/StartDocumentWorkspaceUseCase.ts#L149-L193) and [workspace/route.ts](file:///d:/coalrrnextjs/src/app/api/document-engine/workspace/route.ts#L81-L87), [workspace/route.ts](file:///d:/coalrrnextjs/src/app/api/document-engine/workspace/route.ts#L269-L285); `freeze-lock-enforcement.test.ts` (16/16 passed). |
| `POST /api/milestones/[entityType]/[entityId]` and `PATCH`/`DELETE /api/milestones/[entityType]/[entityId]/[milestoneId]` enforce `workflowFreezeService.assertEntityUnfrozen` returning HTTP `403`. | ✓ VERIFIED | [milestones collection route](file:///d:/coalrrnextjs/src/app/api/milestones/%5BentityType%5D/%5BentityId%5D/route.ts#L110-L114) and [milestone item route](file:///d:/coalrrnextjs/src/app/api/milestones/%5BentityType%5D/%5BentityId%5D/%5BmilestoneId%5D/route.ts#L37-L40), [milestone item route](file:///d:/coalrrnextjs/src/app/api/milestones/%5BentityType%5D/%5BentityId%5D/%5BmilestoneId%5D/route.ts#L105-L108). |
| `PATCH /api/employment/[id]` and `PATCH /api/employment/[id]/medical-board` fail closed with HTTP `403` when frozen. | ✓ VERIFIED | [employment/[id]/route.ts](file:///d:/coalrrnextjs/src/app/api/employment/%5Bid%5D/route.ts#L47-L54) and [medical-board/route.ts](file:///d:/coalrrnextjs/src/app/api/employment/%5Bid%5D/medical-board/route.ts#L49-L55). |
| `GET /api/employment` (batched, zero N+1) and `GET /api/employment/[id]` expose `freezeStatus`, `publication_expires_ts`, `publication_data`, `form_xiv_pdf_file_id`, and `form_xiv_instance_id` with BigInt-safe serialization. | ✓ VERIFIED | [employment/route.ts](file:///d:/coalrrnextjs/src/app/api/employment/route.ts#L83-L112), [employment/route.ts](file:///d:/coalrrnextjs/src/app/api/employment/route.ts#L199-L204) and [employment/[id]/route.ts](file:///d:/coalrrnextjs/src/app/api/employment/%5Bid%5D/route.ts#L220-L257). |
| `tests/unit/employment/freeze-lock-enforcement.test.ts` covers all secondary freeze gates, passthrough, 403 mappings, and read API shapes. | ✓ VERIFIED | `freeze-lock-enforcement.test.ts`: **16/16 passed**. |

#### Plan 20-04 (`DocumentWorkspaceModal` `readOnly`, Countdown Banner, UI Locks & i18n)
| Truth | Status | Evidence |
|-------|--------|----------|
| `DocumentWorkspaceModal.tsx` supports `readOnly` / `readOnlyReason` and server `isFrozen` / `freezeReason`, renders `DEC-62` lock banner, hides `Generate`/`Regenerate`/`Sign`, skips auto-generate, and locks `DynamicForm` while preserving `FilePreview`, Word (`.docx`), and PDF downloads. | ✓ VERIFIED | [DocumentWorkspaceModal.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/DocumentWorkspaceModal.tsx#L95-L99), [DocumentWorkspaceModal.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/DocumentWorkspaceModal.tsx#L251-L294), [DocumentWorkspaceModal.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/DocumentWorkspaceModal.tsx#L472-L571), [DocumentWorkspaceModal.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/DocumentWorkspaceModal.tsx#L664-L728), [DocumentWorkspaceModal.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/DocumentWorkspaceModal.tsx#L892-L948); `DocumentWorkspaceModal.test.tsx` (7/7 passed). |
| `PublicationFreezeCountdownBanner.tsx` renders a live 1-second `DDd HHh MMm SSs` countdown, start/end timestamps, `DEC-62` semantic status styling, **Preview Form-XIV Workspace**, and **Download Website Publication PDF (Form-XIV)** (`/api/files/${id}/download?format=pdf` with workspace fallback). | ✓ VERIFIED | [PublicationFreezeCountdownBanner.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/employment/PublicationFreezeCountdownBanner.tsx#L55-L243); `PublicationFreezeBanner.test.tsx` (6/6 passed). |
| `GenericWorkflowActionCenter.tsx` checks `summary?.freezeStatus?.isFrozen` to render freeze lock notice + disable claim/unclaim/forward/return/recall/review controls, and gates `Review` button visibility on `REQUEST_REVIEW` route presence. | ✓ VERIFIED | [GenericWorkflowActionCenter.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/workflow/GenericWorkflowActionCenter.tsx#L93-L116), [GenericWorkflowActionCenter.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/workflow/GenericWorkflowActionCenter.tsx#L229-L254), [GenericWorkflowActionCenter.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/workflow/GenericWorkflowActionCenter.tsx#L304-L422); `generic-workflow-workspace.test.tsx` (6/6 passed) & `PublicationFreezeBanner.test.tsx`. |
| `EmploymentView.tsx` wires `PublicationFreezeCountdownBanner`, Statutory Documents Form-XIV preview/download actions, `readOnly={isReadOnlyLocked}` on `DocumentWorkspaceModal`, and `readonly`/`readOnly` propagation to `GenericChecklistWorkspace`, `ManualMilestonePanel`, and `MedicalBoardPanel`. | ✓ VERIFIED | [EmploymentView.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/EmploymentView.tsx#L456-L482), [EmploymentView.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/EmploymentView.tsx#L613-L686), [EmploymentView.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/EmploymentView.tsx#L942-L1066), [EmploymentView.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/EmploymentView.tsx#L1367-L1381). |
| `MedicalBoardPanel.tsx`, `GenericChecklistWorkspace.tsx`, and `ManualMilestonePanel.tsx` respect `readOnly`/`readonly` cleanly with `useAppTranslation` + `DEC-62` lock banners and `'APPOINTED'` terminal check. | ✓ VERIFIED | [MedicalBoardPanel.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/employment/MedicalBoardPanel.tsx#L164-L166), [MedicalBoardPanel.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/employment/MedicalBoardPanel.tsx#L289-L303); [GenericChecklistWorkspace.tsx](file:///d:/coalrrnextjs/src/core/checklist/components/GenericChecklistWorkspace.tsx#L206-L277); [ManualMilestonePanel.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/ManualMilestonePanel.tsx#L182-L191), [ManualMilestonePanel.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/ManualMilestonePanel.tsx#L404-L434). |
| Trilingual (`en`, `hi`, `bn` with zero Devanagari in `translations.bn.ts`) localization keys, `docs/employment.md`, `M09_Employment_Management.md`, and React unit tests are complete and verified. | ✓ VERIFIED (DB seed pending outside sandbox) | [translations.seed.ts](file:///d:/coalrrnextjs/prisma/seed/translations.seed.ts), [translations.bn.ts](file:///d:/coalrrnextjs/prisma/seed/translations.bn.ts) (`devanagariInBnCount: 0`, `missingEn: []`, `missingHi: []`), [employment.md](file:///d:/coalrrnextjs/docs/employment.md#L320-L336), [M09_Employment_Management.md](file:///d:/coalrrnextjs/docs/usermanual/M09_Employment_Management.md#L304-L314). DB translation seeding requires running outside sandbox where `DATABASE_URL` is configured. |

---

### Artifacts

| Path | Exists | Substantive | Wired |
|------|--------|-------------|-------|
| `src/modules/document-engine/application/resolvers/FormXIVResolver.ts` | ✓ | ✓ | ✓ |
| `src/lib/engines/docx/templates/Form-XIV-Template.docx` | ✓ | ✓ | ✓ |
| `prisma/seed/document_template.seed.ts` & `document_template_signature.seed.ts` | ✓ | ✓ | ✓ |
| `db/migrations/M119_align_form_xiv_template_and_signatures.sql` | ✓ | ✓ | ⏳ Manual DBA execution pending |
| `src/core/workflow/spine/types.ts` (`FreezeWindowResolution` & `resolveFreezeWindow`) | ✓ | ✓ | ✓ |
| `src/core/workflow/repositories/IWorkflowFreezeRepository.ts` | ✓ | ✓ | ✓ |
| `src/infrastructure/persistence/repositories/PrismaWorkflowFreezeRepository.ts` | ✓ | ✓ | ✓ |
| `src/core/workflow/services/WorkflowFreezeService.ts` | ✓ | ✓ | ✓ |
| `src/modules/employment/workflow/index.ts` | ✓ | ✓ | ✓ |
| `src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts` | ✓ | ✓ | ✓ |
| `src/core/workflow/spine/engine.ts` | ✓ | ✓ | ✓ |
| `src/core/workflow/services/WorkflowHeaderService.ts` | ✓ | ✓ | ✓ |
| `src/infrastructure/di/modules/workflow.di.ts` & `employment.di.ts` | ✓ | ✓ | ✓ |
| `src/modules/employment/workflow/employment.guards.ts` | ✓ | ✓ | ✓ |
| `src/application/use-cases/employment/CheckApplicationGatesUseCase.ts` | ✓ | ✓ | ✓ |
| `src/core/jobs/handlers/employmentPublicationSweep.job.ts` | ✓ | ✓ | ✓ |
| `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts` | ✓ | ✓ | ✓ |
| `src/modules/document-engine/application/utils/freezeGate.ts` | ✓ | ✓ | ✓ |
| `src/modules/document-engine/application/use-cases/{SaveDocumentForm,SignDocument,GenerateDocumentInstance,StartDocumentWorkspace}UseCase.ts` | ✓ | ✓ | ✓ |
| `src/app/api/document-engine/{workspace,save-form,sign,generate}/route.ts` | ✓ | ✓ | ✓ |
| `src/app/api/milestones/[entityType]/[entityId]/route.ts` & `[milestoneId]/route.ts` | ✓ | ✓ | ✓ |
| `src/app/api/employment/[id]/medical-board/route.ts`, `[id]/route.ts`, `route.ts` | ✓ | ✓ | ✓ |
| `src/shared/components/coalrr/DocumentWorkspaceModal.tsx` | ✓ | ✓ | ✓ |
| `src/shared/components/coalrr/employment/PublicationFreezeCountdownBanner.tsx` | ✓ | ✓ | ✓ |
| `src/shared/components/coalrr/workflow/GenericWorkflowActionCenter.tsx` | ✓ | ✓ | ✓ |
| `src/shared/components/coalrr/views/EmploymentView.tsx` | ✓ | ✓ | ✓ |
| `src/shared/components/coalrr/employment/MedicalBoardPanel.tsx` | ✓ | ✓ | ✓ |
| `src/core/checklist/components/GenericChecklistWorkspace.tsx` & `ManualMilestonePanel.tsx` | ✓ | ✓ | ✓ |
| `prisma/seed/translations.seed.ts` & `prisma/seed/translations.bn.ts` | ✓ | ✓ | ⏳ DB seed pending |
| `docs/employment.md` & `docs/usermanual/M09_Employment_Management.md` | ✓ | ✓ | ✓ |

### Key Links

| From | To | Via | Status |
|------|----|-----|--------|
| `GenerateDocumentUseCase.ts` / `RunLeasedDocumentGenerationUseCase` | `FormXIVResolver.ts` | `ResolverRegistry` -> `DocxGeneratorEngine.generate` + `PdfService` | ✓ WIRED |
| `src/modules/employment/workflow/index.ts` | `WorkflowFreezeService.ts` & `document-engine.di.ts` | `createOrGetActiveFreeze` + lazy dynamic `import` `ensureFormXivGeneratedForApplication` on `WEBSITE_PUBLICATION` | ✓ WIRED |
| `PublishEmploymentApplicationUseCase.ts` | `WorkflowSpineEngine.ts` | Single-transaction `spine.route(..., tx)` + post-commit `ensureFormXivGenerated` | ✓ WIRED |
| `WorkflowSpineEngine.ts` | `WorkflowFreezeService.ts` | Generic `assertEntityUnfrozen` in `executeRoute()`, `claim()`, `releaseClaim()` with `modulePlugin.resolveFreezeWindow` | ✓ WIRED |
| `WorkflowHeaderService.ts` | `WorkflowFreezeService.ts` | Generic `freezeStatus` resolution via `MODULE_PLUGINS` + `resolveFreezeWindow` | ✓ WIRED |
| `UpdateChecklistSubmissionUseCase` & Doc-Engine UseCases | `WorkflowFreezeService.ts` | `assertEntityUnfrozen` + `StartDocumentWorkspaceUseCase` frozen `isFrozen` passthrough | ✓ WIRED |
| `EmploymentView.tsx` | `PublicationFreezeCountdownBanner.tsx` & `/api/files/[fileId]/download` | `form_xiv_pdf_file_id`, `freezeStatus`, `publication_expires_ts`, `onPreviewWorkspace` -> `DocumentWorkspaceModal` (`readOnly`) | ✓ WIRED |

---

## Consolidated Automated Verification

1. **TypeScript (`npx tsc --noEmit`):** Exited with code `0` (`0` errors).
2. **Consolidated Vitest Suite (14 files):**
   - **Test Files:** `14 passed (14)`
   - **Tests:** `161 passed | 1 skipped (162)` (the single skipped test is the DB-gated live introspection case `it.skipIf(!HAS_DB)` in `tests/unit/memory/schema-memory-fresh.test.ts` inside the sandbox).
   - Covered files:
     - `tests/unit/modules/document-engine/FormXIVResolver.test.ts` (5 passed)
     - `tests/unit/modules/document-engine/StatutoryResolversPhase3.test.ts` (13 passed)
     - `tests/unit/workflow/workflow-freeze.test.ts` (4 passed)
     - `tests/unit/employment/PublishEmploymentApplication.test.ts` (12 passed)
     - `tests/unit/employment/freeze-lock-enforcement.test.ts` (16 passed)
     - `tests/unit/employment/PublicationFreezeBanner.test.tsx` (6 passed)
     - `tests/unit/documents/DocumentWorkspaceModal.test.tsx` (7 passed)
     - `tests/unit/workflow/generic-workflow-workspace.test.tsx` (6 passed)
     - `tests/unit/workflow/spine-engine.test.ts` (17 passed)
     - `tests/unit/workflow/spine-endpoints.test.ts` (25 passed)
     - `tests/unit/employment/employment-workflow-routing.test.ts` (5 passed)
     - `tests/unit/workflow/claim-desk-guards.test.tsx` (5 passed)
     - `tests/unit/employment/employment-guards-hardening.test.ts` (32 passed)
     - `tests/unit/memory/schema-memory-fresh.test.ts` (8 passed, 1 skipped)
3. **Static Compliance Checks:**
   - `prisma/seed/translations.bn.ts`: `0` Devanagari characters; all 14 Phase 20 keys verified across `en`, `hi`, and `bn`.
   - `src/core/` freeze infrastructure (`IWorkflowFreezeRepository.ts`, `WorkflowFreezeService.ts`, `UpdateChecklistSubmissionUseCase.ts`): `0` `EMPLOYMENT_APP`, `employmentConfig`, or `db.application` references.
   - Phase 20 UI additions (`PublicationFreezeCountdownBanner.tsx`, `GenericWorkflowActionCenter.tsx`, `DocumentWorkspaceModal.tsx`, `GenericChecklistWorkspace.tsx`, and newly added read-only banner in `ManualMilestonePanel.tsx`): `DEC-62` semantic status tokens (`bg-warning-soft text-warning-soft-foreground border-warning/30` / `info-soft`) verified. *(Note: `ManualMilestonePanel.tsx` retains pre-existing numbered classes in unrelated legacy timeline badge blocks outside the Phase 20 diff.)*

---

## Anti-Patterns Found

- None blocking Phase 20 goals.
- ℹ️ **Info:** `ManualMilestonePanel.tsx` has pre-existing numbered classes (`bg-success-600`, `bg-warning-500`, `text-success-800`, etc.) in pre-existing timeline/status badge markup outside Phase 20's `readOnly` banner and `APPOINTED` terminal check.

---

## Human Verification & Manual DB Execution Needed

### 1. Manual SQL Migration (`M119`) & Translation Seed Outside Sandbox
**Test:** Execute [M119_align_form_xiv_template_and_signatures.sql](file:///d:/coalrrnextjs/db/migrations/M119_align_form_xiv_template_and_signatures.sql) manually against PostgreSQL, run `npx prisma db pull && npx prisma generate` if schema sync is needed, and execute the translation seeder (`prisma/seed/translations.seed.ts` / `npx prisma db seed`) in an environment with `DATABASE_URL` configured.
**Expected:** `public.document_template` (`FORM_XIV`) maps to `EMPLOYMENT_APP` / `Form-XIV-Template.docx`, `public.document_template_signature` has exactly 2 `HQ_VETTING` rows for `FORM_XIV`, and all `en`/`hi`/`bn` Phase 20 translation keys are present in PostgreSQL.
**Why human / outside sandbox:** Sandbox blocks `.env` / live database credentials (DEC-1 manual SQL execution rule).

### 2. Visual & End-to-End Browser Verification
**Test:** Transition an employment application from `HQ_SCREENING` to `WEBSITE_PUBLICATION`, open `/employment`, inspect the live `PublicationFreezeCountdownBanner`, click **Preview Form-XIV Workspace**, click **Download Website Publication PDF (Form-XIV)**, and confirm mutations are disabled while frozen.
**Expected:** Live `DDd HHh MMm SSs` countdown ticks, `DocumentWorkspaceModal` opens in read-only mode with rendered Form-XIV PDF and working Word/PDF downloads, and `GenericWorkflowActionCenter`, `GenericChecklistWorkspace`, `ManualMilestonePanel`, and `MedicalBoardPanel` lock mutations cleanly.
**Why human:** Visual layout, real PDF conversion/streaming, and live PostgreSQL transaction round-trip cannot be exercised without a running DB & browser session.

---

## Verdict

**PASSED (`22/22` must-haves verified on disk)** — All Phase 20 code, DOCX template XML alignment, freeze enforcement, UI/i18n updates, documentation, TypeScript (`0` errors), and 14 Vitest verification suites (`161 passed | 1 DB-gated skipped`) passed empirically. Manual DB application of `M119_align_form_xiv_template_and_signatures.sql` and translation seeding remain pending outside the sandbox.
