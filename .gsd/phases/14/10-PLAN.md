---
phase: 14
plan: "10"
type: execute
wave: 6
depends_on:
  - "14.07"
  - "14.08"
files_modified:
  - src/modules/possession/components/FieldInspectionModal.tsx
  - src/modules/possession/components/DispatchWizardModal.tsx
  - src/modules/possession/components/RecordCollectorSignModal.tsx
  - src/modules/possession/components/SignLockPossessionModal.tsx
  - prisma/seed/translations.seed.ts
  - docs/possession.md
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "FieldInspectionModal.tsx uploads photos strictly through /api/files/upload (FileUploader) instead of fabricating FILE-${Date.now()} IDs, and surfaces <=0.50m closure warning."
    - "DispatchWizardModal.tsx fetches live mobile devices via /api/possession?action=devices (no hardcoded MOBILE-A1923), live PENDING plot checkboxes (no schedule_ids: [1]), real 7-point check_unlock_gate (no fake green M3 cards), and blocks dispatch when the 8-item CBA checklist is incomplete."
    - "RecordCollectorSignModal.tsx uses RHF+Zod with empty initial collector fields (no 'Dr. A. Banerjee' / 'District Collector & District Magistrate' defaults) and uploads scanned Collector memos via /api/files/upload (no PROOF-COLL-${Date.now()} stub)."
    - "SignLockPossessionModal.tsx previews/downloads real FORM_IV_POSSESSION for CBA/RFCTLARR, enforces DP deed_reference symbolic lock without Form-IV, and fails visibly on document/lock error."
    - "prisma/seed/translations.seed.ts contains complete bilingual (en/hi) keys for the entire possession module, docs/possession.md reflects production architecture, and full TypeScript + unit/memory verification suites pass."
  artifacts:
    - "src/modules/possession/components/FieldInspectionModal.tsx"
    - "src/modules/possession/components/DispatchWizardModal.tsx"
    - "src/modules/possession/components/RecordCollectorSignModal.tsx"
    - "src/modules/possession/components/SignLockPossessionModal.tsx"
    - "prisma/seed/translations.seed.ts"
    - "docs/possession.md"
---

# Plan 14.10: CBA Modal Stub Purge, Full i18n Translations, Documentation & Final Verification

<objective>
Eliminate all remaining hardcoded stubs/mocks across the 4 CBA operational modals (`F8`, SOP §10.5), seed the complete bilingual `possession` translation namespace in `prisma/seed/translations.seed.ts`, synchronize `docs/possession.md` per repository documentation rules, and run full verification (`tsc`, `vitest`, schema memory freshness).
</objective>

<context>
Load these files for context:
- .agents/rules/validation.md (useForm mode:'onTouched', reValidateMode:'onChange', FormField, FormMessage)
- docs/possession.md
- docs/gap/M5_Physical_Possession_Production_Review_SOP.md (Section 10.5)
- src/modules/possession/components/FieldInspectionModal.tsx
- src/modules/possession/components/DispatchWizardModal.tsx
- src/modules/possession/components/RecordCollectorSignModal.tsx
- src/modules/possession/components/SignLockPossessionModal.tsx
- prisma/seed/translations.seed.ts
</context>

<tasks>

<task type="auto">
  <name>Replace fake uploads, mock devices & hardcoded defaults in FieldInspectionModal & DispatchWizardModal</name>
  <files>
    src/modules/possession/components/FieldInspectionModal.tsx
    src/modules/possession/components/DispatchWizardModal.tsx
  </files>
  <action>
    1. Remediate `src/modules/possession/components/FieldInspectionModal.tsx`:
       - Remove fake local photo ID builder (`handleAddPhoto` generating `FILE-${Date.now()}`). Replace with real multipart upload to `/api/files/upload` (or shared `<FileUploader>` component using `entity_type: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD`, `module: MODULE_CODES.POSSESSION`), persisting authentic `file_id`s with upload progress and error toast.
       - Show live geodesic accuracy indicator (`<= 3.0m`) and closure preview warning (`<= 0.50m`) when coordinates form a closed ring.
       - Localize all headings, table headers, buttons, and messages with `useAppTranslation('possession')`.
    2. Remediate `src/modules/possession/components/DispatchWizardModal.tsx`:
       - Remove hardcoded `'MOBILE-A1923'`, hardcoded `schedule_ids: [1]`, and static green M3/Form-III cards!
       - Query `/api/possession?action=devices` for live registered `possession.mobile_device` options (while cleanly supporting Web-First Field Officer assignment when no dedicated handset is bound per DEC-19).
       - Query real `unlock_gate` (showing S11 Gazette, active encroachments, freeze baseline, Form-II) + `/api/checklists/status?moduleCode=${MODULE_CODES.POSSESSION}&checkableType=${CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD}` blocking Step 3 Dispatch if any of the 8 CBA checklist items are incomplete (`can_dispatch === false` or checklist incomplete).
       - Require selecting actual `PENDING` plot `schedule_id`s from `/api/possession?action=plots` (submit real selected IDs, never `[1]`), and localize via `useAppTranslation('possession')`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `FieldInspectionModal` uses real `/api/files/upload` attachments and `DispatchWizardModal` uses live registered devices, live `PENDING` plot selections, and real 7-point/8-item checklist gates.
  </done>
</task>

<task type="auto">
  <name>Purge Collector/Form-IV mock defaults in RecordCollectorSignModal & SignLockPossessionModal</name>
  <files>
    src/modules/possession/components/RecordCollectorSignModal.tsx
    src/modules/possession/components/SignLockPossessionModal.tsx
  </files>
  <action>
    1. Refactor `src/modules/possession/components/RecordCollectorSignModal.tsx`:
       - Remove `'Dr. A. Banerjee'`, `'District Collector & District Magistrate'`, and `'PROOF-COLL-...'` fake ID generation!
       - Replace `useState` manual inputs with `useForm` + `zodResolver` (`mode: 'onTouched'`, `reValidateMode: 'onChange'`), `<FormField>`/`<FormMessage>`, empty defaults for `collector_memo_no`, `collector_signed_name`, `collector_signed_designation`, `collector_signed_date`, and real `<FileUploader>` / `/api/files/upload` upload for scanned Collector memo PDF (`collector_proof_file_id`).
    2. Refactor `src/modules/possession/components/SignLockPossessionModal.tsx`:
       - Remove hardcoded signer/officer defaults and stub Form-IV completion banner.
       - Branch cleanly on `acqModeId`: CBA/RFCTLARR displays Collector attestation summary, Form-IV generation confirmation, and direct `/api/files/${fileId}/download?format=pdf` link after lock (failing visibly if Form-IV generation errors); DP Mode 6 displays `SYMBOLIC` handover confirmation requiring `deed_reference` and manager signature without Collector/Form-IV step.
       - Wire `useForm` + `zodResolver` (`onTouched`/`onChange`) and `useAppTranslation('possession')`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Zero fake Collector names, zero `PROOF-COLL-*` strings, and full RHF+Zod + real file upload/download behavior across both signing modals.
  </done>
</task>

<task type="auto">
  <name>Seed bilingual possession.* i18n keys, update docs/possession.md & run final verification suite</name>
  <files>
    prisma/seed/translations.seed.ts
    docs/possession.md
  </files>
  <action>
    1. Update `prisma/seed/translations.seed.ts` under the `possession` module namespace with complete English (`en`) and Hindi (`hi`) translations for EVERY key introduced across Plans `14.06`–`14.10` (`SimplifiedPossessionFlow` 4 steps, DP seller refusal/deed labels, RFCTLARR §38 errors, 7-point CBA gate labels, 8-item checklist drawer labels, `StateBadge` lifecycle labels, modal forms, and validation keys). Confirm zero raw missing `possession.*` keys in `src/modules/possession/**` and `PossessionWorkspaceView.tsx`.
    2. Update `docs/possession.md` (`AGENTS.md` Documentation rule): document the reconciled 7-state machine, bifurcated Simplified 4-Step (DP Mode 6 / RFCTLARR Mode 2) vs Formal 8-Step CBA (Mode 1) architecture, inverted RFCTLARR §38 dependency between M5 & M8, real `GenerateFormIvCertificateUseCase` + `POSSESSION_VERIFIED` EventBus flow, BR-33 trigger sole-writer invariant, M101 schema tables/columns (`possession.possession_proposal`, `PP/<projCd>/<seq>`), and retired mock components.
    3. Run full verification commands cleanly:
       - `npx tsc --noEmit`
       - `npx vitest run tests/unit/possession tests/unit/workflow tests/unit/disbursement`
       - `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/possession tests/unit/workflow tests/unit/disbursement tests/unit/memory/schema-memory-fresh.test.ts
  </verify>
  <done>
    All TypeScript checks, M5/workflow/disbursement unit tests, and schema-memory freshness tests pass 100%, `translations.seed.ts` includes complete `en`/`hi` `possession.*` keys, and `docs/possession.md` accurately documents the production system.
  </done>
</task>

</tasks>

<verification>
- `npx tsc --noEmit` exits 0.
- `npx vitest run tests/unit/possession tests/unit/workflow tests/unit/disbursement tests/unit/memory/schema-memory-fresh.test.ts` exits 0 with 0 failed or skipped tests.
- Zero occurrences of SOP §10.5 mock identifiers (`Dr. A. Banerjee`, `MOBILE-A1923`, `schedule_ids: [1]`, `FILE-${Date.now()}`, `PROOF-COLL-`, `DOC-FORM-IV-`, `15 Jan 2026`, `PUB-FORM-III-CBA-TRANSPARENCY`) anywhere in `src/modules/possession/` or `src/shared/components/coalrr/views/`.
</verification>

<success_criteria>
- All 10 SOP §10.5 stubs/mocks eliminated cleanly.
- Full bilingual `possession` translation coverage and up-to-date `docs/possession.md` shipped with green CI checks.
</success_criteria>

<output>
After completion, create `.gsd/phases/14/10-SUMMARY.md` and `.gsd/phases/14/VERIFICATION.md`.
</output>
