---
phase: 20
plan: 02
completed_at: 2026-12-17T17:00:00+05:30
---

# Summary: Phase 20 Plan 02 — `FORM_A` Template (`Form-A-Template.docx`), Signature Config & Additional Info (`document_template_field`) Config

## Results
- 3 tasks completed with atomic per-task commits (`89485d54`, `28f2dcc8`, `a9960659`).
- `src/lib/engines/docx/templates/Form-A-Template.docx` repaired: balanced `{#Plots}` / `{/Plots}` across the plots row, removed stray leading `/` from `/{OwnershipReference}` -> ` {OwnershipReference}`, and added 3 ECL statutory signature block placeholders (`{LandClerkSignature}`, `{SurveyorSignature}`, `{ManagerSignature}`) aligned 1:1 with `public.document_template_signature`.
- Rectified `FORM_A` template metadata (`MODULE_CODES.EMPLOYMENT_APP`, `category: 'EMPLOYMENT'`, `Form-A: Landowner Employment Nomination Deed`) and seeded 4 user-supplied `document_template_field` definitions (`FatherName`, `NomineeFatherName`, `NominationReason`, `NomineePanNo`) with trilingual (`en`, `hi`, `bn`) i18n keys (`form_a.field.*`) and zero Devanagari in `translations.bn.ts`.
- Authored idempotent, transaction-wrapped manual SQL migration `db/migrations/M120_rectify_form_a_template_and_fields.sql` (data-only DML, not auto-executed against DB per `AGENTS.md`).
- Inspected `src/shared/schemas/dynamic-form.schema.ts` and confirmed `buildDynamicFormSchema` validates `text`/`textarea` required/optional fields via `.safeParse()` using `validation.*` keys only (`'validation.required'`).
- Verified `FormATemplateAndFields.test.ts` (4/4), `FormAResolver.test.ts` (7/7), `SaveDocumentFormUseCase.test.ts` (8/8), and `nomination-form-a-download-route.test.ts` (6/6) pass 100% (`25/25`).

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Fix `Form-A-Template.docx` XML Tags & Align Signature Placeholders | `89485d54` | ✅ |
| 2 | Rectify `FORM_A` Template Config, Add `document_template_field` Seeds, Manual SQL `M120`, & Translations | `28f2dcc8` | ✅ |
| 3 | Guard Form-V DOCX Loop & Add `FormATemplateAndFields.test.ts` | `a9960659` | ✅ |

## Deviations Applied
- `[Rule 1 - Bug]` Updated `src/lib/engines/docx/generator.ts` (Step 4 & Step 7): Step 7 (`Form-V table row loop setup`) matched any template containing `"Details of the plots/land offered for this employment"`, which hijacked `Form-A-Template.docx` (which shares that section heading) and replaced its `{#NominatedPlots}` row with `{#LandScheduleTable}`, dropping plot rows and leaving unmerged `{#LandScheduleTable}`/`{/LandScheduleTable}` tags during `FormAResolver` rendering. Added `isFormVTemplate` guard (`baseName.toUpperCase().includes("FORM-V") || docXml.includes("APPLICATION OF NOMINEE FOR EMPLOYMENT AGAINST LAND")`) so Step 7 runs exclusively for Form-V while Step 4 runs cleanly for Form-A.
- `src/shared/schemas/dynamic-form.schema.ts` required no code edits after inspection because `buildDynamicFormSchema` already trims required `text`/`textarea` values, emits `'validation.required'` i18n keys, permits optional fields (`NomineePanNo`) to be empty/undefined/null, and uses `.safeParse()`.

## Files Changed
- `src/lib/engines/docx/templates/Form-A-Template.docx` — Closed `{#Plots}` with `{/Plots}` in its own run after `{Remarks}`, changed `/{OwnershipReference}` -> ` {OwnershipReference}`, and added 3-column official ECL signature table (`{LandClerkSignature}`, `{SurveyorSignature}`, `{ManagerSignature}`).
- `prisma/seed/document_template_signature.seed.ts` — Verified `FORM_A` signature rules (`DRAFTING` / `UNIT_SUBMITTED`, `form_a.sign.land_clerk`, `form_a.sign.surveyor`, `form_a.sign.colliery_manager`, internal ECL roles only) and aligned section comment.
- `prisma/seed/document_template.seed.ts` — Rectified `FORM_A` entry (`module_code: MODULE_CODES.EMPLOYMENT_APP`, `category: 'EMPLOYMENT'`, `template_name: 'Form-A: Landowner Employment Nomination Deed'`) and added 4 `FORM_A` `document_template_field` entries (`FatherName`, `NomineeFatherName`, `NominationReason`, `NomineePanNo`).
- `prisma/seed/translations.seed.ts` — Added `en`/`hi` entries for `form_a.field.father_name`, `form_a.field.nominee_father_name`, `form_a.field.nomination_reason`, and `form_a.field.nominee_pan_no` under both `"employment"` and `"form_a"`.
- `prisma/seed/translations.bn.ts` — Added clean Bengali (`bn`) entries for all 4 `FORM_A` field keys under both `employment` and `form_a` (zero Devanagari characters).
- `db/migrations/M120_rectify_form_a_template_and_fields.sql` — Created idempotent manual SQL migration rectifying `public.document_template` (`FORM_A`), syncing `public.document_template_signature` (`FORM_A` 3 rows), upserting `public.document_template_field` (4 `FORM_A` rows), syncing 24 trilingual rows in `public.translation`, and running a fail-visible `DO $$` verification block.
- `src/lib/engines/docx/generator.ts` — Guarded Step 7 (`LandScheduleTable` rewrite) to Form-V templates only and excluded Form-V from Step 4 (`NominatedPlots`) so `Form-A-Template.docx` renders plot schedules and ownership references cleanly.
- `tests/unit/documents/FormATemplateAndFields.test.ts` — Created 4-test suite verifying `Form-A-Template.docx` XML validity/tags/signatures, `document_template.seed.ts` + Bengali translation purity, `buildDynamicFormSchema` validation with `validation.required`, and `DocxGeneratorEngine.generate` end-to-end rendering with `FormAResolver` output (both signed and unsigned).

## Verification
- `Form-A-Template.docx` XML & tag check (PowerShell `[System.Xml.XmlDocument]` + ZipFile): ✅ `OK XML_VALID TAGS=39` (`{#Plots}`, `{/Plots}`, `{OwnershipReference}`, `{LandClerkSignature}`, `{SurveyorSignature}`, `{ManagerSignature}`, zero `/{OwnershipReference}`).
- Bengali Devanagari check (`npx tsx` on `prisma/seed/translations.bn.ts`): ✅ `BN_OK` (zero Devanagari characters; all 4 `employment` and `form_a` keys present).
- `npx vitest run tests/unit/documents/FormATemplateAndFields.test.ts tests/unit/documents/FormAResolver.test.ts tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts tests/unit/claims/nomination-form-a-download-route.test.ts`: ✅ Passed (4 test files, 25/25 tests passed: `FormATemplateAndFields.test.ts` 4/4, `FormAResolver.test.ts` 7/7, `SaveDocumentFormUseCase.test.ts` 8/8, `nomination-form-a-download-route.test.ts` 6/6).
- `npx eslint src/lib/engines/docx/generator.ts src/shared/schemas/dynamic-form.schema.ts tests/unit/documents/FormATemplateAndFields.test.ts`: ✅ Passed (0 errors, 0 warnings).
- Broader document suite (`npx vitest run tests/unit/documents tests/unit/modules/document-engine tests/unit/claims/nomination-form-a-download-route.test.ts tests/unit/employment/statutory-forms-download-routes.test.ts`): 18/20 files passed (141/145 tests); pre-existing unrelated failures in `tests/unit/documents/file-upload-route.test.ts` (2/4 tests expecting 200 getting 400) and `tests/unit/modules/document-engine/DocumentTemplateSignatureRules.test.ts` (2/12 tests referencing Title Case role keys `'Citizen'` / `'Land Clerk'` after M110 uppercase role migration).
- `npx tsc --noEmit`: 0 errors in all Phase 20 Plan 02 files; 1 pre-existing unrelated error in `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)` (`Property 'screening_data' does not exist on type 'EmploymentApp'`).

## Manual SQL Gate (`AGENTS.md`)
- Review and execute `db/migrations/M120_rectify_form_a_template_and_fields.sql` manually against PostgreSQL.
- `M120` is data-only DML (no DDL schema changes), so `prisma/schema.prisma` remains unchanged (`npx prisma db pull && npx prisma generate` is not needed unless local DB has unrelated pending DDL).

## Deferred
- `db/migrations/README.md` registry entry for `M120` and `docs/document-engine.md` update (outside `20-02-PLAN.md` `files_modified` scope).
- `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)`: pre-existing TypeScript error (`screening_data` on `EmploymentApp`).
- `tests/unit/modules/document-engine/DocumentTemplateSignatureRules.test.ts` & `tests/unit/documents/file-upload-route.test.ts`: pre-existing test failures outside Phase 20 scope.
