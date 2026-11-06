# Phase 10 Wave 3 Summary: Citizen Candidate Application Wizard & Statutory Document Center

## Objective Achieved
Implemented the end-to-end citizen candidate employment application intake and statutory document management UI within the Citizen Portal (`/citizen`). Nominated land-loser candidates whose pooling reaches or exceeds the statutory threshold ($\ge 2.0000$ acres) can now navigate a multi-step application wizard, generate immutable Form-V and Form-VI PDF artifacts, and upload signed statutory documents with physical witness endorsements and legal affidavits.

---

## Key Deliverables & Architectural Implementation

### 1. Candidate Application Action Unlocking & Bugfix (`NomineeDashboardView.tsx`)
- **Statutory Threshold Banner**: Interactive banner unlocks when pooling reaches $\ge 2.0000$ acres and the active user is the nominated candidate (`citizen.pan_hash === pool.nominee_pan_hash`).
- **Persona Separation & Access Gate**: PAF heads/landowners who pool land for a different nominee are shown an informational banner explaining that the nominee must log into their own separate citizen account, preventing cross-user submission.
- **Upload Categorization Bugfix**: Fixed `formData` in `handleFileUpload` to include `entity_type: 'nominee_pool'` alongside `module: 'NOMINEE_POOL'` and `entity_id` so uploaded Form-A documents are cataloged properly in `file_attachment`.
- **Integrated Modal Wireframes**: Integrated `<NomineeApplicationWizardModal>` and `<NomineeDocumentCenterModal>` with state lifecycles and refresh triggers.

### 2. Candidate Application Intake Wizard (`NomineeApplicationWizardModal.tsx`)
- **Multi-Step Stepper Architecture**: Implemented via `@/shared/components/coalrr` `WizardShell` across 4 logical phases:
  1. *Candidate Bio-Data (Form-V)*: Demographic particulars, DOB, caste category, educational qualifications, technical skills (ITI/Diploma), identification marks, voter EPIC, and ECL relative declaration.
  2. *Relationship & Declarations (Form-VI)*: Lineage narrative to landlosers, statutory never-employed declaration in CIL/subsidiaries, and XOR mutual exclusivity confirmation (waiving cash compensation).
  3. *Permanent ECL Employee Witnesses*: Verification fields for 2 permanent ECL employees (Name, Designation, UM No., Place of Posting / Colliery).
  4. *Review & Submission*: Holistic summary review card with statutory undertaking under IPC penalties before dispatching `POST /api/citizen/employment/apply`.
- **Validation Discipline**: Configured with `zodResolver(CitizenEmploymentApplySchema)`, `mode: 'onTouched'`, `reValidateMode: 'onChange'`, and standard accessible `<FormField>`/`<FormMessage>` components with vertical space preservation (`min-h-[1.25rem]`).

### 3. Statutory Document Generation & Upload Hub (`NomineeDocumentCenterModal.tsx`)
- **PDF-Only Downloads (Anti-Tampering Rule)**:
  - Form-V Download: Initiates immutable PDF generation via `/api/employment/documents/download-form-v?pool_id=...`.
  - Form-VI Download: Initiates immutable PDF generation via `/api/employment/documents/download-form-vi?pool_id=...`.
  - Editable DOCX downloads are strictly disallowed for statutory integrity.
- **Document Management & File Attachment Integration**:
  - Four distinct upload slots for physical document verification:
    1. `FORM_V`: Signed Form-V with candidate signature & attested passport photograph.
    2. `FORM_VI`: Executed Form-VI with 2 permanent ECL employee witness signatures & official colliery stamps.
    3. `AGE_PROOF`: Self-attested Matriculation / 10th certificate or municipal birth certificate.
    4. `AFFIDAVIT`: Notarized ₹100 non-judicial stamp paper land-loser consent affidavit.
  - Upload integration sends `module: 'EMPLOYMENT_APPLICATION'`, `entity_type: 'employment_application'`, and `entity_id` to `/api/files/upload`.
  - Displays real-time upload progress, file validation ($\le 10$ MB, PDF/JPG/PNG), "View Document" preview links, and replacement options.
- **Verification Roadmap**: Visual tracker outlining subsequent verification stages: Unit Scrutiny Committee, Area Land Cell, and ECL Central Hospital (Sanctoria) Initial Medical Board.

---

## Verification
- **TypeScript Hygiene**: Project-wide `npx tsc --noEmit` passed with 0 errors.
- **Component Integrity**: Verified modal transitions, react-hook-form bindings, and dialog unmount hygiene.
- **Commits**:
  - `69508d1`: `feat(phase-10): unlock application action and fix upload in nominee dashboard`
  - `49b0d8b`: `feat(phase-10): author candidate employment application wizard modal`
  - `b7e1c6e`: `feat(phase-10): author nominee statutory document center modal`
