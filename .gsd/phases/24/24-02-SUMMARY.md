---
phase: 24
plan: 02
completed_at: 2026-12-18T15:35:00+05:30
---

# Summary: Phase 24 Plan 02 — `Form-X-Template.docx`, Signature Config & Additional Info (`document_template_field`) Config

## Results
- 3 tasks completed with atomic per-task commits (`3fe22855`, `8fe398df`, `33042785`).
- `src/lib/engines/docx/templates/Form-X-Template.docx` updated: renamed `{SurveyOfficerSignature}` -> `{SurveyorSignature}` and `{AreaPMSignature}` -> `{AreaPersonnelManagerSignature}`, and split the merged `and {EmploymentProposalDate}` and `{LandClerkSignature}        {SurveyOfficerSignature}` runs into clean single-run `<w:t>{TagName}</w:t>` XML elements so all 20 placeholders (13 data + 7 signature tags) are exact unbroken single-run tags aligned 1:1 with `FormXResolver` and `document_template_signature`.
- Rectified `FORM_X` metadata in `prisma/seed/document_template.seed.ts` (`template_name: 'Form-X: Prior Employments & Quota Certificate'`, `category: 'EMPLOYMENT'`, `module_code: MODULE_CODES.EMPLOYMENT_APP`) and seeded all 5 `FORM_X` user-editable override fields (`ApprovalReference`, `ApprovalDate`, `EmploymentsAlreadyOffered`, `CurrentEmploymentSerialNo`, `Remarks`) with `form_x.field.*` i18n keys.
- Registered `'form_x.sign.am_pcde'` in `prisma/seed/role.seed.ts` (`CANONICAL_PERMS` and `roleDefinitions[ROLE_NAMES.AREA_LAND_OFFICER]`, inherited by `SUPER_ADMINISTRATOR`) and updated `prisma/seed/document_template_signature.seed.ts` for `FORM_X` to use canonical `WORKFLOW_STAGE` constants (`WORKFLOW_STAGE.DRAFTING`, `WORKFLOW_STAGE.UNIT_SUBMITTED`, `WORKFLOW_STAGE.AREA_VETTING`) with all 7 signature slots aligned 1:1.
- Added trilingual (`en`, `hi`, `bn`) i18n entries for all 5 `form_x.field.*` keys in `prisma/seed/translations.seed.ts` and `prisma/seed/translations.bn.ts` (under both `employment` and `form_x` namespaces) with zero Devanagari characters in `translations.bn.ts`.
- Authored idempotent, transaction-wrapped manual SQL migration `db/migrations/M124_rectify_form_x_template_and_fields.sql` (data-only DML, not auto-executed against DB per `AGENTS.md`).
- Created `tests/unit/documents/FormXTemplateAndFields.test.ts` (4/4 passing) and verified 19 related document-engine, resolver, dynamic-form, and RBAC test suites (`19` files, `128/128` tests) pass 100%.

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Align 2 Signature Placeholders & Verify All 20 Single-Run XML Tags in `Form-X-Template.docx` | `3fe22855` | ✅ |
| 2 | Rectify `FORM_X` Metadata, 7 Signatures (`form_x.sign.am_pcde`), 5 `document_template_field` Seeds, Manual SQL `M124` & Trilingual Translations | `8fe398df` | ✅ |
| 3 | Add `FormXTemplateAndFields.test.ts` (XML 13+7 Tags, Signatures, Dynamic Schema, Bengali Purity & DOCX Render) | `33042785` | ✅ |

## Deviations Applied
None — executed as planned. Note: pre-existing unstaged working-tree cleanup in `prisma/seed/translations.seed.ts` (removal of 24 legacy `ui.collector_sign.form_ii_*` / `ui.dispatch.gate_award_*` lines that were already duplicated/superseded under `possessionUiTranslations`) was present before plan execution and was committed along with the `form_x` translation additions in `8fe398df`.

## Files Changed
- `src/lib/engines/docx/templates/Form-X-Template.docx` — Renamed `{SurveyOfficerSignature}` -> `{SurveyorSignature}` and `{AreaPMSignature}` -> `{AreaPersonnelManagerSignature}`, and split merged date/signature runs so all 20 placeholders (13 data + 7 signature) are unbroken `<w:t>{TagName}</w:t>` XML runs.
- `prisma/seed/document_template.seed.ts` — Rectified `FORM_X` template metadata to `MODULE_CODES.EMPLOYMENT_APP` (`category: 'EMPLOYMENT'`, `template_name: 'Form-X: Prior Employments & Quota Certificate'`) and added all 5 `FORM_X` `document_template_field` definitions (`ApprovalReference`, `ApprovalDate`, `EmploymentsAlreadyOffered`, `CurrentEmploymentSerialNo`, `Remarks`).
- `prisma/seed/role.seed.ts` — Added `'form_x.sign.am_pcde'` to `CANONICAL_PERMS` and `roleDefinitions[ROLE_NAMES.AREA_LAND_OFFICER].permissions`.
- `prisma/seed/document_template_signature.seed.ts` — Replaced raw `'DRAFTING'` / `'UNIT_SUBMITTED'` / `'AREA_VETTING'` strings on `FORM_X` with `WORKFLOW_STAGE.DRAFTING`, `WORKFLOW_STAGE.UNIT_SUBMITTED`, `WORKFLOW_STAGE.AREA_VETTING` and added the 7th signature slot (`form_x.sign.am_pcde` -> `AMPCDESignature`, `display_order: 7`).
- `prisma/seed/translations.seed.ts` — Added `en` / `hi` translations for all 5 `form_x.field.*` keys under `"employment"` and `"form_x"`.
- `prisma/seed/translations.bn.ts` — Added pure Bengali (`bn`) translations for all 5 `form_x.field.*` keys under `employment` and `form_x` (zero Devanagari characters).
- `db/migrations/M124_rectify_form_x_template_and_fields.sql` — Created idempotent manual SQL migration rectifying `public.document_template` (`FORM_X`), registering and granting `form_x.sign.am_pcde`, deleting duplicate `workflow_state IS NULL` rows in `public.document_template_signature`, aligning all 7 `FORM_X` signature rows, upserting all 5 `public.document_template_field` rows, syncing 30 trilingual `public.translation` rows (`employment`, `form_x`), and asserting invariants in a fail-visible `DO $$` block.
- `tests/unit/documents/FormXTemplateAndFields.test.ts` — Created 4-test suite verifying `Form-X-Template.docx` 13+7 clean single-run XML tags, 1:1 alignment with `document_template_signature.seed.ts` & `role.seed.ts`, `FORM_X` metadata & 5 `document_template_field` seeds, `M124` SQL & Bengali translation purity, `buildDynamicFormSchema` `.safeParse()` validation (`validation.invalid_date`, `validation.invalid_number`, and valid overrides), and end-to-end `DocxGeneratorEngine.generate` rendering with `FormXResolver`.

## Verification
- `Form-X-Template.docx` XML verification (`pizzip`): ✅ `OK 20 20` (13 data + 7 signature tags, all 20 exact `<w:t>{TagName}</w:t>` runs).
- `npx vitest run tests/unit/documents/FormXTemplateAndFields.test.ts`: ✅ Passed (`1` test file, `4/4` tests).
- `npx vitest run tests/unit/documents/FormXTemplateAndFields.test.ts tests/unit/documents/FormXResolver.test.ts tests/unit/documents/FormAResolver.test.ts tests/unit/documents/FormBResolver.test.ts tests/unit/documents/FormCResolver.test.ts tests/unit/documents/FormDResolver.test.ts tests/unit/documents/FormATemplateAndFields.test.ts tests/unit/documents/FormBTemplateAndFields.test.ts tests/unit/documents/FormCTemplateAndFields.test.ts tests/unit/documents/FormDTemplateAndFields.test.ts tests/unit/documents/FormVIIAdjacentColliery.test.ts tests/unit/components/DynamicForm.test.tsx tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts tests/unit/modules/document-engine/FormB_C_D_VIII_Resolvers.test.ts tests/unit/modules/document-engine/DocumentAttestationService.test.ts tests/unit/modules/document-engine/GetDocumentInstanceStatusUseCase.test.ts tests/unit/modules/document-engine/ReviewDocumentInstanceUseCase.test.ts tests/unit/modules/document-engine/StatutoryResolversPhase3.test.ts tests/unit/core/authorization/rbac-invariants.test.ts`: ✅ Passed (`19` test files, `128/128` tests).
- `npx eslint prisma/seed/role.seed.ts prisma/seed/translations.bn.ts tests/unit/documents/FormXTemplateAndFields.test.ts`: ✅ Passed (`0` errors, `0` warnings; `document_template.seed.ts`, `document_template_signature.seed.ts`, and `translations.seed.ts` introduced `0` errors on newly edited lines alongside pre-existing lint errors elsewhere in those files).
- `npx tsc --noEmit`: `0` errors across all Phase 24 Plan 02 modified/created files; `1` pre-existing unrelated error in `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)` (`Property 'screening_data' does not exist on type 'EmploymentApp'`).

## Manual SQL Gate (`AGENTS.md`)
- Review and execute `db/migrations/M124_rectify_form_x_template_and_fields.sql` manually against PostgreSQL (`BEGIN; ... COMMIT;`).
- `M124` is data-only DML (no DDL schema changes), so `prisma/schema.prisma` remains unchanged.

## Deferred
- `db/migrations/README.md` registry entry for `M124` and `docs/document-engine.md` update (outside `24-02-PLAN.md` `files_modified` scope).
- `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)`: pre-existing TypeScript error (`screening_data` on `EmploymentApp`).
