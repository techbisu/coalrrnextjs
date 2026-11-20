# Phase 12 Plan 03 Summary: Global DocumentUploader Integration for Nominee Document Center

## Objective Achieved
Successfully refactored `NomineeDocumentCenterModal.tsx` in the citizen portal to eliminate the ad-hoc hidden `<input type="file">` and manual `document.getElementById(...)?.click()` pattern, replacing it across all 5 statutory document slots with the enterprise `DocumentUploader` (from `@/shared/components/coalrr`). Configured each slot with `mode="single"`, `hideExisting={true}` (disabling the 'Select Existing' tab for citizen portal users per directive), full in-browser View (`/api/files/${id}/download`), Replace (`<RefreshCw />`), and Remove capabilities. All uploads strictly consume canonical `MODULE_CODES.EMPLOYMENT_APP` and `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` (or `CHECKABLE_ENTITY_TYPES.NOMINEE_POOL` for Form-A). Added real-time dossier readiness feedback with a prominent celebration banner when all 5 statutory instruments and proofs are attached.

---

## Key Deliverables & Architectural Implementations

### 1. Enterprise Global `DocumentUploader` Integration
- **Ad-hoc Input Elimination**: Completely eradicated manual DOM element selection (`document.getElementById(...)?.click()`) and hidden `<input type="file">` tags from `NomineeDocumentCenterModal.tsx`.
- **Global Component Standardization**: Embedded `<DocumentUploader>` inside each of the 5 statutory document slot cards:
  1. `FORM_A`: Signed Form-A (Nomination Legal Instrument) executed by candidate, landowner & 2 witnesses.
  2. `FORM_V`: Signed Form-V (Nominee Bio-Data) with attested candidate passport photograph.
  3. `FORM_VI`: Signed Form-VI (Declarations & Witnesses) bearing 2 permanent ECL colliery employee stamps.
  4. `AGE_PROOF`: 10th / Matriculation Certificate issued by recognized Board.
  5. `AFFIDAVIT`: ₹100 Non-Judicial Land Loser Lifetime Single-Job & Waiver Affidavit.
- **Citizen Portal Privacy / Guard**: Specified `hideExisting={true}` on all uploader instances to hide the employee repository file browser ('Select Existing' tab) in the citizen portal.
- **Upload Capabilities**: Drag-and-drop file intake, real-time XHR upload progress indicators, strict MIME validation (`.pdf,.jpg,.jpeg,.png`), and $\le 10$ MB file size restriction.

### 2. Canonical Module & Entity Type Constants
- Replaced all magic string literals with single-source-of-truth constants from `@/core/config/module-codes.config`:
  - `MODULE_CODES.EMPLOYMENT_APP`
  - `CHECKABLE_ENTITY_TYPES.NOMINEE_POOL` (for Form-A)
  - `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` (for Form-V, Form-VI, Age Proof, and Affidavit)
- Associated statutory tags:
  - Form-A: `SIGNED_FORM_A`
  - Form-V: `SIGNED_FORM_V`
  - Form-VI: `SIGNED_FORM_VI`
  - Age Proof: `AGE_PROOF_MATRIC`
  - Affidavit: `LAND_LOSER_AFFIDAVIT`

### 3. Slot Lifecycle Callbacks & Nomination Pool Synchronization
- **`handleSlotUploadComplete`**:
  - Updates local state with the uploaded document ID and legible file name.
  - Automatically dispatches `PATCH /api/claims/nomination-form-a` when Form-A is uploaded to sync `signed_form_a_doc_id` to the nomination pool record.
  - Emits success toast and invokes `onUploadSuccess?.()`.
- **`handleSlotFileRemove`**:
  - Safely clears the document from the slot state.
  - Automatically clears `signed_form_a_doc_id: null` on the nomination pool if Form-A is removed.
  - Emits info toast and invokes `onUploadSuccess?.()`.
- **In-Browser File Preview**:
  - Direct secure link to `/api/files/${id}/download` in new tab provided natively by `DocumentUploader`.

### 4. Dossier Completion & Scrutiny Readiness Banner
- Dynamically computes `isDossierComplete = docSlots.every((s) => Boolean(s.uploadedFileId))`.
- When all 5 slots are satisfied, renders a celebration banner:
  - Header: *"All Statutory Instruments & Proofs Attached"*
  - Subtitle: *"Your application dossier is complete and ready for physical verification by the ECL Land Cell & Scrutiny Committee."*

---

## Verification & Empirical Proof
- **Zero DOM Bypass Calls**: `git grep -n "document.getElementById"` in `NomineeDocumentCenterModal.tsx` returns 0 matches.
- **Zero Native File Inputs**: `git grep -n "type=\"file\""` in `NomineeDocumentCenterModal.tsx` returns 0 matches.
- **Canonical Constants**: Confirmed imports and usage of `MODULE_CODES.EMPLOYMENT_APP`, `CHECKABLE_ENTITY_TYPES.NOMINEE_POOL`, and `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION`.
- **TypeScript Compilation**: `npx tsc --noEmit --project tsconfig.json` exited with **code 0** (0 errors).

---

## Files Modified
- `src/app/citizen/components/NomineeDocumentCenterModal.tsx`
- `.gsd/phases/12/03-SUMMARY.md`
