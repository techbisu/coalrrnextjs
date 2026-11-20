---
phase: 12
plan: "03"
wave: 1
depends_on: []
files_modified:
  - src/app/citizen/components/NomineeDocumentCenterModal.tsx
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Ad-hoc hidden <input type=\"file\"> and manual document.getElementById(...).click() are completely eliminated from NomineeDocumentCenterModal.tsx."
    - "Enterprise FileUploader component is used across all 5 statutory document slots."
    - "File uploads strictly consume canonical MODULE_CODES.EMPLOYMENT_APP and CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION (or CHECKABLE_ENTITY_TYPES.NOMINEE_POOL for Form-A)."
    - "Document center supports drag-and-drop, upload progress bar, MIME type validation (PDF/JPG/PNG <= 10MB), file replacement/removal, and in-browser preview."
    - "When all 5 statutory documents are uploaded, a green dossier readiness banner confirms application is ready for committee scrutiny."
  artifacts:
    - "src/app/citizen/components/NomineeDocumentCenterModal.tsx refactored to use FileUploader with canonical module constants."
---

# Plan 12.03: Global FileUploader Integration for Nominee Document Center

<objective>
Refactor `NomineeDocumentCenterModal.tsx` to eliminate the ad-hoc hidden `<input type="file">` and manual `document.getElementById(...)?.click()` pattern, replacing it with the global `DocumentUploader` (exported as `GlobalFileUploader` from `@/shared/components/coalrr`). Configure each slot with `mode="single"`, `hideExisting={true}` (to disable the 'Select Existing' tab for the citizen portal per user directive), and full View (`/api/files/${id}/download`) and Replace (`<RefreshCw />`) capabilities. Wire the uploads to canonical `MODULE_CODES.EMPLOYMENT_APP` and `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` (or `CHECKABLE_ENTITY_TYPES.NOMINEE_POOL` for Form-A). Provide drag-and-drop file intake, real-time progress bars, MIME type validation (PDF, JPG, PNG $\le 10$ MB), file replacement/removal, and in-browser preview across all 5 statutory slots: Form-A (Nomination Legal Instrument), Form-V (Signed Bio-Data), Form-VI (Signed Declarations & Witnesses), Age Proof (10th/Matriculation Certificate), and ₹100 Non-Judicial Land Loser Affidavit.
</objective>

<context>
Load for context:
- src/app/citizen/components/NomineeDocumentCenterModal.tsx
- src/shared/components/coalrr/DocumentUploader.tsx
- src/shared/components/coalrr/claims/FormIUploadWorkspaceModal.tsx
- src/core/config/module-codes.config.ts
- src/shared/schemas/document-upload.schema.ts
- docs/sop/forms/FORM-V (Application of Nominee for employment against land)_checked.md
- docs/sop/forms/FORM-VI (Self Declaration Form)_checked.md
</context>

<tasks>

<task type="auto">
  <name>Integrate Global DocumentUploader into NomineeDocumentCenterModal</name>
  <files>
    src/app/citizen/components/NomineeDocumentCenterModal.tsx
  </files>
  <action>
    In `src/app/citizen/components/NomineeDocumentCenterModal.tsx`:
    1. Import `DocumentUploader` and `UploadedDoc` from `@/shared/components/coalrr`:
       ```ts
       import { DocumentUploader, type UploadedDoc } from '@/shared/components/coalrr'
       import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
       ```
    2. Remove all hidden `<input id={`file-input-${slot.category}`} type="file" ... />` elements and the associated `document.getElementById(...)?.click()` triggers.
    3. Remove the manual `fetch('/api/files/upload', ...)` function `handleFileUpload`.
    4. Define tag and entity type mapping for each statutory category:
       - `FORM_A`:
         - tag: 'SIGNED_FORM_A'
         - entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL
         - entity_id: poolId || effectiveEntityId
       - `FORM_V`:
         - tag: 'SIGNED_FORM_V'
         - entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION
         - entity_id: applicationId || effectiveEntityId
       - `FORM_VI`:
         - tag: 'SIGNED_FORM_VI'
         - entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION
         - entity_id: applicationId || effectiveEntityId
       - `AGE_PROOF`:
         - tag: 'AGE_PROOF_MATRIC'
         - entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION
         - entity_id: applicationId || effectiveEntityId
       - `AFFIDAVIT`:
         - tag: 'LAND_LOSER_AFFIDAVIT'
         - entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION
         - entity_id: applicationId || effectiveEntityId
    5. In each document slot card, replace the old button/input with `<DocumentUploader>`:
       ```tsx
       <DocumentUploader
         checklist_item_key={slot.category}
         label={slot.title}
         mode="single"
         entity_type={slotEntityType}
         entity_id={slotEntityId}
         module={MODULE_CODES.EMPLOYMENT_APP}
         tag={slotTag}
         hideExisting={true} // Strict user directive: disable existing file select tab for citizen portal
         accept=".pdf,.jpg,.jpeg,.png"
         maxSizeMb={10}
         documents={slot.uploadedFileId ? [{
           id: slot.uploadedFileId,
           file_name: slot.uploadedFileName || `${slot.title}.pdf`,
           file_size_kb: 0,
           mime_type: 'application/pdf',
           virus_scan_status: 'clean',
         }] : []}
         onChange={(docs: any) => {
           const singleDoc = Array.isArray(docs) ? docs[0] : docs
           if (singleDoc?.id) {
             handleSlotUploadComplete(slot.category, singleDoc.id, singleDoc.file_name)
           }
         }}
         onRemove={() => handleSlotFileRemove(slot.category)}
       />
       ```

    USE: Canonical constants `MODULE_CODES.EMPLOYMENT_APP` and `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` / `NOMINEE_POOL`.
    USE: `hideExisting={true}` on `DocumentUploader` to disable the 'Select Existing' tab for citizen portal.
    AVOID: Magic string literals like `'EMPLOYMENT_APPLICATION'` or `'employment_application'`.
    AVOID: Retaining orphaned `<input type="file">` DOM elements.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `NomineeDocumentCenterModal.tsx` renders `DocumentUploader` in each statutory slot with `hideExisting={true}` and without TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Implement Slot Callbacks, Dossier Sync & Readiness Feedback</name>
  <files>
    src/app/citizen/components/NomineeDocumentCenterModal.tsx
  </files>
  <action>
    In `src/app/citizen/components/NomineeDocumentCenterModal.tsx`:
    1. Implement `handleSlotUploadComplete(category: string, fileId: string)`:
       - Update `docSlots` state with `uploadedFileId: fileId` and a legible default file name.
       - If `category === 'FORM_A'`:
         Sync to nomination pool via `PATCH /api/claims/nomination-form-a`:
         ```ts
         const poolTargetId = poolId || effectiveEntityId
         if (poolTargetId) {
           await fetch('/api/claims/nomination-form-a', {
             method: 'PATCH',
             headers: { 'Content-Type': 'application/json' },
             body: JSON.stringify({
               pool_id: poolTargetId,
               signed_form_a_doc_id: fileId,
             }),
           }).catch((err) => console.warn('[NomineeDocumentCenterModal] Form-A sync error:', err))
         }
         ```
       - Trigger `toast.success('Document uploaded and attached to application dossier!')`.
       - Invoke `onUploadSuccess?.()`.
    2. Implement `handleSlotFileRemove(category: string, fileId: string)`:
       - Update `docSlots` state clearing `uploadedFileId` and `uploadedFileName`.
       - If `category === 'FORM_A'`:
         Optionally clear `signed_form_a_doc_id` via `PATCH /api/claims/nomination-form-a` with null.
       - Trigger `toast.info('Document removed from dossier')`.
       - Invoke `onUploadSuccess?.()`.
    3. Dossier Completion & Scrutiny Readiness Banner:
       - Track `const isDossierComplete = docSlots.every((s) => Boolean(s.uploadedFileId))`.
       - When `isDossierComplete` is true:
         Render a prominent celebration banner at the top of Section 2:
         ```tsx
         <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3.5 dark:border-emerald-800 dark:bg-emerald-950/30 flex items-center gap-3">
           <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
           <div>
             <h4 className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
               All Statutory Instruments &amp; Proofs Attached
             </h4>
             <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300">
               Your application dossier is complete and ready for physical verification by the ECL Land Cell &amp; Scrutiny Committee.
             </p>
           </div>
         </div>
         ```
    4. Provide active preview link for uploaded files: `/api/files/${slot.uploadedFileId}/download` opening safely in a new tab.

    USE: Clean React state management preserving existing slot state across category updates.
    AVOID: Losing attached documents when citizen closes and reopens modal; maintain `docSlots` from props where provided.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    All document slots support upload, removal, preview, and dynamic dossier readiness calculation without TypeScript errors.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `NomineeDocumentCenterModal.tsx` has zero `document.getElementById` calls.
- [ ] `FileUploader` is rendered across all 5 slots with `MODULE_CODES.EMPLOYMENT_APP`.
- [ ] Upload completion and removal handlers update slot state and trigger dossier sync.
- [ ] `npx tsc --noEmit` exits with 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Must-haves confirmed.
- [ ] Enterprise file uploader integrated with drag-and-drop, progress feedback, and full statutory compliance.
</success_criteria>
