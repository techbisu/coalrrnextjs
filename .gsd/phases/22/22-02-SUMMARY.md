---
phase: 22
plan: 02
completed_at: 2026-12-18T12:02:00+05:30
---

# Summary: Phase 22 Plan 02 — `Form-C-Template.docx`, `generator.ts`, Signature Config & Additional Info (`document_template_field`) Config

## Results
- 3 tasks completed with atomic per-task commits (`112d2c78`, `cd1ef4d7`, `e55d0882`).
- `src/lib/engines/docx/templates/Form-C-Template.docx` repaired: merged the split XML run around `{EducationalQualification}` into a single `<w:t xml:space="preserve"> {EducationalQualification}</w:t>` run with zero trailing space and replaced `{AreaPersonnelOfficerName}` with `{AreaPersonnelManagerSignature}` so all 28 placeholders and both signature slots (`{UnitPersonnelOfficerSignature}`, `{AreaPersonnelManagerSignature}`) align 1:1 with `FormCResolver` and `public.document_template_signature`.
- `src/lib/engines/docx/generator.ts` repaired: stopped globally rewriting `{VoterCardNo}` -> `{VoterNo}`; normalized `{{VoterCardNo}}` -> `{VoterCardNo}` while preserving `{VoterCardNo}` intact for `Form-C-Template.docx` and `Form-A-Template.docx` (with sanitized payload fallback between `VoterNo` and `VoterCardNo` for any legacy `{VoterNo}` template).
- Rectified `FORM_C` metadata in `prisma/seed/document_template.seed.ts` (`template_name: 'Form-C: Certificate of Relationship Verification'`, `category: 'VERIFICATION'`, `module_code: MODULE_CODES.EMPLOYMENT_APP`), added all 14 `FORM_C` `document_template_field` definitions (`form_c.field.*`) with `show_if` persistence in `seedDocumentTemplate`, and updated `prisma/seed/document_template_signature.seed.ts` to use `WORKFLOW_STAGE.UNIT_SUBMITTED` (`form_c.sign.unit_officer` -> `UnitPersonnelOfficerSignature`) and `WORKFLOW_STAGE.AREA_VETTING` (`form_c.sign.area_personnel_manager` -> `AreaPersonnelManagerSignature`).
- Added trilingual (`en`, `hi`, `bn`) i18n entries for all 14 `FORM_C` fields under both `employment` (`form_c.field.*`) and `form_c` (`field.*`) in `prisma/seed/translations.seed.ts` and `prisma/seed/translations.bn.ts` with zero Devanagari characters in `translations.bn.ts`.
- Authored idempotent, transaction-wrapped manual SQL migration `db/migrations/M122_rectify_form_c_template_and_fields.sql` (data-only DML, not auto-executed against DB per `AGENTS.md`).
- Verified `tests/unit/documents/FormCTemplateAndFields.test.ts` (4/4) and 12 related document-engine / dynamic-form test suites (13 files, 78/78 tests) plus 3 config/validation suites (21/21 tests) pass 100%.

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Fix `Form-C-Template.docx` XML Tags & `generator.ts` `{VoterCardNo}` Preprocessing | `112d2c78` | ✅ |
| 2 | Rectify `FORM_C` Metadata, Signatures, 14 `document_template_field` Seeds, Manual SQL `M122` & Trilingual Translations | `cd1ef4d7` | ✅ |
| 3 | Add `FormCTemplateAndFields.test.ts` (XML, Signatures, `VoterCardNo`, Dynamic Schema, Bengali Purity & DOCX Render) | `e55d0882` | ✅ |

## Deviations Applied
- **[Rule 1 - Bug]**: In `prisma/seed/document_template.seed.ts` and `db/migrations/M122_rectify_form_c_template_and_fields.sql`, stored the 6 conditional `show_if` rules (`DisabilityDetails`, `MedicalCertificatePageNo`, `ECLEmployeeName`, `PostingPlace`, `EmployeeDesignation`, `EmployeeUMNo`) using `evaluateConditions` syntax (`{ IsPhysicallyChallenged: { $eq: 'Yes' } }` and `{ BelongsToECLFamily: { $eq: 'Yes' } }`) rather than checklist AST syntax (`{ op: 'eq', field, value }`), and wired `show_if` persistence into `seedDocumentTemplate`'s `document_template_field` `update` and `create` blocks so `DynamicForm`, `DocumentFormStepper`, and `buildDynamicFormSchema` (`src/shared/schemas/dynamic-form.schema.ts`) evaluate conditional fields accurately without modifying out-of-scope schema files.
- **[Rule 1 - Backward Compatibility]**: In `src/lib/engines/docx/generator.ts`, added fallback synchronization between `sanitized.VoterNo` and `sanitized.VoterCardNo` so any custom/legacy template containing `{VoterNo}` continues to render cleanly after removing the global `{VoterCardNo}` -> `{VoterNo}` rewrite.

## Files Changed
- `src/lib/engines/docx/templates/Form-C-Template.docx` — Merged split `{EducationalQualification}` XML run and replaced `{AreaPersonnelOfficerName}` with `{AreaPersonnelManagerSignature}` (28 single-run placeholders).
- `src/lib/engines/docx/generator.ts` — Normalized `{{VoterCardNo}}` -> `{VoterCardNo}`, removed global `{VoterCardNo}` -> `{VoterNo}` rewrite, and added `VoterNo` <-> `VoterCardNo` fallback in sanitized render payload.
- `prisma/seed/document_template.seed.ts` — Rectified `FORM_C` metadata (`Form-C: Certificate of Relationship Verification`, `category: 'VERIFICATION'`, `MODULE_CODES.EMPLOYMENT_APP`), added all 14 `FORM_C` `document_template_field` rows (`form_c.field.*`), and persisted `show_if` in the upsert loop.
- `prisma/seed/document_template_signature.seed.ts` — Updated the 2 `FORM_C` signature rows (`form_c.sign.unit_officer`, `form_c.sign.area_personnel_manager`) to use `WORKFLOW_STAGE.UNIT_SUBMITTED` and `WORKFLOW_STAGE.AREA_VETTING` matching `Form-C-Template.docx` 1:1.
- `prisma/seed/translations.seed.ts` — Added `en`/`hi` entries for all 14 `FORM_C` fields under both `"employment"` (`form_c.field.*`) and `"form_c"` (`field.*`).
- `prisma/seed/translations.bn.ts` — Added pure Bengali (`bn`) entries for all 14 `FORM_C` fields under both `employment` and `form_c` (zero Devanagari characters).
- `db/migrations/M122_rectify_form_c_template_and_fields.sql` — Created idempotent manual SQL migration rectifying `public.document_template` (`FORM_C`), deleting duplicate `workflow_state IS NULL` signature rows and aligning the 2 canonical `public.document_template_signature` rows, upserting 14 `public.document_template_field` rows, syncing 84 trilingual `public.translation` rows, and verifying counts in a fail-visible `DO $$` block.
- `tests/unit/documents/FormCTemplateAndFields.test.ts` — Created 4-test suite verifying `Form-C-Template.docx` XML/28 single-run placeholders/1:1 signature alignment, seed + `M122` SQL + Bengali purity, `buildDynamicFormSchema` (`safeParse`, `'validation.required'`) + `evaluateConditions` across all 14 `FORM_C` fields, and `DocxGeneratorEngine.generate` rendering for `Form-C-Template.docx` (`FormCResolver` output) and `Form-A-Template.docx` (`{VoterCardNo}` preservation).

## Verification
- `Form-C-Template.docx` XML tag check (`pizzip` stdin verification): ✅ `OK 28` (`{EducationalQualification}` single-run, `{VoterCardNo}`, `{UnitPersonnelOfficerSignature}`, `{AreaPersonnelManagerSignature}`; zero `{AreaPersonnelOfficerName}`, zero `{EducationalQualification }`).
- `npx vitest run tests/unit/documents/FormCTemplateAndFields.test.ts`: ✅ Passed (`1` test file, `4/4` tests).
- `npx vitest run tests/unit/documents/FormCTemplateAndFields.test.ts tests/unit/documents/FormCResolver.test.ts tests/unit/documents/FormBTemplateAndFields.test.ts tests/unit/documents/FormBResolver.test.ts tests/unit/documents/FormATemplateAndFields.test.ts tests/unit/documents/FormAResolver.test.ts tests/unit/documents/DocumentWorkspaceModal.test.tsx tests/unit/documents/DocumentWorkspaceGenerationFix.test.ts tests/unit/modules/document-engine/FormB_C_D_VIII_Resolvers.test.ts tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts tests/unit/modules/document-engine/StatutoryResolversPhase3.test.ts tests/unit/document-engine/sign-document-sequence.test.ts tests/unit/components/DynamicForm.test.tsx`: ✅ Passed (`13` test files, `78/78` tests).
- `npx vitest run tests/unit/config/module-codes.test.ts tests/unit/core/config/module-codes.test.ts tests/unit/validation/schemas.test.ts`: ✅ Passed (`3` test files, `21/21` tests).
- `npx eslint tests/unit/documents/FormCTemplateAndFields.test.ts src/lib/engines/docx/generator.ts` & `npx eslint prisma/seed/translations.bn.ts`: ✅ Passed (`0` errors, `0` warnings).
- `npx tsc --noEmit`: `0` errors in all Phase 22 Plan 02 files; `1` pre-existing unrelated error in `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)` (`Property 'screening_data' does not exist on type 'EmploymentApp'`).

## Manual SQL Gate (`AGENTS.md`)
- Review and execute `db/migrations/M122_rectify_form_c_template_and_fields.sql` manually against PostgreSQL (`BEGIN; ... COMMIT;`).
- `M122` is data-only DML (no DDL schema changes), so `prisma/schema.prisma` remains unchanged (`npx prisma db pull && npx prisma generate` is not needed unless local DB has unrelated pending DDL).

## Deferred
- `db/migrations/README.md` registry entry for `M122` and `docs/document-engine.md` update (outside `22-02-PLAN.md` `files_modified` scope).
- `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)`: pre-existing TypeScript error (`screening_data` on `EmploymentApp`).
- Out-of-scope observation: `DocumentSignatureRequirementResolver` / `WORKFLOW_STATE_TO_DOC_PHASE.employment` (`src/core/config/workflow-mapping.config.ts`) maps `UNIT_VERIFICATION` / `AREA_VERIFICATION` to `emp_unit_verification` / `emp_area_verification` rather than `UNIT_SUBMITTED` / `AREA_VETTING`; kept `WORKFLOW_STAGE.UNIT_SUBMITTED` and `WORKFLOW_STAGE.AREA_VETTING` per `22-02-PLAN.md` `must_haves` and `DocumentTemplateSignatureRules.test.ts`, while noting live `AREA_VERIFICATION` workflow-phase bridging for a dedicated workflow-mapping update.
