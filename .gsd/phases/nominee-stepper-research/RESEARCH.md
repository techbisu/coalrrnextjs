# Research & Gap Analysis: Nominee Application Stepper Form UI/UX & End-to-End Integration

## Executive Summary
This report provides an architectural and forensic investigation of the **Nominee Application Stepper Wizard**, **Form-V / Form-VI statutory document generation**, **file upload mechanics**, **post-submission workflows**, and **status tracking** across citizen and officer portals in the COALRR platform.

---

## 1. Component Map & Exact File Paths

| Subsystem / Layer | Component / File Path | Lines | Current Implementation Status |
| :--- | :--- | :--- | :--- |
| **Nominee Wizard Modal** | `src/app/citizen/components/NomineeApplicationWizardModal.tsx` | 1,627 | Active 4-step wizard using `WizardShell`. Has Form-V bio-data, Form-VI declarations, ECL witnesses, and review step. |
| **Nominee Dashboard View** | `src/app/citizen/components/NomineeDashboardView.tsx` | 1,147 | Active candidate dashboard. Displays acreage meter, status banners, 5-step SOP §4.2 tracker, and triggers wizard/document center modals. |
| **Citizen Dashboard** | `src/app/citizen/CitizenDashboard.tsx` | 1,328 | Top-level citizen hub. Switches persona between `PURE_LANDOWNER`, `PAF_MEMBER`, `DUAL`, and `PURE_NOMINEE`. |
| **Nominee Document Center** | `src/app/citizen/components/NomineeDocumentCenterModal.tsx` | 545 | 5-slot document download/upload hub (Form-A, Form-V, Form-VI, Age Proof, Affidavit). |
| **Officer Nomination View** | `src/shared/components/coalrr/views/NominationView.tsx` | 1,317 | Officer console for Module M9 nominee pooling (`/nomination`). |
| **Officer Pool Details** | `src/modules/employment/components/details/NomineePoolDetailView.tsx` | 577 | Officer deep-dive view (`/nomination/[id]`) with BR-1/BR-2 verification badges and possession status. |
| **Officer Employment Console**| `src/shared/components/coalrr/views/EmploymentView.tsx` | 992 | Officer scrutiny workspace (`/employment`) with checklist, timeline, and job quota tracking. |
| **Zod Validation Schema** | `src/shared/schemas/employment-application.schema.ts` | 163 | `CitizenEmploymentApplySchema` with strict mode, regexes, and translation error keys. |
| **Form-V Document Resolver** | `src/modules/document-engine/application/resolvers/FormVResolver.ts` | 573 | Resolves candidate biodata, pooled plots, and landowner relations into DocxEngine tags. |
| **Form-VI Document Resolver** | `src/modules/document-engine/application/resolvers/FormVIResolver.ts` | 466 | Resolves plot schedules, statutory declarations, and 2 ECL employee witnesses. |
| **Document Template Files** | `src/lib/engines/docx/templates/FORM-V-Template.docx`<br/>`src/lib/engines/docx/templates/Form-VI-Template.docx` | Binary | Official docx templates matching CIL SOP Form-V & Form-VI specifications. |
| **Form-V Download Route** | `src/app/api/employment/documents/download-form-v/route.ts` | 177 | Generates immutable PDF via `FormVResolver`, `DocxGeneratorEngine`, and `PdfService`. |
| **Form-VI Download Route** | `src/app/api/employment/documents/download-form-vi/route.ts` | 177 | Generates immutable PDF for Form-VI. |
| **Global File Uploader** | `src/modules/file-management/components/FileUploader.tsx` | 405 | Standard enterprise uploader with drag-and-drop, progress, MIME check, and entity linking. |
| **Reference Form-I Success**| `src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx` | 200 | Benchmark post-submission modal with reference copy, status badge, and next-step actions. |

---

## 2. Forensic Analysis by Area

### 2.1 Stepper Wizard UI/UX & Validation
- **Reusable Stepper**: `NomineeApplicationWizardModal.tsx` integrates `WizardShell` (`src/shared/components/coalrr/WizardShell.tsx`) with a 4-step sequence:
  1. `candidate_biodata`: Candidate Bio-Data (Form-V)
  2. `declarations`: Relationship & Declarations (Form-VI)
  3. `witnesses`: Permanent ECL Employee Witnesses (Form-VI)
  4. `review`: Review & Submit
- **Form Validation**:
  - Bound to `useForm<CitizenEmploymentApplyInput>` with `resolver: zodResolver(CitizenEmploymentApplySchema)`.
  - Follows user rule: `mode: 'onTouched'` and `reValidateMode: 'onChange'`.
  - Schema (`src/shared/schemas/employment-application.schema.ts`) uses standardized translation error keys (e.g. `'validation.required'`, `'validation.invalid_pan'`, `'validation.invalid_phone'`, `'validation.medical_fitness_required'`).
- **GAPS**:
  1. **Missing i18n Translation Hooks**: All UI labels, field placeholders, card titles, and alerts inside `NomineeApplicationWizardModal.tsx` are hardcoded English strings. It does not import `useAppTranslation('employment')` or `useTranslations()`.
  2. **Incomplete Relative Section in Step 1**: When the toggle `hasRelative` is turned on, the 4 relative fields (`name`, `designation`, `colliery`, `relationship`) are rendered, but if turned off, the state cleanup sometimes retains residual validation errors.
  3. **No Direct Document Uploads during Wizard**: There are zero document upload fields inside the wizard; candidates cannot attach their 10th certificate or candidate photograph during form fill.

---

### 2.2 Review Step Before Submission
- **Current State**: Step 4 (`currentStep === 3`) displays:
  - Candidate Bio-Data summary (Name, Father, PAN, DOB, Category, Phone, Address, Education, Marks, Medical fitness).
  - Relationship and statutory affirmation confirmation (Single-Job BR-1 and XOR Burn BR-2).
  - Witness 1 & Witness 2 details.
  - Live PDF Preview drawer embedding `/api/employment/documents/download-form-v` and `download-form-vi` inside an `<iframe>`.
- **GAPS**:
  1. **Omitted Relative Working in ECL**: If `hasRelative` is true and relative information was entered, this information is completely omitted from the Review step summary cards.
  2. **Generic Land Schedule Table**: The review step shows a generic single-row dummy table with `prefillMeta?.pooled_acreage` instead of rendering the itemized plot-by-plot table (Mouza, Khatian, Plot No, Share Acreage, Title Status) from `nominee_pool_contribution`.
  3. **Missing Document Attachments Review**: Because uploads are not part of the wizard, there is no preview of applicant photo, Aadhaar card, or age proof documents.
  4. **Stale Live PDF Preview**: The live iframe calls `/api/employment/documents/download-form-v?pool_id=...` which queries the *database*. If the user made changes to in-memory form values (e.g., corrected address or qualification), the iframe renders the old DB state, causing confusion.

---

### 2.3 Status Check After Submission
- **Citizen Journey (`CitizenDashboard.tsx` & `NomineeDashboardView.tsx`)**:
  - Automatically identifies candidate persona (`PURE_NOMINEE` or `DUAL`).
  - When an application exists (`hasSubmittedApp === true`), it renders:
    - Application Code badge (e.g., `EMP/KOC/0001`) with submission timestamp and current status (`SUBMITTED`, `SCRUTINY`, `APPROVED`).
    - 5-Step Statutory Application Progress Tracker (SOP §4.2):
      - Step 1: *Nominated* (Form-A Land Pooling)
      - Step 2: *Scrutiny Passed* (Unit & Area Office)
      - Step 3: *Medical Board* (Colliery Hospital Standard A-1)
      - Step 4: *Form-C Sanctioned* (CMD & HQ Approval)
      - Step 5: *Appointed* (Permanent Employment & Job Serial Code locked)
    - Action button: "Document Center (Form-V / VI)" opening `NomineeDocumentCenterModal.tsx`.
- **Officer Journey (`NominationView.tsx` & `EmploymentView.tsx`)**:
  - `/nomination` lists all nominee pools with pooled acreage vs 2.0000-acre threshold.
  - `/nomination/[id]` (`NomineePoolDetailView.tsx`) displays deep-dive telemetry: contributing landowners, BR-1 (one job per PAN) verification, BR-2 (XOR burn) verification, and physical possession status.
  - `/employment` (`EmploymentView.tsx`) provides officers with scrutiny checklists (`GenericChecklistWorkspace`), workflow progression (`GenericWorkflowActionCenter`), milestone recording (`ManualMilestonePanel`), and job quota tracking (Form-IX / Form-X).

---

### 2.4 Document Generation via DocxEngine & Resolvers
- **Engine Architecture**:
  - Both `FORM-V-Template.docx` (24 KB) and `Form-VI-Template.docx` (15 KB) are maintained in `src/lib/engines/docx/templates/`.
  - `FormVResolver.ts` and `FormVIResolver.ts` are registered in `ResolverRegistry.ts` under keys `'FORM_V'` and `'FORM_VI'`.
  - The API endpoints `/api/employment/documents/download-form-v` and `/api/employment/documents/download-form-vi` generate the Word buffer via `DocxGeneratorEngine.generate()` and convert strictly to immutable PDF via `PdfService.convertToPdf()` (preventing editable tampering).
- **Comparison with Form-I Claim**:
  - Form-I claim uses `GenerateDocumentUseCase` (`src/modules/document-engine/application/use-cases/GenerateDocumentUseCase.ts`) to create persistent `document_instance` records with cryptographic hashes (`DocumentFingerprintService`).
  - Form-V and Form-VI currently generate on-the-fly via the API route and attempt non-blocking attachment via `uploadFileUseCase`, but do not maintain a first-class `document_instance` tracking record in the `document_engine` database tables.

---

### 2.5 Post-Submission Form-V Manual Sign Upload Popup
- **Form-I Claim Benchmark**:
  - Upon submission, Form-I launches `FormISubmissionSuccessDialog.tsx`.
  - Shows celebratory banner, claim reference with quick-copy, claimant name, share acreage, and status badge.
  - Highlights a 3-step action card: 1. Download Generated Form-I $\rightarrow$ 2. Sign physical copy $\rightarrow$ 3. Upload Signed PDF / Scan.
  - "Proceed to Download & Upload Signed Form-I" button directly launches `FormIUploadWorkspaceModal.tsx`.
- **Nominee Application (Form-V) GAPS**:
  1. **No Success Dialog**: On submission, `NomineeApplicationWizardModal.tsx` simply shows a generic toast and closes itself.
  2. **Abrupt Modal Switch**: `NomineeDashboardView.tsx` catches `onSuccess` and immediately opens `NomineeDocumentCenterModal.tsx`.
  3. **Ad-Hoc File Upload**: `NomineeDocumentCenterModal.tsx` renders 5 document cards, but implements file uploads using hidden `<input type="file">` triggered via DOM `document.getElementById(...)?.click()`. It fails to utilize the global `FileUploader.tsx` component, lacking drag-and-drop, upload progress indicators, retry capabilities, and standard styling.
  4. **Missing Dedicated Post-Submission Modal**: There is no dedicated `NomineeSubmissionSuccessDialog.tsx` prompting the candidate with their new Application Code, explaining the mandatory statutory wet-ink signing process by the candidate and two ECL employee witnesses, and offering direct one-click navigation to download and upload signed Form-V & Form-VI.

---

## 3. Phased Implementation Roadmap (GSD Plan)

### Phase 1: Schema, Internationalization & Data Contracts
- **Goal**: Clean data contracts, full i18n support, and complete draft prefilling.
- **Tasks**:
  1. Add i18n translation namespaces (`employment.json` / `nominee.json`) for all English UI strings in `NomineeApplicationWizardModal.tsx` and `NomineeDocumentCenterModal.tsx`.
  2. Ensure `CitizenEmploymentApplySchema` includes optional candidate photo upload document ID and relative fields with strict Zod types.
  3. Update `GET /api/citizen/employment/apply` prefill endpoint to return detailed contributing plot items (Mouza, Khatian, Plot No, Acreage) from `nominee_pool_contribution`.
- **Verification Criteria**:
  - Zero hardcoded English strings in `NomineeApplicationWizardModal.tsx`.
  - `npx vitest run tests/unit/employment/employment-application-schema.test.ts` passes 100%.

### Phase 2: Stepper Wizard Refactor & Review Step Enhancement
- **Goal**: Enhance `NomineeApplicationWizardModal.tsx` with complete review data and responsive UI.
- **Tasks**:
  1. Add full summary section for "Close Relative Working in ECL" in Review Step (Step 4).
  2. Replace single-row summary with an itemized, responsive Contributing Land Plots table.
  3. Render uploaded document badges in Review Step (Candidate Photo, Matriculation Certificate).
  4. Fix Stale Preview: Update live PDF preview to pass current form state or provide clear draft watermarking.
- **Verification Criteria**:
  - Review step accurately renders all fields including ECL relatives and all pooled plots.
  - `npm run build` passes with zero TypeScript errors.

### Phase 3: Global FileUploader Integration in Nominee Document Center
- **Goal**: Eliminate ad-hoc hidden `<input type="file">` and migrate to `FileUploader.tsx`.
- **Tasks**:
  1. Refactor `NomineeDocumentCenterModal.tsx` to use `FileUploader` from `@/modules/file-management/components/FileUploader.tsx`.
  2. Support drag-and-drop, progress indication, file preview, and deletion with entity linking (`entity_type: 'employment_application'`, `module: 'EMPLOYMENT_APP'`).
  3. Ensure Form-A, Form-V, Form-VI, Age Proof, and Affidavit slots use validated tags.
- **Verification Criteria**:
  - Drag-and-drop file upload works seamlessly on desktop and mobile.
  - Uploaded files are correctly attached to `file_record` and `file_attachment` tables with proper audit trail.

### Phase 4: Post-Submission Success Modal & Form-V Manual Sign Flow
- **Goal**: Implement parity with Form-I claim post-submission experience.
- **Tasks**:
  1. Create `NomineeSubmissionSuccessDialog.tsx` (mirroring `FormISubmissionSuccessDialog.tsx`):
     - Displays Application Code with one-click copy.
     - Displays candidate name, pooled acreage, colliery project.
     - 4-step execution guide: Download $\rightarrow$ Print on Bond $\rightarrow$ Wet-ink Sign & Witness $\rightarrow$ Upload Signed Scans.
     - Primary button: "Proceed to Upload Signed Form-V & VI".
  2. Wire `NomineeApplicationWizardModal.tsx` $\rightarrow$ `NomineeSubmissionSuccessDialog.tsx` $\rightarrow$ `NomineeDocumentCenterModal.tsx`.
  3. Synchronize state with `NomineeDashboardView.tsx` to automatically reflect the newly submitted application without full page reload.
- **Verification Criteria**:
  - Upon submitting application, `NomineeSubmissionSuccessDialog` immediately appears.
  - Clicking "Proceed to Upload" seamlessly opens the upgraded Document Center with pre-selected Form-V / Form-VI slots.
