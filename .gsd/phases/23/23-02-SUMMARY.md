---
phase: 23
plan: 02
completed_at: 2026-12-18T12:39:00+05:30
---

# Summary: Phase 23 Plan 02 — `Form-D-Template.docx`, Signature Config & Additional Info (`document_template_field`) Config

## Results
- 3 tasks completed with atomic per-task commits (`6ed3a005`, `f56246ae`, `217a68fa`).
- `src/lib/engines/docx/templates/Form-D-Template.docx` updated: stripped leading `\u00a0` across existing register runs so all 25 existing register placeholders are clean single-run `<w:t>{TagName}</w:t>` elements, and added a borderless spacer row plus a 5-column signatory row (`gridSpan` `2+2+2+2+3 = 11`, width `14100` dxa) at the bottom of the register containing `{SurveyorSignature}`, `{ManagerSignature}`, `{AgentSignature}`, `{AreaLandOfficerSignature}`, and `{AreaFinanceManagerSignature}` with their statutory role labels (`Unit Surveyor / RI / Amin`, `Colliery Manager`, `Project Agent`, `Area Land Dealing Officer`, `Area Finance Manager`) — 30 clean single-run `<w:t>{TagName}</w:t>` tags total.
- Rectified `FORM_D` metadata in `prisma/seed/document_template.seed.ts` (`template_name: 'Form-D: Compensation Disbursement Register'`, `category: 'DISBURSEMENT'`, `module_code: MODULE_CODES.COMPENSATION_PAYROLL`) and seeded all 11 `FORM_D` R&R / additional disbursement override fields (`SubsistenceGrantAmount`, `SubsistenceGrantPaymentDate`, `TransportationCostAmount`, `TransportationCostPaymentDate`, `CattleShedGrantAmount`, `CattleShedGrantPaymentDate`, `ArtisanGrantAmount`, `ArtisanGrantPaymentDate`, `OtherPaymentDetails`, `OtherPaymentAmount`, `OtherPaymentDate`) with `form_d.field.*` i18n keys.
- Updated `prisma/seed/document_template_signature.seed.ts` for `FORM_D` to use canonical `WORKFLOW_STAGE.DRAFTING`, `WORKFLOW_STAGE.UNIT_SUBMITTED`, and `WORKFLOW_STAGE.AREA_VETTING` matching `payroll.flow.ts` (`PAYROLL_STATES`) and the 5 `Form-D-Template.docx` signature placeholders 1:1.
- Added trilingual (`en`, `hi`, `bn`) i18n entries for all 11 `form_d.field.*` keys in `prisma/seed/translations.seed.ts` and `prisma/seed/translations.bn.ts` (under `form_d`, `payment_ledger`, and `payroll_builder`) with zero Devanagari characters in `translations.bn.ts`.
- Authored idempotent, transaction-wrapped manual SQL migration `db/migrations/M123_rectify_form_d_template_and_fields.sql` (data-only DML, not auto-executed against DB per `AGENTS.md`).
- Verified `tests/unit/documents/FormDTemplateAndFields.test.ts` (4/4) and 14 related document-engine / dynamic-form test suites (`15` files, `89/89` tests) pass 100%.

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Add 5 Signature Placeholders & Normalize XML Runs in `Form-D-Template.docx` | `6ed3a005` | ✅ |
| 2 | Rectify `FORM_D` Metadata, Signatures, 11 `document_template_field` Seeds, Manual SQL `M123` & Trilingual Translations | `f56246ae` | ✅ |
| 3 | Add `FormDTemplateAndFields.test.ts` (XML 25+5 Tags, Signatures, Dynamic Schema, Bengali Purity & DOCX Render) | `217a68fa` | ✅ |

## Deviations Applied
None — executed as planned.

## Files Changed
- `src/lib/engines/docx/templates/Form-D-Template.docx` — Normalized all 25 register placeholders to unbroken `<w:t>{TagName}</w:t>` runs and added 5-column signatory row (`{SurveyorSignature}`, `{ManagerSignature}`, `{AgentSignature}`, `{AreaLandOfficerSignature}`, `{AreaFinanceManagerSignature}` with statutory role labels; 30 total single-run tags).
- `prisma/seed/document_template.seed.ts` — Rectified `FORM_D` template metadata to `MODULE_CODES.COMPENSATION_PAYROLL` (`category: 'DISBURSEMENT'`) and added all 11 `FORM_D` `document_template_field` definitions (`form_d.field.*`).
- `prisma/seed/document_template_signature.seed.ts` — Replaced raw `'DRAFTING'` / `'UNIT_SUBMITTED'` / `'AREA_VETTING'` strings on `FORM_D` with `WORKFLOW_STAGE.DRAFTING`, `WORKFLOW_STAGE.UNIT_SUBMITTED`, `WORKFLOW_STAGE.AREA_VETTING`.
- `prisma/seed/translations.seed.ts` — Added `en` / `hi` translations for all 11 `form_d.field.*` keys across `"form_d"`, `"payment_ledger"`, and `"payroll_builder"`.
- `prisma/seed/translations.bn.ts` — Added pure Bengali (`bn`) translations for all 11 `form_d.field.*` keys across `form_d`, `payment_ledger`, and `payroll_builder` (zero Devanagari characters).
- `db/migrations/M123_rectify_form_d_template_and_fields.sql` — Created idempotent manual SQL migration rectifying `public.document_template` (`FORM_D`), deleting duplicate `workflow_state IS NULL` rows in `public.document_template_signature`, aligning the 5 `FORM_D` signature rows, upserting all 11 `public.document_template_field` rows, syncing 99 trilingual `public.translation` rows (`payment_ledger`, `payroll_builder`, `form_d`), and asserting invariants in a fail-visible `DO $$` block.
- `tests/unit/documents/FormDTemplateAndFields.test.ts` — Created 4-test suite verifying `Form-D-Template.docx` 25+5 XML tag integrity, 1:1 alignment with `document_template_signature.seed.ts`, `payroll.flow.ts`, and `role.seed.ts`, `M123` SQL + Bengali purity, `buildDynamicFormSchema` `.safeParse()` validation (`validation.invalid_date` + valid overrides), and end-to-end `DocxGeneratorEngine.generate` rendering with `FormDCompensationRegisterResolver`.

## Verification
- `Form-D-Template.docx` XML verification (`pizzip`): ✅ `OK 30 EXACT_RUNS 30` (25 register + 5 signature tags, zero split runs).
- `npx vitest run tests/unit/documents/FormDTemplateAndFields.test.ts`: ✅ Passed (`1` test file, `4/4` tests).
- `npx vitest run tests/unit/documents/FormAResolver.test.ts tests/unit/documents/FormBResolver.test.ts tests/unit/documents/FormCResolver.test.ts tests/unit/documents/FormDResolver.test.ts tests/unit/documents/FormATemplateAndFields.test.ts tests/unit/documents/FormBTemplateAndFields.test.ts tests/unit/documents/FormCTemplateAndFields.test.ts tests/unit/documents/FormDTemplateAndFields.test.ts tests/unit/documents/FormVIIAdjacentColliery.test.ts tests/unit/components/DynamicForm.test.tsx tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts tests/unit/modules/document-engine/FormB_C_D_VIII_Resolvers.test.ts tests/unit/modules/document-engine/DocumentAttestationService.test.ts tests/unit/modules/document-engine/GetDocumentInstanceStatusUseCase.test.ts tests/unit/modules/document-engine/ReviewDocumentInstanceUseCase.test.ts`: ✅ Passed (`15` test files, `89/89` tests).
- `npx eslint tests/unit/documents/FormDTemplateAndFields.test.ts prisma/seed/translations.bn.ts`: ✅ Passed (`0` errors, `0` warnings; `document_template.seed.ts`, `document_template_signature.seed.ts`, and `translations.seed.ts` introduced `0` errors on newly edited lines alongside pre-existing lint errors elsewhere in those files).
- `npx tsc --noEmit`: `0` errors across all Phase 23 Plan 02 modified/created files; `1` pre-existing unrelated error in `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)` (`Property 'screening_data' does not exist on type 'EmploymentApp'`).

## Manual SQL Gate (`AGENTS.md`)
- Review and execute `db/migrations/M123_rectify_form_d_template_and_fields.sql` manually against PostgreSQL (`BEGIN; ... COMMIT;`).
- `M123` is data-only DML (no DDL schema changes), so `prisma/schema.prisma` remains unchanged.

## Deferred
- `db/migrations/README.md` registry entry for `M123` and `docs/document-engine.md` update (outside `23-02-PLAN.md` `files_modified` scope).
- `src/shared/components/coalrr/views/EmploymentView.tsx(987,45)`: pre-existing TypeScript error (`screening_data` on `EmploymentApp`).
- `tests/unit/core/document-requirement/DocumentSignatureRequirementResolver.test.ts`: 2 pre-existing unrelated failures (`CBA_UNIT_VERIFICATION` / `CBA_PREPARATION` expecting `allCurrentStageSatisfied: true`; `7/9` passed).
- `tests/unit/modules/document-engine/DocumentTemplateSignatureRules.test.ts`: 2 pre-existing unrelated failures (`form_vii.sign.purchasing_land_clerk` and `roleDefinitions['Citizen']`); the Form-D staged signature test in that file passed (`10/12` passed).
