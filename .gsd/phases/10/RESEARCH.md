# Research Report: Employment Application Process, Statutory Form-V / Form-VI, and Citizen Portal Post-Nomination Pooling

> **Context**: Comprehensive architectural, statutory, and codebase audit of Module 9 (Nominee Pooling) & Module 10 (Employment Verification and Appointment), focusing on post-2.0000-acre nomination pooling and the Citizen Portal experience.

---

## 1. Statutory Framework & SOP Definitions

### 1.1 Statutory Mandates & Rules
* **Norms & Threshold**: Under CIL R&R Policy 2012 §164.04 (`docs/sop/Appendix A_Print- norms guidelines policies.md:310`), the statutory land pooling requirement is exactly **$\ge 2.0000$ Acres** (`EMPLOYMENT_GATE_ACRES`, `minPoolAcreage: 2.0000` in [`src/core/config/employment.config.ts:98`](file:///d:/coalrrnextjs/src/core/config/employment.config.ts#L98)).
* **Single Job per PAN Lifetime Invariant (BR-1)**: Enforced via PostgreSQL trigger `trg_no_duplicate_job` and application gate (`CheckApplicationGatesUseCase: Gate ⑥`, [`docs/employment.md:40`](file:///d:/coalrrnextjs/docs/employment.md#L40)).
* **XOR Mutual Exclusivity (BR-2 / BR-44)**: Claimants accepting monetary compensation in lieu of employment (`monetary_in_lieu = true`) irrevocably burn their employment rights. If an already-contributed share receives cash compensation, `onDisbursementCompletedReaction` immediately marks the contribution `REVOKED`, dropping active acreage and reverting pool status (`docs/nominee-pool.md:80-90`).
* **21-Day Transparency Notice Window (BR-8)**: Nominee employment proposals must be hoisted on the public website via Form-XIV synopsis for a mandatory 21-day notice window (`disbursement.workflow_freeze` with `freeze_type = 'EMPLOYMENT_FROZEN'`). Nightly sweep job: [`src/core/jobs/handlers/employmentPublicationSweep.job.ts`](file:///d:/coalrrnextjs/src/core/jobs/handlers/employmentPublicationSweep.job.ts).
* **Female Nominee Counselling (BR-11 / Gate ⑤)**: If candidate is female (`nominee_gender = 'F'`), Form-XXIII counselling by the General Manager is legally mandatory (`docs/employment.md:39`, [`docs/sop/forms/FORM-XXIII Report of counselling by General Manager for Female nominee.md`](file:///d:/coalrrnextjs/docs/sop/forms/FORM-XXIII%20Report%20of%20counselling%20by%20General%20Manager%20for%20Female%20nominee.md)).
* **Patta Land Possession (BR-33 / Gate ⑧)**: Physical possession must be taken (`poss_status = 'TAKEN'`) on all contributing plots (`docs/employment.md:42`, [`tests/unit/gates/plot-usability-gate-matrix.test.ts`](file:///d:/coalrrnextjs/tests/unit/gates/plot-usability-gate-matrix.test.ts)).

---

### 1.2 Statutory Forms Breakdown

| Form | Statutory Title | Purpose & Legal Signatories | Source SOP Reference |
|---|---|---|---|
| **Form-A** | Application for Providing Employment Against Land | Landowner nomination deed (separate sheet for each owner). Pledges mouza, plot, khatian, own share acres. Signed by Landowner, Nominee, and attested by Panchayet Pradhan/BDO/MLA/MP. | [`docs/sop/forms/FORM - A (application of land loser for R&R benefit)_checked.md:2`](file:///d:/coalrrnextjs/docs/sop/forms/FORM%20-%20A%20%28application%20of%20land%20loser%20for%20R%26R%20benefit%29_checked.md#L2) |
| **Form-D** | Compensation & R&R Register (SOP) / Joint Nomination (Repo legacy) | In statutory SOP, Form-D is the Compensation & RR Register. In repo history, `nomination-form-d` was used as a route for multi-share pooling; now routed as a backward-compatibility forwarder to Form-A. | [`src/app/api/claims/nomination-form-d/route.ts:1-3`](file:///d:/coalrrnextjs/src/app/api/claims/nomination-form-d/route.ts#L1-L3) |
| **Form-V** | Application of Nominee for Employment Against Land | The official **Nominee Employment Application & Bio-data Form**. Captures personal, educational, technical skills, EPIC, PAN, marital status, details of related CIL employees, full schedule of offered plots, past land sales, past compensation, and encumbrance declarations. Signed by Nominee with attested photograph. | [`docs/sop/forms/FORM-V (Application of Nominee for employment against land)_checked.md:2`](file:///d:/coalrrnextjs/docs/sop/forms/FORM-V%20%28Application%20of%20Nominee%20for%20employment%20against%20land%29_checked.md#L2) |
| **Form-VI** | Self Declaration of Relationship Certificate with Land Owners | Statutory relationship self-declaration by candidate with attested photograph. **Statutory Invariant**: Must be witnessed and certified by **two permanent employees of ECL** (Employee Name, Designation, UM No, Place of Posting) under penalty of disciplinary action. | [`docs/sop/forms/FORM-VI (Self Declaration Form)_checked.md:2-70`](file:///d:/coalrrnextjs/docs/sop/forms/FORM-VI%20%28Self%20Declaration%20Form%29_checked.md#L2-L70) |
| **Form-XIV** | Synopsis of Employment Proposed Against Land | Gist of employment proposal hoisted on ECL official website for 21-day public notice window. | [`docs/sop/forms/FORM-XIV (Gist of Employment)_checked.md:2`](file:///d:/coalrrnextjs/docs/sop/forms/FORM-XIV%20%28Gist%20of%20Employment%29_checked.md#L2) |
| **Form-XV / XVA** | On-the-spot Declaration by ECL Team & Landowner | Field verification regarding relationship between landowner and nominee conducted by Unit/Area officials. | [`docs/sop/forms/FORM-XV SPOT DECLARATIION RELATIONSHIP- TEAM.md:2`](file:///d:/coalrrnextjs/docs/sop/forms/FORM-XV%20SPOT%20DECLARATIION%20RELATIONSHIP-%20TEAM.md#L2) |
| **Form-XXIII** | Report of Counselling by GM for Female Nominee | Mandatory statutory counselling record for female candidates. | [`docs/sop/forms/FORM-XXIII Report of counselling by General Manager for Female nominee.md:2`](file:///d:/coalrrnextjs/docs/sop/forms/FORM-XXIII%20Report%20of%20counselling%20by%20General%20Manager%20for%20Female%20nominee.md#L2) |

---

## 2. Existing Codebase Implementation Review

### 2.1 Backend Architecture & Repositories
* **Schema SSoT**: Tables `employment.nominee_pool`, `employment.nominee_pool_contribution`, and `employment.application` defined in `prisma/schema.prisma` and `.agent-memory/schema-map.md`.
* **Nominee Pool Management**: `PrismaNomineePoolRepository` ([`src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts`](file:///d:/coalrrnextjs/src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts)). Enforces `trg_pool_progress` DB trigger and `chk_threshold_met`.
* **Employment Repository**: `PrismaEmploymentRepository` ([`src/infrastructure/persistence/repositories/PrismaEmploymentRepository.ts:39`](file:///d:/coalrrnextjs/src/infrastructure/persistence/repositories/PrismaEmploymentRepository.ts#L39)) manages `createApplicationForPool` allocating `EMP/<projCd>/<seq>`.
* **Temporal Calculations**: `EmploymentLedgerTemporalService` ([`src/modules/employment/services/EmploymentLedgerTemporalService.ts`](file:///d:/coalrrnextjs/src/modules/employment/services/EmploymentLedgerTemporalService.ts)) dynamically calculates consumed land (Form-IX) and remaining quota (Form-X) from `disbursement.entitlement_ledger`.
* **Workflow Spine**: `employment.flow.ts` ([`src/core/workflow/flows/employment.flow.ts:28`](file:///d:/coalrrnextjs/src/core/workflow/flows/employment.flow.ts#L28)) defines a 12-state FSM (`Draft` $\to$ `NomineePooled` $\to$ `OneJobPerPanCleared` $\to$ `ScrutinyPassed` $\to$ `MedicalScheduled` $\to$ `MedicalPassed` $\to$ `AppointmentLetterDrafted` $\to$ `DirectorPersonnelSanctioned` $\to$ `Appointed` $\to$ `JobSerialLocked`). Driven via `AdvanceEmploymentWorkflowUseCase` ([`src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts:37`](file:///d:/coalrrnextjs/src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts#L37)).

---

### 2.2 API Endpoints Matrix

| Route | Methods | Perms / Auth Guard | Behavior & Implementation Details |
|---|---|---|---|
| `/api/claims/nomination-form-a` | `GET`, `POST`, `PATCH` | `authorizeApi` OR `getCurrentCitizen()` | **GET**: Lists approved claims with Form-III & unopted cash for Form-A nomination.<br>**POST**: Landowner pools plots, creates/updates `employment_nominee_pool`, recalculates acreage.<br>**PATCH**: Uploads and links scanned signed Form-A document instance. |
| `/api/claims/nomination-form-d/download-form-a` | `GET` | `authorizeApi` OR `getCurrentCitizen()` | Resolves pool details via `FormAResolver`, populates `Form-A-Template.docx`, and serves DOCX or converted PDF. |
| `/api/citizen/capabilities` | `GET` | `getCurrentCitizen()` | Evaluates citizen PAN against `land_owner`, `claims`, `paf_family`, `employment_nominee_pool`, and `application`. Derives persona: `PURE_NOMINEE`, `PURE_LANDOWNER`, `PAF_MEMBER`, `DUAL`, `UNLINKED`. |
| `/api/employment` | `GET` | `employment.view` (Staff) | Lists employment applications with live temporal Form-IX and Form-X metrics. |
| `/api/employment/apply` | `POST` | `employment.apply` (**Staff only!**) | Creates draft `employment.application` in state `POOLING` with code `EMP/<projCd>/<seq>`. |
| `/api/employment/[id]` | `GET`, `PATCH` | `GET`: `employment.view`<br>`PATCH`: `['employment.approve', 'employment.reject', 'workflow.approve']` (**Staff only!**) | Updates application bio-data (`form_v_data`, `form_vi_data`, `screening_data`) or routes workflow spine transitions. |
| `/api/employment/[id]/gates` | `GET` | `employment.view` (Staff) | Live evaluation of 8 statutory gates via `CheckApplicationGatesUseCase`. |
| `/api/employment/[id]/appoint` | `POST` | `['employment.appoint', 'employment.approve']` (Staff) | Row-locks `master.project(proj_cd)` and calls `employment.appoint_nominee()`. |

---

### 2.3 UI Implementations

1. **`CitizenDashboard.tsx`** ([`src/app/citizen/CitizenDashboard.tsx:378-435`](file:///d:/coalrrnextjs/src/app/citizen/CitizenDashboard.tsx#L378-L435)):
   - Checks `caps.persona`.
   - If `PURE_NOMINEE` or `DUAL` (in nominee mode), delegates to `<NomineeDashboardView>`.
   - If `PAF_MEMBER`, displays family roster and nomination eligibility banner.
   - If `PURE_LANDOWNER` or `DUAL` (in landowner mode), displays Claim Filing & Landowner Overview.
2. **`NomineeDashboardView.tsx`** ([`src/app/citizen/components/NomineeDashboardView.tsx`](file:///d:/coalrrnextjs/src/app/citizen/components/NomineeDashboardView.tsx)):
   - Renders candidate hero card, pooled acreage progress gauge, 5-stage pipeline stepper, and 4 Action Cards.
   - Action Card 1: Form-A Physical Execution (Download PDF/DOCX, Upload signed copy).
   - Action Card 2: Checklist modal (read-only requirements).
   - Action Card 3: Medical Board instructions modal.
   - Action Card 4: Appointment order status.
3. **`CitizenNominationView.tsx`** ([`src/app/citizen/nomination/CitizenNominationView.tsx`](file:///d:/coalrrnextjs/src/app/citizen/nomination/CitizenNominationView.tsx)):
   - 4-step wizard for landowners to pool plots towards a candidate, generate Form-A, and upload signed copies.
4. **`EmploymentWizardView.tsx`** ([`src/shared/components/coalrr/views/EmploymentWizardView.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/EmploymentWizardView.tsx)):
   - Internal staff wizard located at `/employment-wizard` for employee officers to enter Form-V biodata and Form-VI declarations and submit.

---

### 2.4 Document Generation Status

* **Form-A**: Fully operational. Template: [`src/lib/engines/docx/templates/Form-A-Template.docx`](file:///d:/coalrrnextjs/src/lib/engines/docx/templates/Form-A-Template.docx). Resolver: [`src/modules/document-engine/application/resolvers/FormAResolver.ts`](file:///d:/coalrrnextjs/src/modules/document-engine/application/resolvers/FormAResolver.ts) (465 lines).
* **Form-V**: **CRITICAL GAP**. Resolver [`FormVResolver.ts`](file:///d:/coalrrnextjs/src/modules/document-engine/application/resolvers/FormVResolver.ts) is an empty 13-line stub. `Form-V-Template.docx` is completely missing from `src/lib/engines/docx/templates/`.
* **Form-VI**: **PARTIAL GAP**. Template [`Form-VI-Template.docx`](file:///d:/coalrrnextjs/src/lib/engines/docx/templates/Form-VI-Template.docx) exists, but resolver [`FormVIResolver.ts`](file:///d:/coalrrnextjs/src/modules/document-engine/application/resolvers/FormVIResolver.ts) is an empty 13-line stub.

---

## 3. Gap Analysis: Citizen Portal Post-Nomination Pooling

### 3.1 What happens when pooling reaches $\ge 2.0000$ acres?
1. In PostgreSQL, `trg_pool_progress` calculates `pooled_acreage >= 2.0000`.
2. It sets `threshold_met = true`, `apply_button_unlocked = true`, and updates pool status to `THRESHOLD_MET` in `employment.nominee_pool`.
3. In the Citizen Portal, `NomineeDashboardView.tsx` displays:
   - "Threshold Cleared (X / 2.00 Acres)" badge.
   - Acreage gauge at 100%.
   - Step 1 ("Nominated") marked as "Cleared".
4. **THE WALL**: Nothing else happens. There is no button, trigger, or navigation path for the candidate to begin or submit their formal Employment Application (Form-V). The application process terminates right at the threshold gate for the citizen.

---

### 3.2 Can the Nominee log in and see their nominated pool?
* **YES**. Via `/api/citizen/capabilities`, the nominee's authenticated PAN hash matches `nominee_pan_hash` in `employment_nominee_pool`.
* The citizen is categorized as `PURE_NOMINEE` (or `DUAL`), and `<NomineeDashboardView>` displays their candidate profile, pooled acreage, colliery project, and participating landowners.

---

### 3.3 Can the Nominee submit their Employment Application (Form-V)?
* **NO**.
  1. **UI Gap**: `<NomineeDashboardView>` does NOT contain a "Start Employment Application", "Submit Bio-Data", or "Form-V" form.
  2. **Route Authorization Blockers**:
     - `POST /api/employment/apply` requires `employment.apply` (staff permission). It does not call `getCurrentCitizen()` or recognize citizen auth tokens.
     - `PATCH /api/employment/[id]` requires `['employment.approve', 'employment.reject', 'workflow.approve']` (staff approval permissions). A citizen trying to submit biodata receives `403 Forbidden`.
  3. **Isolation Gap**: The citizen cannot submit their:
     - Form-V Personal particulars (educational certificates, technical qualifications, DOB).
     - Form-VI Declarations (`never_employed_declaration`, `xor_acknowledgment`, 2 ECL employee witnesses).
     - Uploaded proofs (Matriculation 10th age certificate, ₹100 stamp land loser affidavit, character certificates).

---

### 3.4 Is Form-V generated or downloaded/signed/uploaded?
* **NEITHER**:
  - `Form-V-Template.docx` is absent from `src/lib/engines/docx/templates/`.
  - `FormVResolver.ts` returns `{ fields: {}, tables: {} }`.
  - There is no `/api/employment/[id]/download-form-v` route.
  - The nominee has no way to download a pre-filled statutory Form-V or upload a scanned signed copy.

---

### 3.5 Where does Form-VI fit in?
* **Statutory Role**: Form-VI is the "Self Declaration of Relationship Certificate with Land Owners". It is legally sworn by the **Candidate / Nominee**, but crucially requires verification signatures from **two permanent ECL employee witnesses** (SOP §Step 5/6).
* **Current Misplacement**: Form-VI is currently implemented solely as a sub-step inside the internal staff `/employment-wizard` (`EmploymentWizardView.tsx:254-258`).
* **Correct Citizen Architecture**:
  - The candidate should fill their relationship declaration and witness particulars in the Citizen Portal.
  - Form-VI should be generated as a printable document for candidate and witness physical execution.
  - Scanned signed Form-VI should be uploaded by the nominee to the candidate dossier.
  - The Area Land Cell Committee and Unit Authority scrutinize this uploaded Form-VI during Step 5/6 before CMD sanction.

---

## 4. Pending Developments Checklist for Citizen Portal

To complete the end-to-end statutory land-loser employment lifecycle post-pooling ($\ge 2.0000$ acres), the following specific developments are required:

### 1. Document Engine Assets & Resolvers
- [ ] **Create `Form-V-Template.docx`**: Modelled on [`docs/sop/forms/FORM-V (Application of Nominee for employment against land)_checked.md`](file:///d:/coalrrnextjs/docs/sop/forms/FORM-V%20%28Application%20of%20Nominee%20for%20employment%20against%20land%29_checked.md).
- [ ] **Implement `FormVResolver.ts`**: Resolve nominee profile, contributing plot schedules, landowner details, anti-fraud questions, and passport photo from `employment.application` and `employment.nominee_pool`.
- [ ] **Implement `FormVIResolver.ts`**: Wire existing `Form-VI-Template.docx` with candidate declarations and the two ECL employee witness fields.
- [ ] **Expose Download Endpoints**:
  - `GET /api/citizen/employment/[id]/download-form-v` (DOCX / PDF).
  - `GET /api/citizen/employment/[id]/download-form-vi` (DOCX / PDF).

### 2. Backend APIs & Authorization Updates
- [ ] **Citizen Application Intake Route (`POST /api/citizen/employment/apply`)**:
  - Allow authenticated citizen (`getCurrentCitizen()`) matching `pool.nominee_pan_hash` to initialize `employment.application` when `pool.apply_button_unlocked === true`.
  - Atomically allocate application code `EMP/<projCd>/<seq>` via `employment.allocate_application_code`.
- [ ] **Citizen Bio-Data & Declaration Submission Route (`POST /api/citizen/employment/[id]/submit-form-v`)**:
  - Accept validated `FormVSchema` and `FormVISchema` payloads from the authenticated nominee.
  - Store payload in `form_v_data` and `form_vi_data`.
  - Advance application state from `THRESHOLD_MET` to `FORM_V_SUBMITTED`.
- [ ] **Citizen Supporting Document Upload Route (`POST /api/citizen/employment/[id]/documents`)**:
  - Accept uploads for Form-V (signed), Form-VI (signed with ECL witnesses), Matriculation 10th certificate, ₹100 stamp affidavit, and passport photograph.
  - Link file records in `file_attachment` under `entity_type: 'employment_application'`.

### 3. Citizen Portal UI Components
- [ ] **Nominee Application Action in `NomineeDashboardView.tsx`**:
  - When `thresholdMet === true`, unlock an interactive "Apply for Employment" callout / wizard trigger.
- [ ] **Candidate Form-V & Form-VI Wizard / Modal**:
  - Multi-step interactive form adhering to `.agents/rules/validation.md` (react-hook-form, `mode: 'onTouched'`, `reValidateMode: 'onChange'`, Zod schemas).
  - Step 1: Personal particulars & education bio-data.
  - Step 2: Form-VI self-declaration & 2 ECL employee witnesses.
  - Step 3: Document generation (download pre-filled Form-V and Form-VI).
  - Step 4: Upload signed copies and mandatory certificates (Matriculation proof, Stamp affidavit, Photo).
- [ ] **Live Post-Submission Tracking**:
  - Real-time status display of Unit Scrutiny, Area Land Cell, 21-Day Publication window countdown, Medical Board scheduling, and permanent `JOB/<projCd>/<seq>` serial upon appointment.

