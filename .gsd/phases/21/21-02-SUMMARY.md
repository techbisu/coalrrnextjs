---
phase: 21
plan: 02
completed_at: 2026-12-18T10:57:00+05:30
---

# Summary: Phase 21 Plan 02 — `Form-B-Template.docx`, Signature Config & Additional Info (`document_template_field`) Config

## Results
- 3 tasks completed with atomic per-task commits (`c4eb05b9`, `3ee9f72d`, `03341d7a`).
- `src/lib/engines/docx/templates/Form-B-Template.docx` repaired: wrapped Table 0 Row 3 in `{#Plots}` (before `{SerialNo}` in Col 1) and `{/Plots}` (after `{PlotTotalPossessedArea}` in Col 11), populated Col 11 (`Total`) with `{PlotTotalPossessedArea}`, removed all 7 stray `'Collection'` runs after items 12–18 (`WorkingAreaStatus` through `LandInventoryStatus`) while preserving item 11's `(Collection from ALDO)`, fixed `'Weather any relaxation'` -> `'Whether any relaxation'` in item 8, renamed `{SurveyOfficerSignature}` -> `{SurveyorSignature}`, and collapsed the split `{PhysicalPossessionDate}` XML run.
- Rectified `FORM_B` metadata (`template_name: 'Form-B: Certificate of Possession of Land'`, `category: 'EMPLOYMENT'`, `module_code: MODULE_CODES.EMPLOYMENT_APP`) and seeded all 10 user-editable/additional-info `document_template_field` rows (`PackageDealReference`, `RelaxationReference`, `ObjectionStatus`, `WorkingAreaStatus` (`select`: `['Yes', 'No']`), `PreviousAcquisitionStatus`, `ErstwhileManagementStatus`, `NationalizationDamageStatus`, `StateGovernmentLandStatus`, `MutationStatus`, `LandInventoryStatus`) with `form_b.field.*` i18n keys.
- Registered `'form_b.sign.land_clerk'` in `prisma/seed/role.seed.ts` (`CANONICAL_PERMS` and `ROLE_NAMES.LAND_CLERK`) and aligned all 4 `FORM_B` rows in `prisma/seed/document_template_signature.seed.ts` 1:1 with the DOCX signature placeholders using `WORKFLOW_STAGE.DRAFTING` and `WORKFLOW_STAGE.UNIT_SUBMITTED`.
- Added trilingual (`en`, `hi`, `bn`) i18n entries for all 10 `FORM_B` fields under both `employment` (`form_b.field.*`) and `form_b` (`field.*`) in `prisma/seed/translations.seed.ts` and `prisma/seed/translations.bn.ts` with zero Devanagari characters in `translations.bn.ts`.
- Authored idempotent, transaction-wrapped manual SQL migration `db/migrations/M121_rectify_form_b_template_and_fields.sql` (data-only DML, not auto-executed against DB per `AGENTS.md`).
- Verified `FormBTemplateAndFields.test.ts` (4/4) and 9 related document-engine / dynamic-form test suites (61/61 tests) pass 100%.

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Fix `Form-B-Template.docx` XML Tags, Loop, Typos & Signature Placeholders | `c4eb05b9` | ✅ |
| 2 | Rectify `FORM_B` Metadata, Signatures, `document_template_field` Seeds, Manual SQL `M121` & Translations | `3ee9f72d` | ✅ |
| 3 | Add `FormBTemplateAndFields.test.ts` (XML, Signatures, Dynamic Schema, Bengali Purity & DOCX Render) | `03341d7a` | ✅ |

## Deviations Applied
None — executed as planned (also collapsed the split `{PhysicalPossessionDate` / `}` XML run inside `Form-B-Template.docx` during Task 1 so all 39 template tokens remain single-run in `word/document.xml`, and used `WORKFLOW_STAGE.DRAFTING` / `WORKFLOW_STAGE.UNIT_SUBMITTED` in `document_template_signature.seed.ts` for ESLint compliance).

## Files Changed
- `src/lib/engines/docx/templates/Form-B-Template.docx` — Wrapped Table 0 Row 3 with `{#Plots}` / `{/Plots}`, added `{PlotTotalPossessedArea}` in Row 3 Col 11, removed 7 stray `'Collection'` runs on items 12–18, fixed `'Weather'` -> `'Whether'`, renamed `{SurveyOfficerSignature}` -> `{SurveyorSignature}`, and merged the split `{PhysicalPossessionDate}` run.
- `prisma/seed/document_template.seed.ts` — Rectified `FORM_B` metadata (`Form-B: Certificate of Possession of Land`, `category: 'EMPLOYMENT'`, `module_code: MODULE_CODES.EMPLOYMENT_APP`) and added the 10 `FORM_B` `document_template_field` definitions (`form_b.field.*`).
- `prisma/seed/document_template_signature.seed.ts` — Updated `FORM_B` signature rules to 4 canonical rows (`form_b.sign.land_clerk`, `form_b.sign.surveyor` in `WORKFLOW_STAGE.DRAFTING`; `form_b.sign.colliery_manager`, `form_b.sign.project_agent` in `WORKFLOW_STAGE.UNIT_SUBMITTED`) matching `{LandClerkSignature}`, `{SurveyorSignature}`, `{ManagerSignature}`, `{AgentSignature}` 1:1.
- `prisma/seed/role.seed.ts` — Added `'form_b.sign.land_clerk'` to `CANONICAL_PERMS` and `roleDefinitions[ROLE_NAMES.LAND_CLERK].permissions`.
- `prisma/seed/translations.seed.ts` — Added `en`/`hi` entries for all 10 `FORM_B` fields under both `"employment"` (`form_b.field.*`) and `"form_b"` (`field.*`).
- `prisma/seed/translations.bn.ts` — Added pure Bengali (`bn`) entries for all 10 `FORM_B` fields under both `employment` and `form_b` (zero Devanagari characters).
- `db/migrations/M121_rectify_form_b_template_and_fields.sql` — Created idempotent manual SQL migration rectifying `public.document_template` (`FORM_B`), registering/granting `'form_b.sign.land_clerk'`, deleting duplicate `workflow_state IS NULL` rows and aligning 4 `public.document_template_signature` rows, upserting 10 `public.document_template_field` rows, syncing 60 trilingual `public.translation` rows, and verifying counts in a `DO $$` block.
- `tests/unit/documents/FormBTemplateAndFields.test.ts` — Created 4-test suite verifying `Form-B-Template.docx` XML/loop/typos/1:1 signature alignment, seed + M121 SQL + Bengali purity, `buildDynamicFormSchema` (`safeParse`, `'validation.required'`) across all 10 `FORM_B` fields, and `DocxGeneratorEngine.generate` end-to-end rendering with `FormBResolver` output (both signed and unsigned).

## Verification
- `Form-B-Template.docx` XML tag & Docxtemplater check: ✅ `OK 39` (`{#Plots}`, `{/Plots}`, `{PlotTotalPossessedArea}`, `{LandClerkSignature}`, `{SurveyorSignature}`, `{ManagerSignature}`, `{AgentSignature}`; zero `Weather`, zero `Status}Collection`, zero `{SurveyOfficerSignature}`; 6 rendered Table 0 rows with 2 sample plots).
- `npx vitest run tests/unit/documents/FormBTemplateAndFields.test.ts`: ✅ Passed (`1` test file, `4/4` tests).
- `npx vitest run tests/unit/documents/FormBTemplateAndFields.test.ts tests/unit/documents/FormBResolver.test.ts tests/unit/documents/FormATemplateAndFields.test.ts tests/unit/documents/FormAResolver.test.ts tests/unit/documents/DocumentWorkspaceModal.test.tsx tests/unit/documents/DocumentWorkspaceGenerationFix.test.ts tests/unit/modules/document-engine/FormB_C_D_VIII_Resolvers.test.ts tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts tests/unit/modules/document-engine/StatutoryResolversPhase3.test.ts`: ✅ Passed (`9` test files, `61/61` tests).
- `npx eslint prisma/seed/role.seed.ts prisma/seed/translations.bn.ts tests/unit/documents/FormBTemplateAndFields.test.ts`: ✅ Passed (`0` errors, `0` warnings).
- `npx tsc --noEmit`: `0` errors in all Phase 21 Plan 02 files; `1` pre-existing unrelated error in `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)` (`Property 'screening_data' does not exist on type 'EmploymentApp'`).
- `npx vitest run tests/unit/modules/document-engine/DocumentTemplateSignatureRules.test.ts`: `10/12` passed (including `CANONICAL_PERMS` registration, citizen exclusion, and canonical `workflow_state` checks); `2` pre-existing failures referencing legacy Title Case role keys (`'Citizen'`, `'Land Clerk'`) instead of `ROLE_NAMES.*`.

## Manual SQL Gate (`AGENTS.md`)
- Review and execute `db/migrations/M121_rectify_form_b_template_and_fields.sql` manually against PostgreSQL (`BEGIN; ... COMMIT;`).
- `M121` is data-only DML (no DDL schema changes), so `prisma/schema.prisma` remains unchanged (`npx prisma db pull && npx prisma generate` is not needed unless local DB has unrelated pending DDL).

## Deferred
- `db/migrations/README.md` registry entry for `M121` and `docs/document-engine.md` update (outside `21-02-PLAN.md` `files_modified` scope).
- `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)`: pre-existing TypeScript error (`screening_data` on `EmploymentApp`).
- `tests/unit/modules/document-engine/DocumentTemplateSignatureRules.test.ts` lines 129–142 / 202: pre-existing failures using legacy Title Case role keys instead of `ROLE_NAMES.*`.
