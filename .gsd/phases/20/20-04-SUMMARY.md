---
phase: 20
plan: 04
completed_at: 2026-12-17T18:36:00+05:30
status: complete_on_disk
---

# Summary: Phase 20 Plan 04 — 21-Day Freeze Countdown Banner, DocumentWorkspaceModal `readOnly`, UI Lock Propagation, i18n & Tests

## Results
- All 3 tasks in [20-04-PLAN.md](file:///d:/coalrrnextjs/.gsd/phases/20/20-04-PLAN.md) completed on disk.
- `npx tsc --noEmit`: exited with code `0` (`0` errors across the codebase after final edits).
- Targeted UI + Phase 20 freeze Vitest suites: **6/6 files passed, 50/50 tests passed**:
  - [PublicationFreezeBanner.test.tsx](file:///d:/coalrrnextjs/tests/unit/employment/PublicationFreezeBanner.test.tsx): **6/6 passed**
  - [DocumentWorkspaceModal.test.tsx](file:///d:/coalrrnextjs/tests/unit/documents/DocumentWorkspaceModal.test.tsx): **7/7 passed** (5 existing + 2 new `readOnly` / server `isFrozen` tests)
  - [generic-workflow-workspace.test.tsx](file:///d:/coalrrnextjs/tests/unit/workflow/generic-workflow-workspace.test.tsx): **6/6 passed** (updated `Review` visibility test for `REQUEST_REVIEW` route gating)
  - [forward-return-dialogs.test.tsx](file:///d:/coalrrnextjs/tests/unit/workflow/forward-return-dialogs.test.tsx): **7/7 passed**
  - [plan-15-04-portal-ui.test.tsx](file:///d:/coalrrnextjs/tests/unit/citizen/plan-15-04-portal-ui.test.tsx): **8/8 passed**
  - [freeze-lock-enforcement.test.ts](file:///d:/coalrrnextjs/tests/unit/employment/freeze-lock-enforcement.test.ts): **16/16 passed**
- Full `tests/unit/employment/` directory run: **19/30 files passed, 234/273 tests passed** (the 11 failing files / 39 tests are pre-existing employment repository/mock/wizard tests unrelated to `20-04`; `PublicationFreezeBanner.test.tsx` and `freeze-lock-enforcement.test.ts` passed completely).
- Static compliance checks:
  - `prisma/seed/translations.bn.ts`: **0** Devanagari codepoints (`[\u0900-\u0963\u0966-\u097F]`).
  - `DEC-62` numbered status scale check (`bg|text|border-{success|warning|info|destructive}-50..950`): **0** occurrences in `PublicationFreezeCountdownBanner.tsx`, `GenericWorkflowActionCenter.tsx`, `DocumentWorkspaceModal.tsx`, and `GenericChecklistWorkspace.tsx`.
- Translation DB seeding (`seedTranslations(createRawPrismaClient())`): blocked in sandbox because `.env` / `DATABASE_URL` is not exposed inside the sandbox (`Error: DATABASE_URL is not set`). Seed files (`prisma/seed/translations.seed.ts` and `prisma/seed/translations.bn.ts`) are updated on disk and ready for `npx tsx` / `prisma db seed` outside the sandbox.

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Add `readOnly`/`readOnlyReason` + server `isFrozen`/`freezeReason` handling to `DocumentWorkspaceModal.tsx`; create module-agnostic `PublicationFreezeCountdownBanner.tsx`; add freeze locks + `REQUEST_REVIEW` route gating to `GenericWorkflowActionCenter.tsx`; wire `EmploymentView.tsx` | Uncommitted on disk | ✅ |
| 2 | Add `readOnly` support & `DEC-62` banner to `MedicalBoardPanel.tsx`; align read-only banners and modal `readOnly` passthrough in `GenericChecklistWorkspace.tsx` and `ManualMilestonePanel.tsx` (including `'APPOINTED'` terminal check) | Uncommitted on disk | ✅ |
| 3 | Add trilingual (`en`, `hi`, `bn`) translation keys in `translations.seed.ts` and `translations.bn.ts`; update `docs/employment.md` and `docs/usermanual/M09_Employment_Management.md`; create `PublicationFreezeBanner.test.tsx` and extend `DocumentWorkspaceModal.test.tsx` | Uncommitted on disk | ✅ |

## Deviations Applied
- **[Rule 1 - Test Alignment]** Updated [generic-workflow-workspace.test.tsx](file:///d:/coalrrnextjs/tests/unit/workflow/generic-workflow-workspace.test.tsx) so the `employment_application` test (whose mock `/api/workflow/spine/route` returns only `FORWARD` and `RETURN`) asserts `Review` is hidden, and added a dedicated test case verifying `Review` renders when `REQUEST_REVIEW` is present in `routes`.
- **[Documentation Parity]** Updated [M09_Employment_Management.md](file:///d:/coalrrnextjs/docs/usermanual/M09_Employment_Management.md) Phase 7 alongside [employment.md](file:///d:/coalrrnextjs/docs/employment.md) to document the live 21-day countdown banner, read-only `DocumentWorkspaceModal` Form-XIV preview, and direct Form-XIV PDF download.
- **[Module-Agnostic Props]** `PublicationFreezeCountdownBanner.tsx` accepts generic `entityId`, `documentPdfFileId`, `onOpenDocumentWorkspace`, and `translationNamespace` props alongside `applicationId`, `formXivPdfFileId`, and `onPreviewWorkspace` without any hardcoded `'EMPLOYMENT_APP'` reference.

## Files Changed
- [DocumentWorkspaceModal.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/DocumentWorkspaceModal.tsx) — Added `readOnly`/`readOnlyReason` props, `workspaceFrozen`/`workspaceFreezeReason` server freeze state (reset on close/fetch), immediate `effectiveReadOnly` auto-generate skip, `DEC-62` lock banner, hidden `Generate`/`Regenerate`/`Sign`, locked `DynamicForm`, and preserved `FilePreview` + Word/PDF downloads.
- [PublicationFreezeCountdownBanner.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/employment/PublicationFreezeCountdownBanner.tsx) — Created module-agnostic live 1-second `DDd HHh MMm SSs` countdown banner with `DEC-62` semantic status styling, Form-XIV workspace preview trigger, and direct `/api/files/[fileId]/download?format=pdf` link (with workspace fallback).
- [GenericWorkflowActionCenter.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/workflow/GenericWorkflowActionCenter.tsx) — Added `summary?.freezeStatus?.isFrozen` lock banner + disabled claim/unclaim/forward/return/recall/review controls, and `['workflow-spine-route']` `useQuery` gating `Review` visibility on `REQUEST_REVIEW`.
- [EmploymentView.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/EmploymentView.tsx) — Extended `EmploymentApp`, wired `PublicationFreezeCountdownBanner`, Form-XIV preview/download actions in Statutory Documents bar, `readOnly={isReadOnlyLocked}` on `DocumentWorkspaceModal`, and `readonly`/`readOnly` propagation to `GenericChecklistWorkspace`, `ManualMilestonePanel`, and `MedicalBoardPanel`.
- [MedicalBoardPanel.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/employment/MedicalBoardPanel.tsx) — Added `readOnly?: boolean` prop, `useAppTranslation('employment')`, disabled schedule/result/Form-O controls, and `DEC-62` lock banner.
- [GenericChecklistWorkspace.tsx](file:///d:/coalrrnextjs/src/core/checklist/components/GenericChecklistWorkspace.tsx) — Added top-level `DEC-62` translated read-only lock banner (`checklist_ui.locked_readonly`) when `readonly === true` and forwarded `readOnly={readonly}` to `DocumentWorkspaceModal`.
- [ManualMilestonePanel.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/ManualMilestonePanel.tsx) — Added `'APPOINTED'` to `isTerminal`, rendered `DEC-62` read-only banner (`milestones_ui.locked_readonly`) when `readOnly === true`, and aligned lock banner tokens to `DEC-62`.
- [translations.seed.ts](file:///d:/coalrrnextjs/prisma/seed/translations.seed.ts) & [translations.bn.ts](file:///d:/coalrrnextjs/prisma/seed/translations.bn.ts) — Added `en`/`hi`/`bn` keys under `common` (`checklist_ui.locked_readonly`, `milestones_ui.locked_readonly`), `workflow` (`workflow_frozen_locked`, `workflow_frozen_desc`, `workflow_frozen_window_elapsed`), and `employment` (`publication_freeze_*`, `publication_started_at`, `publication_expires_at`, `publication_countdown_label`, `preview_form_xiv_workspace`, `download_form_xiv_notice`, `medical_board_locked_readonly`).
- [employment.md](file:///d:/coalrrnextjs/docs/employment.md) & [M09_Employment_Management.md](file:///d:/coalrrnextjs/docs/usermanual/M09_Employment_Management.md) — Documented Phase 20 deliverables, `M119` manual migration note, live countdown banner, and Form-XIV preview/download.
- [PublicationFreezeBanner.test.tsx](file:///d:/coalrrnextjs/tests/unit/employment/PublicationFreezeBanner.test.tsx), [DocumentWorkspaceModal.test.tsx](file:///d:/coalrrnextjs/tests/unit/documents/DocumentWorkspaceModal.test.tsx), and [generic-workflow-workspace.test.tsx](file:///d:/coalrrnextjs/tests/unit/workflow/generic-workflow-workspace.test.tsx) — Added and updated React unit test suites.

## Verification
- `npx vitest run tests/unit/employment/PublicationFreezeBanner.test.tsx tests/unit/employment/freeze-lock-enforcement.test.ts tests/unit/documents/DocumentWorkspaceModal.test.tsx tests/unit/workflow/generic-workflow-workspace.test.tsx tests/unit/workflow/forward-return-dialogs.test.tsx tests/unit/citizen/plan-15-04-portal-ui.test.tsx`: ✅ **6/6 files, 50/50 tests passed**.
- `npx tsc --noEmit`: ✅ **Exit code 0**.
- Devanagari & `DEC-62` static checks: ✅ **0 violations**.
