---
phase: 10
plan: "03"
wave: 3
depends_on: ["02"]
files_modified:
  - src/app/citizen/components/NomineeDashboardView.tsx
  - src/app/citizen/components/NomineeApplicationWizardModal.tsx
  - src/app/citizen/components/NomineeDocumentCenterModal.tsx
autonomous: true
user_setup: []

must_haves:
  truths:
    - "NomineeDashboardView unlocks an interactive 'Apply for Employment (Form-V & VI)' CTA banner ONLY when the logged-in citizen is the nominated candidate (citizen.pan_hash === pool.nominee_pan_hash) and thresholdMet === true."
    - "Landowner / PAF Head View Protection: If a landowner views the nomination pool where they are not the nominee, the portal shows a banner instructing that the nominee must log into their own separate citizen account to apply, blocking cross-user submission."
    - "Line 147 in NomineeDashboardView includes formData.append('entity_type', 'nominee_pool') for file upload categorization."
    - "NomineeApplicationWizardModal provides multi-step candidate application intake adhering to mode: 'onTouched' and reValidateMode: 'onChange' with Zod validation."
    - "NomineeDocumentCenterModal provides one-click PDF/DOCX downloads of statutory Form-V and Form-VI and document upload slots for signed copies, age proof, and Rs. 100 stamp affidavit."
  artifacts:
    - "src/app/citizen/components/NomineeDashboardView.tsx with unlocked application CTA, upload bugfix, and modal wiring."
    - "src/app/citizen/components/NomineeApplicationWizardModal.tsx multi-step candidate application wizard."
    - "src/app/citizen/components/NomineeDocumentCenterModal.tsx statutory document generation and upload center."
---

# Plan 10.03: Citizen Portal Candidate Application Wizard & Document Upload Center

<objective>
Implement the citizen-facing UI workflow in the Citizen Portal (`/citizen`) for land-loser candidate employment application intake and statutory document management.

Prior to this plan, candidate pooling ended abruptly at 2.0000 acres with no way for the citizen nominee to proceed. This plan unlocks the full candidate experience:
1. Enhances `NomineeDashboardView.tsx` with an active application banner, modal launchers, and fixes a file-upload payload bug on line 147.
2. Creates `NomineeApplicationWizardModal.tsx`—a multi-step wizard allowing the nominee to submit their Form-V personal/educational bio-data and Form-VI relationship declarations with 2 ECL permanent employee witnesses.
3. Creates `NomineeDocumentCenterModal.tsx`—a document hub allowing candidates to download pre-filled statutory Form-V and Form-VI (PDF/DOCX) and upload physically signed copies alongside mandatory statutory proofs (10th certificate, ₹100 stamp affidavit).
</objective>

<context>
Load for context:
- src/app/citizen/components/NomineeDashboardView.tsx
- src/shared/schemas/employment-application.schema.ts
- docs/sop/forms/FORM-V (Application of Nominee for employment against land)_checked.md
- docs/sop/forms/FORM-VI (Self Declaration Form)_checked.md
- .agents/rules/ui-consistency.md
- .agents/rules/validation.md
</context>

<tasks>

<task type="auto">
  <name>Unlock Application Action & Fix File Upload in NomineeDashboardView</name>
  <files>
    src/app/citizen/components/NomineeDashboardView.tsx
  </files>
  <action>
    1. In `src/app/citizen/components/NomineeDashboardView.tsx`:
       - Bugfix on line 147: In `handleFileUpload`, ensure `formData.append('entity_type', 'nominee_pool')` is sent along with `formData.append('module', 'NOMINEE_POOL')` and `entity_id` so the upload is correctly cataloged in `file_attachment`.
       - Add state hooks for `isApplicationWizardOpen` and `isDocumentCenterOpen`.
       - Check application status:
         - Inspect whether an application exists for the active nomination pool.
         - If `thresholdMet === true` and no submitted application exists yet:
           - Display a prominent callout banner: "Statutory Threshold Met (2.00+ Acres) — You are eligible to submit your Employment Application (Form-V & Form-VI)".
           - Add a primary CTA button: "Start Application (Form-V & VI)" that opens `NomineeApplicationWizardModal`.
         - If an application has already been submitted (`state !== 'POOLING'`):
           - Display an application status card showing `application_code` (e.g. `EMP/KOC/0001`), current workflow state (`SUBMITTED`, `SCRUTINY_PASSED`, `MEDICAL_SCHEDULED`, etc.), and submission timestamp.
           - Provide a button: "Document Center (Form-V / VI)" that opens `NomineeDocumentCenterModal`.
       - Integrate `<NomineeApplicationWizardModal>` and `<NomineeDocumentCenterModal>` with necessary props (`poolId`, `applicationId`, `onSuccess`).
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `NomineeDashboardView.tsx` unlocks candidate application actions when threshold is met, fixes line 147 file upload payload, and integrates the modals.
  </done>
</task>

<task type="auto">
  <name>Author NomineeApplicationWizardModal Multi-Step Form</name>
  <files>
    src/app/citizen/components/NomineeApplicationWizardModal.tsx
  </files>
  <action>
    1. Create `src/app/citizen/components/NomineeApplicationWizardModal.tsx`:
       - Leverage shared `WizardShell` from `@/shared/components/coalrr` (identical to the Form-I Claim Wizard stepper architecture) inside a shadcn/ui Dialog modal.
       - Provide standard step indicator with `WizardStep` array:
         - Step 1: Candidate Bio-Data (Form-V)
         - Step 2: Land Loser Relationship & Declarations (Form-VI)
         - Step 3: Permanent ECL Employee Witnesses (Form-VI)
         - Step 4: Review & Final Submission
       - Configure react-hook-form with `zodResolver(CitizenEmploymentApplySchema)`:
         - Set `mode: 'onTouched'` and `reValidateMode: 'onChange'` per `.agents/rules/validation.md`.
         - Wrap each field with `<FormField>` and `<FormMessage>` with error display below fields (`min-h-[1.25rem]`).
       - Step 1: Nominee Personal & Educational Bio-Data (Form-V):
         - **Auto-Population Logic**:
           - **If PAF itself is Nominee**: Automatically pre-populate personal details from the PAF record / PAF family member profile (Candidate Name, Father/Husband Name, Date of Birth, Gender, Caste Category, Address, Phone, PAN, etc.).
           - **If Fresh Nominee Citizen Register**: Automatically pre-populate verified personal details directly from the citizen account / registration (Verified PAN, Full Name, Mobile Number, Email, Address, DOB if available).
           - Nominee PAN is rendered read-only as it is cryptographically verified.
         - Additional fields for the candidate to review/complete:
           - Marital Status, Educational Qualifications, Technical Skills (ITI/Diploma), Prior Work Experience.
           - Identification Marks (Mark 1 required, Mark 2 optional).
           - Voter EPIC Number, Present Address.
           - Relative working in ECL/CIL (optional toggle with employee name, designation, colliery, relation).
       - Step 2: Statutory Relationship Declaration & Affidavits (Form-VI):
         - Relationship to Landlosers description (e.g. "Son of Sri Ramesh Chandra Das", or nomination designation for outside nominee).
         - Never Employed Declaration: statutory affirmation checkbox.
         - XOR Mutual Exclusivity Acknowledgement: checkbox confirming no cash compensation taken in lieu of employment.
       - Step 3: Permanent ECL Employee Witnesses (Form-VI):
         - Witness 1: Name, Designation, UM No., Place of Posting / Colliery.
         - Witness 2: Name, Designation, UM No., Place of Posting / Colliery.
       - Step 4: Application Review & Submission:
         - Clean summary card reviewing all entered data, contributing acreage tally (showing $\ge 2.0000$ acres satisfied), and statutory declaration statement.
         - Submit Button: triggers `POST /api/citizen/employment/apply`.
         - Shows loading spinner during submission, displays success toast, triggers `onSuccess` callback to refresh parent dashboard, and opens Document Center modal.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `NomineeApplicationWizardModal.tsx` provides accessible, multi-step candidate application submission compliant with enterprise validation rules.
  </done>
</task>

<task type="auto">
  <name>Author NomineeDocumentCenterModal for Statutory Downloads & Uploads</name>
  <files>
    src/app/citizen/components/NomineeDocumentCenterModal.tsx
  </files>
  <action>
    1. Create `src/app/citizen/components/NomineeDocumentCenterModal.tsx`:
       - Props: `open: boolean`, `onOpenChange: (open: boolean) => void`, `poolId: string`, `applicationId?: string`, `applicationCode?: string`.
       - Section 1: Statutory Document Generation & Download:
         - Download Form-V (Nominee Application & Bio-data):
           - Option for PDF or DOCX download.
           - Links to `/api/employment/documents/download-form-v?pool_id=${poolId}&format=${format}`.
         - Download Form-VI (Relationship & ECL Employee Witness Declaration):
           - Option for PDF or DOCX download.
           - Links to `/api/employment/documents/download-form-vi?pool_id=${poolId}&format=${format}`.
         - Information banner explaining: "Download and print both forms, paste passport photograph, obtain signatures of nominee, landowners, and the two permanent ECL employee witnesses."
       - Section 2: Upload Signed Statutory Documents & Mandatory Proofs:
         - Four document upload cards with drag-and-drop file dropzone:
           1. Signed Form-V (with attested passport photograph) — Category: `FORM_V`
           2. Signed Form-VI (with 2 ECL employee witness signatures & stamps) — Category: `FORM_VI`
           3. Matriculation / 10th Certificate (Mandatory Age Proof) — Category: `AGE_PROOF`
           4. ₹100 Stamp Non-Judicial Land Loser Affidavit — Category: `AFFIDAVIT`
         - Each card displays:
           - Document title and statutory SOP requirement.
           - Upload button / Dropzone calling `/api/files/upload` with `module: 'EMPLOYMENT_APPLICATION'`, `entity_type: 'employment_application'`, `entity_id: applicationId || poolId`.
           - Upload progress spinner and file size validation ($\le 10$ MB, PDF/JPG/PNG).
           - Success checkmark when uploaded, with "View Document" preview link and option to replace.
       - Section 3: Completion Status:
         - Badge showing "X of 4 Mandatory Documents Uploaded".
         - Instructions on subsequent verification stages (Unit Scrutiny Committee, Area Land Cell, Medical Board).
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `NomineeDocumentCenterModal.tsx` delivers a complete, intuitive document generation and verification center for citizen candidates.
  </done>
</task>

</tasks>

<verification>
After all tasks complete:
- [ ] `NomineeDashboardView.tsx` unlocks application action when threshold is met.
- [ ] Bug on line 147 in `NomineeDashboardView.tsx` is fixed (`entity_type: 'nominee_pool'`).
- [ ] `NomineeApplicationWizardModal.tsx` compiles cleanly with React Hook Form + Zod.
- [ ] `NomineeDocumentCenterModal.tsx` connects to Form-V / Form-VI download endpoints and document upload endpoints.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] Full end-to-end citizen UI workflow for land loser candidate application intake.
- [ ] Clean accessibility and internationalization support.
- [ ] Zero TypeScript compilation errors.
</success_criteria>
