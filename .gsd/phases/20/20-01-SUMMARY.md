---
phase: 20
plan: 01
completed_at: 2026-12-17T17:30:00+05:30
status: complete_on_disk
---

# Summary: Phase 20 Plan 01 — FormXIVResolver Rewrite, DOCX Template XML Alignment & DB Template Config

## Results
- All 3 tasks in [20-01-PLAN.md](file:///d:/coalrrnextjs/.gsd/phases/20/20-01-PLAN.md) completed on disk.
- `npx tsc --noEmit` exited with code `0` (zero TypeScript errors).
- `FormXIVResolver.test.ts`: **5 passed (5)** (including `DocxGeneratorEngine.generate('Form-XIV-Template.docx', ...)` XML smoke verification).
- `StatutoryResolversPhase3.test.ts`: **13 passed (13)**.
- `DocumentTemplateSignatureRules.test.ts`: **10 passed | 2 failed (12)** — all `FORM_XIV` coverage, canonical `HQ_VETTING` workflow state, `CANONICAL_PERMS`, and internal-only checks passed; 2 pre-existing unrelated assertions fail because `DocumentTemplateSignatureRules.test.ts` looks up Title Case keys (`'Citizen'`, `'Land Clerk'`) in `roleDefinitions` (`prisma/seed/role.seed.ts`) after roles migrated to `UPPER_SNAKE_CASE`.

## Execution Notes, Tooling Transparency & Deviations
- **Code discovery (`codebase-memory`):** Used `codebase-memory` MCP (`list_projects`, `search_graph`, `trace_path`) for `FormXIVResolver`, `resolveEmploymentEntityScope`, `FormVResolver`, `FormVIResolver`, `FormVIIIResolver`, and `PublishEmploymentApplicationUseCase` before editing, plus `read_file` on `prisma/schema.prisma` and target files.
- **Reuse-first (`AGENTS.md`):** Reused `formatDOB`, `formatFixedNumber` (`@/lib/utils/formatters`), `parseTimestamp` (`@/shared/utils/epoch`), `getDisplayPlotNo` (`@/shared/utils/plot.utils`), `employmentConfig` (`@/core/config/employment.config`), and `IdentityCryptoService` (`@/core/security/IdentityCryptoService`).
- **Git commit note:** `git add` in the sandbox failed with `error: unable to write file .git/objects/...: Permission denied`, so changes remain uncommitted on disk for review/commit outside the sandbox (consistent with the existing uncommitted Phase 17 working tree).
- **DB & Seed Changes (`AGENTS.md`):**
  - Files touched: [document_template.seed.ts](file:///d:/coalrrnextjs/prisma/seed/document_template.seed.ts), [document_template_signature.seed.ts](file:///d:/coalrrnextjs/prisma/seed/document_template_signature.seed.ts), [M119_align_form_xiv_template_and_signatures.sql](file:///d:/coalrrnextjs/db/migrations/M119_align_form_xiv_template_and_signatures.sql).
  - Manual SQL migration `M119` was authored for manual DBA review and **was NOT executed** against PostgreSQL (`prisma migrate dev` was not run, per DEC-1). After executing `M119` manually against PostgreSQL, run `npx prisma db pull && npx prisma generate` if schema inspection/sync is needed.
  - Translations: **Skipped** — trilingual (`en`/`hi`/`bn`) UI translation keys for Phase 20 are scoped to `20-04-PLAN.md`.

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Rewrite `FormXIVResolver.ts` & normalize `{AcquisitionMode}` split XML run in `Form-XIV-Template.docx` | Uncommitted (sandbox `.git/objects` read-only) | ✅ |
| 2 | Align `document_template` / `document_template_signature` seeds & author manual SQL `M119` | Uncommitted (sandbox `.git/objects` read-only) | ✅ |
| 3 | Add `FormXIVResolver.test.ts` (incl. `DocxGeneratorEngine` render check) & update `StatutoryResolversPhase3.test.ts` | Uncommitted (sandbox `.git/objects` read-only) | ✅ |

## Deviations Applied
- **Task 1 (`ts2322` BigInt normalization):** Normalized `scheduleIds` to `bigint[]` (`typeof id === 'bigint' ? id : BigInt(id)`) so Prisma `plot_schedule.findMany({ where: { schedule_id: { in: scheduleIds } } })` satisfies strict TypeScript typing.
- **Task 3 (`StatutoryResolversPhase3.test.ts` mock):** Added `land_owner: { findFirst: vi.fn(), findMany: vi.fn() }` to the `@/lib/db` mock in `StatutoryResolversPhase3.test.ts` to support batch landowner resolution in `FormXIVResolver`.

## Files Changed
- [FormXIVResolver.ts](file:///d:/coalrrnextjs/src/modules/document-engine/application/resolvers/FormXIVResolver.ts) — Rewrote `resolve()` to load `employment.application`, `nominee_pool`, `nominee_pool_contribution` -> `share_register`, batch-fetch `plot_schedule` (`mouza`), `acq_proposal` (`project`, `area`, `acqu_mode`), `land_owner`, and `form_i_claim`, resolve all 20 DOCX tags + `VoterNo` + `Status` with clean `'—'` / `'Pending Publication'` / `'None'` / `'General'` fallbacks and zero legacy dummy strings.
- [Form-XIV-Template.docx](file:///d:/coalrrnextjs/src/lib/engines/docx/templates/Form-XIV-Template.docx) — Merged split `<w:r>` XML runs around `{AcquisitionMode}` into a single contiguous `<w:t>{AcquisitionMode}</w:t>` run (69 balanced `<w:t>`/`<w:r>` tags; 20 intact placeholders).
- [document_template.seed.ts](file:///d:/coalrrnextjs/prisma/seed/document_template.seed.ts) — Aligned `FORM_XIV` to `MODULE_CODES.EMPLOYMENT_APP`, `category: 'PUBLICATION'`, `output_format: 'PDF'`, `is_statutory: true`, `version: '2.0'`, `storage_path: 'Form-XIV-Template.docx'`.
- [document_template_signature.seed.ts](file:///d:/coalrrnextjs/prisma/seed/document_template_signature.seed.ts) — Updated `FORM_XIV` section header comment while preserving canonical `workflow_state: 'HQ_VETTING'` on `form_xiv.sign.land_officer_hq` and `form_xiv.sign.gm_lre_hq`.
- [M119_align_form_xiv_template_and_signatures.sql](file:///d:/coalrrnextjs/db/migrations/M119_align_form_xiv_template_and_signatures.sql) — Idempotent manual SQL aligning `public.document_template` (`FORM_XIV` -> `EMPLOYMENT_APP`) and deduplicating/normalizing `public.document_template_signature` (`HQ_VETTING`).
- [FormXIVResolver.test.ts](file:///d:/coalrrnextjs/tests/unit/modules/document-engine/FormXIVResolver.test.ts) — Unit tests for all 20 placeholders, `VoterNo`/`VoterCardNo` parity, `PermanentAddress` fallback chain, optional defaults, `IsUnderPhysicalPossession`, zero dummy literals, and `DocxGeneratorEngine.generate('Form-XIV-Template.docx', ...)` smoke verification.
- [StatutoryResolversPhase3.test.ts](file:///d:/coalrrnextjs/tests/unit/modules/document-engine/StatutoryResolversPhase3.test.ts) — Updated `FormXIVResolver` describe block and `@/lib/db` mock (`land_owner`) to match the 20-tag Employment Synopsis contract.
- [20-01-SUMMARY.md](file:///d:/coalrrnextjs/.gsd/phases/20/20-01-SUMMARY.md) — Execution summary.

## Verification
- `node -e` DOCX XML check on `Form-XIV-Template.docx`: ✅ Passed (`w:t` 69/69, `w:r` 69/69, `Docxtemplater` compiles cleanly, 20 raw `{...}` tags including `{AcquisitionMode}`).
- `npx vitest run tests/unit/modules/document-engine/FormXIVResolver.test.ts tests/unit/modules/document-engine/StatutoryResolversPhase3.test.ts tests/unit/modules/document-engine/DocumentTemplateSignatureRules.test.ts`:
  - `FormXIVResolver.test.ts`: ✅ 5/5 passed
  - `StatutoryResolversPhase3.test.ts`: ✅ 13/13 passed
  - `DocumentTemplateSignatureRules.test.ts`: ⚠️ 10/12 passed (2 pre-existing unrelated Title Case `roleDefinitions['Citizen']` / `'Land Clerk'` failures; all `FORM_XIV` checks passed)
- `npx tsc --noEmit`: ✅ Exited with code `0`.
