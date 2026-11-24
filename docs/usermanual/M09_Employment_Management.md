# Module 09: Land Loser Employment & Nominee Pool Governance

Welcome to the operational manual for **Module 09: Employment Management**.

This module governs the statutory nomination, land pooling, screening committee evaluation, and formal appointment of land loser candidates into permanent colliery employment. It enforces stringent statutory anti-fraud invariants, including the **Lifetime 1-Job-per-PAN Limit (BR-01)**, the **2.0000-Acre Pooling Threshold (BR-10)**, and mandatory **Form-XXIII Female Nominee Counselling (BR-11)** under the **Coal India Limited (CIL) R&R Policy 2012**.

---

## 1. Module Overview & Statutory Invariants

### 1.1 Purpose
Module 09 enables Area Personnel Managers, General Managers, and Screening Committees to:
1. Process land loser employment applications initiated by verified landowners or pooled land-owning families.
2. Enforce **BR-01 (Lifetime 1-Job-per-PAN)**: Ensure zero duplicate appointments across all CIL subsidiaries and historical years.
3. Facilitate **Nominee Land Pooling (BR-10)**: Enable small co-sharers or neighboring families to pool fractional land holdings to meet the statutory threshold of $\ge 2.0000$ Acres.
4. Conduct mandatory **Form-XXIII Female Candidate Counselling (BR-11)** by the General Manager before female appointment is permitted.
5. Publish candidate provisional rolls for the statutory **21-Day Public Notice Window (BR-08)**.
6. Conduct **Multi-Tier Screening Committee Reviews** (Medical Examination, Educational Verification, Police Verification).
7. Allocate permanent sequential employment serial numbers (`JOB/<proj_cd>/<seq>`) under an atomic row-lock on the Project Master (**BR-07**).
8. Generate and issue official **Appointment Letters** and colliery posting orders.

### 1.2 Key Statutory & System Invariants
- **BR-01 (1-Job-per-PAN Lifetime Invariant)**: A citizen identified by their Permanent Account Number (PAN) is entitled to at most one employment appointment across all CIL subsidiaries for all time. Triple-layer database triggers and application gates immediately abort any duplicate appointment attempt.
- **BR-10 (Nominee Pool Threshold $\ge 2.0000$ Acres)**: Under the CIL R&R Policy, one permanent employment slot is created for every $2.0000$ acres of acquired land. If an individual owner holds less than $2.0000$ acres, multiple shareholders may pool active shares until the aggregate reaches $\ge 2.0000$ acres.
- **BR-11 (Mandatory Female Nominee Counselling)**: If the nominated candidate is female (`nominee_gender = 'F'`), statutory Form-XXIII counselling must be conducted by the Area General Manager and documented in `female_counselling_data` before the system permits appointment.
- **BR-07 (Atomic Job Serial Allocation)**: Permanent job numbers are generated inside an exclusive row-level lock (`SELECT ... FOR UPDATE`) on `master.project` to guarantee sequential numbers without race conditions or quota overruns.

---

## 2. Prerequisites & User Permissions

> [!IMPORTANT]
> **Mandatory User Scope Boundary**:
> Operational user login accounts in this application are strictly scoped to **`UNIT`**, **`AREA`**, and **`HQ (LRE)`**. At Corporate Headquarters (HQ), **only operating officers of the Land & Revenue / Land & Estate (L&RE) Department and the General Manager (GM L&RE)** log in and operate within the software. All other apex corporate authorities (Director Personnel, Director Technical, Director Finance, CMD, Corporate Board, Ministry of Coal) are strictly **OFFLINE** with zero interactive login accounts. Their formal approvals, sanctions, and resolutions are recorded into the software exclusively as **Statutory Milestones** (`manual_milestone` records with official letter reference numbers, dates, and scanned PDF attachments) by operating HQ/Area officers. Never model CMD, Corporate Board, or Functional Directors as interactive software users or workflow transition blockers.

| Operational Step | Authorized Roles | Required Permission | Menu Navigation Path |
|:---|:---|:---|:---|
| View Employment Register | Personnel Manager, AGM, GM L&RE | `employment.view` | Sidebar > **Employment** (`/employment`) |
| Create Nominee Application | Citizen (via Citizen Portal) | `employment.apply` | Citizen Portal (`/citizen`) |
| Create / Manage Nominee Pool | Area Land Officer, Personnel Officer | `employment.pool.manage` | Sidebar > **Nomination** > **Nominee Pools** |
| Statutory Document Center & Upload | Candidate Nominee, Personnel Clerk, Land Officer | `employment.apply`, `employment.pool.manage` | Candidate Dossier > **Document Center** |
| Verification Console Direct Review | Screening Committee, APM, Area GM | `employment.view`, `employment.screening.approve` | Sidebar > **Nomination** > **Verify Application** (`/employment?id=...`) |
| Conduct Female Counselling | Area General Manager, GM L&RE | `employment.counsel.female` | Candidate Detail > **Form-XXIII Counselling** |
| Form-XVIII / XIX / XX Patta Vetting | Area Land Dealing Officer, Area GM | `employment.verify` | Candidate Detail > **Patta Land Verification** |
| Publish Provisional Roll (21-Day Notice)| GM L&RE, Admin | `employment.edit`, `tier.hq_office` | Candidate Detail > **Publish Notice** |
| Record Apex Corporate Milestones | Area Land Officer, HQ L&RE Officer, GM L&RE | `milestone.manage` | Candidate Dossier > **Statutory Milestones** |
| Screening Committee Approval | Sub-Area Manager, Area Personnel Mgr, AGM | `employment.screening.approve` | Candidate Detail > **Screening Committee** |
| Issue Formal Appointment Order | Area General Manager, GM L&RE | `employment.appoint` | Candidate Detail > **Issue Appointment** |

---

## 2.5 Master Index of 28 Statutory Nomination-to-Employment Forms

The following canonical master schedule reflects the standard operating procedure (SOP) for land loser employment nomination under the Coal India Limited (CIL) R&R Policy 2012, mapping each instrument to its statutory stage, dynamic gating condition, and responsible signatories:

| # | SOP Form Identifier | Official Statutory Title | Workflow Stage | System Trigger & Gating Condition | Mandatory Signatories & Authority |
|---|:---|:---|:---|:---|:---|
| **1** | **FORM-A** | Application for Employment against Land / Joint Nomination | `FORM_V_SUBMITTED` | All employment applications | Candidate, All Landowners, 2 Village Witnesses |
| **2** | **FORM-V** | Application of Nominee (Bio-Data Proforma - 20 Fields) | `FORM_V_SUBMITTED` | All candidate registrations | Candidate, Gazetted Officer (Attestation), Landowner |
| **3** | **FORM-VI** | Self-Declaration Certificate (Anti-Duplication & Lineage) | `FORM_V_SUBMITTED` | All candidate registrations | Candidate, 2 Permanent ECL Employee Witnesses (UM #) |
| **4** | **Standard Attestation Form** | Background, Antecedent & Personal History Verification | `UNIT_VERIFICATION` | All applications | Candidate, Colliery Welfare Officer, Unit Land Clerk |
| **5** | **Magistrate Affidavits** | Landowner & Nominee Affidavits | `UNIT_VERIFICATION` | All applications | Landowner & Nominee (Sworn before 1st Class Magistrate) |
| **6** | **Nominee Indemnity Bond** | Indemnity Undertaking against Subsequent Claims | `UNIT_VERIFICATION` | All applications | Nominee & Landowners (Sworn on Stamp Paper) |
| **7** | **FORM-B** | Certificate of Possession of Land by Unit | `UNIT_VERIFICATION` | All applications | Colliery Surveyor, Unit Land Clerk, Colliery Manager |
| **8** | **FORM-C** | Certificate of Relationship Verification | `UNIT_VERIFICATION` | All applications | Unit Land Clerk, Village Pradhan/Mukhiya, ALDO |
| **9** | **FORM-VII** | Reconciliation Certificate (Anti-Duplication of Land/Shares) | `UNIT_VERIFICATION` | All applications | Unit Land Clerk, Amin, Area Revenue Inspector |
| **10** | **FORM-VIII** | Land Utilisation Certificate | `UNIT_VERIFICATION` | All applications | Project Officer / Colliery Agent, Colliery Manager |
| **11** | **FORM-IX** | Area Exhaustion Tracking Sheet (Circular 984) | `AREA_VERIFICATION` | All applications | Area Land Dealing Officer (ALDO), Area Finance Mgr |
| **12** | **FORM-X** | Employment Quota Tracking Sheet (Circular 983) | `AREA_VERIFICATION` | All applications | Area Personnel Manager (APM), ALDO |
| **13** | **FORM-XI** | Composite Summary Sheet | `AREA_VERIFICATION` | All applications | Area Land Dealing Officer, Area Survey Officer |
| **14** | **FORM-XII** | Quantum-Wise Land Offered Sheet | `AREA_VERIFICATION` | All applications | Area Land Dealing Officer, Area Revenue Inspector |
| **15** | **FORM-XVI** | Five-Point Certificate | `AREA_VERIFICATION` | All applications | Area Survey Officer, ALDO, Area General Manager |
| **16** | **FORM-XIII** | 18-Point Proforma Recommendation of Area Land Cell | `AREA_VERIFICATION` | All applications | 4-Member Area Land Cell Committee, Area GM |
| **17** | **FORM-XV** | Field Verification Report by Area Officials | `AREA_VERIFICATION` | All applications | Area Land Cell Inspection Team, ALDO |
| **18** | **FORM-XVA** | On-the-Spot Declaration by Landowner during Field Visit | `AREA_VERIFICATION` | All applications | Landowner, Area Field Verification Team |
| **19** | **FORM-XXI** | Certificate for Verification of Original Documents | `AREA_VERIFICATION` | All applications | Area Land Dealing Officer, Area Personnel Manager |
| **20** | **FORM-XVII** | Certificate for Compliance of Conditions | `AREA_VERIFICATION` | All applications | Area Land Dealing Officer, Area General Manager |
| **21** | **FORM-XVIII** | Certificate for Government Patta Land Employment | `AREA_VERIFICATION` | **Conditional**: `has_patta_land = true` | Land Clerk, Colliery Manager, ALDO, Area GM |
| **22** | **FORM-XIX** | Affidavit by Patta-Holder | `AREA_VERIFICATION` | **Conditional**: `has_patta_land = true` | Patta-Holder (1st Class Executive Magistrate) |
| **23** | **FORM-XX** | Agreement with Patta-Holder under CBA Act Sec. 14(1) | `AREA_VERIFICATION` | **Conditional**: `has_patta_land = true` | Patta-Holder & Area General Manager (ECL) |
| **24** | **FORM-XXII** | Area Land Cell Clearance & Baseline Deviation Report | `AREA_VERIFICATION` | All applications | Area Land Cell Committee, Area Finance Manager |
| **25** | **FORM-XXIII** | Report of Counseling for Female Nominee | `HQ_SCREENING` | **Conditional**: `nominee_gender = 'F'` | Female Nominee, Landowner, ALDO, Area GM |
| **26** | **FORM-XXIV** | Agreement under Section 14(1) of the CBA Act | `HQ_SCREENING` | All CBA Mode 1 proposals | Landowner/Nominee & General Manager (L&RE) |
| **27** | **FORM-XIV** | Synopsis / Gist of Employment Proposed Against Land | `HQ_SCREENING` | All applications | HQ Land & Revenue Officer, GM (L&RE) |
| **28** | **Appointment Order** | Formal Appointment & Colliery Posting Order | `APPOINTED` | All approved applications | Area General Manager, GM (L&RE) |

---

## 3. Step-by-Step Operational Instructions

### Step 3.1: Candidate Application Intake (Citizen Portal Realm — DEC-3 Separation)

> [!IMPORTANT]
> **DEC-3 Realm Separation for Application Intake**:
> In accordance with DEC-3 realm separation, **application intake is strictly confined to the Citizen Portal (`/citizen`)**. Internal ECL staff (Area Personnel Manager, Land Officers, Screening Committee) do not create applications on behalf of citizens inside the internal staff portal. Internal staff manage nominee pools in Module 09 (`/nomination`) and verify applications in the Employment Verification Console (`/employment`).

1. The eligible land loser candidate logs into the **Citizen Portal** (`/citizen`) using their registered mobile / Aadhaar OTP credentials.
2. In the Citizen Portal services, the candidate initiates the **Land Loser Employment Application**:

> 📸 **Screenshot Placeholder**: Employment Application Wizard Screen
> *Visual Description*: 4-step citizen wizard interface displaying: '1. Land Share Selection', '2. Nominee Profile & PAN', '3. Statutory Eligibility Gates', and '4. Document Attachments'.
> *File Path*: `usermanual/screenshots/m09_employment_wizard.png`

3. **Step 1: Land Share Selection**:
   - Select the target Land Proposal and Mouza.
   - Enter your verified **Khatian Number** and **Plot Number** from the Share Register (Module 03).
   - If individual share is $\ge 2.0000$ Acres: System marks `Sufficient Individual Landholding (1 Employment Slot Available)`.
   - If individual share is $< 2.0000$ Acres: System prompts: `Acreage below 2.0000 Acres. Please select Nominee Pool Option (BR-10).`

---

### Step 3.2: Nominee Land Pooling ($\ge 2.0000$ Acres BR-10)

When small landowners pool their land:

1. In the sidebar, navigate to **Nomination** > **Nominee Pools**.
2. Click **+ Create New Nominee Pool**.

> 📸 **Screenshot Placeholder**: Nominee Land Pooling Management Screen
> *Visual Description*: Pool creation card showing: Pool Reference ID, Contributing Shareholders table, Individual Contributed Acreages, Live Cumulative Acreage Progress Bar (e.g., '1.6500 / 2.0000 Acres - 82.5%'), and 'Add Shareholder Contribution' button.
> *File Path*: `usermanual/screenshots/m09_pool_threshold_bar.png`

3. **Add Shareholder Contributions**:
   - Add Shareholder A (e.g., Plot #102, Share = `0.8000 Acres`).
   - Add Shareholder B (e.g., Plot #104, Share = `0.7500 Acres`).
   - Add Shareholder C (e.g., Plot #108, Share = `0.5500 Acres`).
4. **Automated Threshold Evaluation**:
   - The system executes database trigger `trg_nominee_pool_progress`:
     $$\text{Total Pooled Acreage} = 0.8000 + 0.7500 + 0.5500 = 2.1000 \text{ Acres}$$
   - Because $2.1000 \ge 2.0000$, the pool status updates from `ACCUMULATING` to **`THRESHOLD_MET`**.
5. All contributing shareholders upload notarized **Affidavits of Relinquishment & Joint Nomination** declaring their consensus choice for the single nominated candidate.
6. Click **Lock Pool & Attach Nominee**.
7. **Direct Navigation & Dossier Rebalance (`/nomination` → `/employment?id=...`)**:
   - Once the pool satisfies the threshold and an employment application is created, COALRR provides seamless bi-directional navigation between the **Nominee Pool Directory** ([`src/shared/components/coalrr/views/NominationView.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/NominationView.tsx)) and the **Internal Employment Verification Console** ([`src/app/employment/page.tsx`](file:///d:/coalrrnextjs/src/app/employment/page.tsx)).
   - In the directory list view, the row highlights the candidate's active state badge and provides a direct **Verify Application** button (`navUrl = '/employment?id=' + appId`).
   - In the **Nominee Pool Detail View** ([`src/modules/employment/components/details/NomineePoolDetailView.tsx`](file:///d:/coalrrnextjs/src/modules/employment/components/details/NomineePoolDetailView.tsx)), clicking **Open M10 Employment Verification Console** transitions the screening committee directly into the candidate's statutory screening dossier with active pool context preserved.

---

### Step 3.3: Nominee Profile & Lifetime 1-Job-per-PAN Check (BR-01)

1. Enter the nominated candidate's particulars:
   - **Full Name**: e.g., *Kumari Anjali Mahato*.
   - **Date of Birth**: e.g., `14-May-2001` (Age: `24 Years`). Must be between 18 and 35 years as per CIL recruitment rules.
   - **Educational Qualification**: Minimum 8th / 10th Class pass certificate.
   - **Permanent Account Number (PAN)**: Enter candidate's 10-character PAN.

> 📸 **Screenshot Placeholder**: Real-time PAN Gate Anti-Fraud Check
> *Visual Description*: Nominee registration card with animated security badge verifying PAN against the national database. Display shows green lock icon with message: 'Zero Prior Employment Detected in CIL / Subsidiaries. PAN Cleared under BR-01.'
> *File Path*: `usermanual/screenshots/m09_pan_gate_check.png`

2. **Automated BR-01 Gate Check**:
   - The platform immediately invokes `CheckApplicationGatesUseCase.ts` (Gate ⑥).
   - If the candidate's PAN appears anywhere in `disbursement.entitlement_ledger` with `delta_type = 'JOB_CONSUMED'`, the wizard displays a blocking red banner: `CRITICAL FRAUD ALERT: PAN ALREADY CONSUMED EMPLOYMENT IN BCCL / 2021. APPLICATION BLOCKED.`
   - If completely clean, the candidate passes Gate ⑥.

---

### Step 3.4: Statutory Nomination Instruments & Physical Wet-Ink Execution Lifecycle

While COALRR digitizes candidate bio-data, land pooling, and quota ledger audits, statutory land loser employment under the **Coal India R&R Policy 2012** and the **Indian Evidence Act 1872** mandates physical, wet-ink signed legal instruments. Nomination deeds, bio-data attestations, and witness affirmations cannot be finalized digitally alone.

To bridge digital intake with statutory physical compliance, the platform provides a rigorous **4-Step Statutory Physical Execution Protocol**, integrated with **In-Wizard Live Document Previews** ([`src/app/citizen/components/NomineeApplicationWizardModal.tsx`](file:///d:/coalrrnextjs/src/app/citizen/components/NomineeApplicationWizardModal.tsx)) and the **Statutory Document Center** ([`src/app/citizen/components/NomineeDocumentCenterModal.tsx`](file:///d:/coalrrnextjs/src/app/citizen/components/NomineeDocumentCenterModal.tsx)).

```mermaid
flowchart TD
    GEN["<b>1. Dynamic Generation (DocxEngine)</b><br>Form-A, Form-V & Form-VI pre-filled from DB"] --> PRINT["<b>2. Legal Bond Paper Printing</b><br>Standard Legal-Size (8.5 × 14 in) Official Layout"]
    PRINT --> WETINK["<b>3. Manual Wet-Ink Execution</b><br>Candidate, Landowners & 2 ECL Employee Witnesses"]
    WETINK --> UPLOAD["<b>4. Scanned Upload & Archiving (≤ 10 MB)</b><br>Digital Dossier Sync in NomineeDocumentCenterModal"]
    UPLOAD --> VERIFY["<b>M10 Verification Console</b><br>Direct Navigation via /employment?id=..."]
```

#### 3.4.1 The 4-Step Statutory Physical Execution Protocol

1. **Step 1 — Dynamic Generation via DocxEngine**:
   - The platform dynamically compiles three statutory instruments using official Word (`.docx`) templates, converting them to high-fidelity PDF documents:
     - **Form-A (Nomination Deed)**: Pre-fills contributing land plots, mouza, individual acreages, and consensual nominee declaration.
     - **Form-V (Nominee Bio-Data)**: Pre-fills all 20 bio-data fields (candidate name, father's/husband's name, PAN, DOB, category, mobile, educational qualifications, identification marks, and Standard A-1 medical fitness affirmation) resolved via [`src/modules/document-engine/application/resolvers/FormVResolver.ts`](file:///d:/coalrrnextjs/src/modules/document-engine/application/resolvers/FormVResolver.ts).
     - **Form-VI (Declarations & Contributing Plots Schedule)**: Pre-fills genealogical lineage, BR-01 lifetime single-job affirmation, BR-02 XOR monetary compensation waiver, and details of contributing land shares resolved via [`src/modules/document-engine/application/resolvers/FormVIResolver.ts`](file:///d:/coalrrnextjs/src/modules/document-engine/application/resolvers/FormVIResolver.ts).

2. **Step 2 — Legal Bond Paper Printing**:
   - Both candidate and personnel clerks can download and print Form-A, Form-V, and Form-VI.
   - All forms must be printed on **standard legal-size bond paper** ($8.5 \times 14$ inches) to maintain statutory formatting geometry, margins, signature blocks, and colliery seal placements.

3. **Step 3 — Manual Wet-Ink Execution**:
   - The printed instruments must be physically signed in wet ink by specific statutory actors:
     - **Form-A**: Signed by the **Candidate Nominee**, all **Contributing Landowner(s)**, and **Two Independent Village Witnesses**.
     - **Form-V**: Signed by the **Candidate Nominee**, with an official passport-size color photograph affixed and **attested across by a Gazetted Officer / Executive Magistrate**, countersigned by the primary landowner.
     - **Form-VI**: Signed by the **Candidate Nominee** affirming BR-01/BR-02 compliance, and physically attested by **Two Permanent ECL Employee Witnesses**, each providing:
       - Full Legal Name
       - ECL UM Number / Employee Code (e.g., `UM-102948`)
       - Official Designation / Cadre (e.g., *Mining Sirdar / Overman / Clerk*)
       - Official Place of Posting / Colliery (e.g., *Sonepur Bazari Colliery*)
       - Wet-ink signatures and official colliery stamps.

4. **Step 4 — Scanned Upload & Archiving**:
   - The executed physical documents are scanned in color ($\ge 300\text{ DPI}$) and uploaded through the **Statutory Document Center** ([`NomineeDocumentCenterModal.tsx`](file:///d:/coalrrnextjs/src/app/citizen/components/NomineeDocumentCenterModal.tsx)).
   - **Upload Invariants**:
     - Maximum file size: $\le 10\text{ MB}$ (`MAX_FILE_SIZE_MB = 10`, `MAX_FILE_SIZE_BYTES = 10485760`).
     - Accepted MIME types: `application/pdf`, `image/jpeg`, `image/png`.
     - Automatic database synchronization: Uploading Form-A automatically patches `claims.nominee_pool.signed_form_a_doc_id` via `/api/claims/nomination-form-a`.
     - Dossier progress indicator dynamically updates completion percentage ($0\% \dots 100\%$).

> 📸 **Screenshot Placeholder**: Statutory Document Center Hub Modal
> *Visual Description*: Modal dialog showing 5 statutory document slots: 'Form-A (Nomination Deed)', 'Form-V (Bio-Data)', 'Form-VI (Declarations & Witnesses)', 'Age Proof', and '₹100 Non-Judicial Affidavit', with file picker dropzones, live upload progress bars, and green checkmark badges for verified uploads.
> *File Path*: `usermanual/screenshots/m09_statutory_document_center.png`

---

#### 3.4.2 In-Wizard Live Document Preview (Step 4 "Review & Submit")

In [`src/app/citizen/components/NomineeApplicationWizardModal.tsx`](file:///d:/coalrrnextjs/src/app/citizen/components/NomineeApplicationWizardModal.tsx), Step 4 provides an end-to-end statutory verification and live preview console before the application is formally registered:

- **Comprehensive Dossier Summary**:
  - Bio-Data summary card reflecting all Form-V entries.
  - Landowner lineage, pooled acreage ($\ge 2.0000\text{ Ac}$), and statutory affirmation badges (Lifetime Single-Job BR-01 and XOR Compensation Waiver BR-02).
  - Permanent ECL Employee Witnesses summary card displaying Witness 1 and Witness 2 names, UM numbers, and colliery postings.
- **Embedded Real-Time PDF Viewer**:
  - Clicking **Preview Form-V (Bio-Data)** or **Preview Form-VI (Declarations)** opens an expandable live preview drawer.
  - Form rendered inside an embedded `<iframe>` querying `/api/employment/documents/download-form-v?pool_id=...&inline=true`.
  - Enables candidate and personnel clerks to inspect the exact generated document layout before downloading.
- **Fullscreen Inspection**:
  - The **Expand Fullscreen** button (`<Maximize2>`) launches the PDF into a full-viewport modal dialog for granular verification of biometric marks, plot schedules, and employee code formatting.
- **Direct Download & Print Controls**:
  - One-click **Download & Print Form-V / Form-VI (PDF)** buttons allow immediate local printing on legal bond paper without interrupting the intake submission flow.

> 📸 **Screenshot Placeholder**: In-Wizard Live PDF Preview Drawer
> *Visual Description*: Step 4 review interface displaying expandable live PDF iframe of Form-VI with colliery employee witness signatures block, download button, fullscreen trigger, and amber warning banner: 'Manual wet-ink signature required: Print and physically sign before uploading scanned copy.'
> *File Path*: `usermanual/screenshots/m09_wizard_live_pdf_preview.png`

---

#### 3.4.3 Direct Navigation & Dossier Rebalance (`/nomination` → `/employment?id=...`)

To streamline administrative workflow between land acquisition cells and colliery personnel departments:

1. When viewing the **Nominee Pool Directory** ([`src/shared/components/coalrr/views/NominationView.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/NominationView.tsx)), pools with submitted applications display the candidate's current workflow badge (e.g., `INTAKE_SUBMITTED`, `VETTING_COMPLETED`, `SCREENING_APPROVED`).
2. Clicking **Verify Application** immediately routes the officer to `/employment?id=${appId}`.
3. The internal **Employment Verification Console** ([`src/app/employment/page.tsx`](file:///d:/coalrrnextjs/src/app/employment/page.tsx)) opens the candidate's complete multi-tier dossier:
   - Cadastral plot schedule and contributing shareholders.
   - Live statutory gate checklist (Gates ① through ⑦).
   - Scanned wet-ink Form-A, Form-V, and Form-VI attachments available for side-by-side scrutiny.
   - Direct controls for scheduling Form-XXIII female counselling or convening the Colliery Screening Committee.

---

### Step 3.5: Area Verification & Government Patta Land Processing (`has_patta_land`)

During the **`AREA_VERIFICATION`** stage, the Area Land Cell scrutinizes the title origin of all plots contributed toward the candidate's pool quota.

#### 3.5.1 Raiyati Land vs Government Patta Land
- **Standard Raiyati (Tenancy) Land**: Freehold land belonging to private citizens. The title is directly surrendered by the raiyat in exchange for employment nomination.
- **Government Patta Land**: State Government vested or gair-majurwa land leased or assigned to landless cultivators on long-term "Patta". When ECL acquires such land:
  1. The State Revenue Authority must annul/cancel the patta and resume the land to ECL.
  2. The patta-holder must execute a formal surrender affidavit before a First-Class Magistrate and enter into a bipartite agreement with ECL under Section 14(1) of the CBA Act 1957.
  3. Formal Forest Clearance (FC Stage I & II) and Environmental Clearance (EC) must be verified.

#### 3.5.2 How the System Detects `has_patta_land` (4-Tier Audit)
The platform evaluates `has_patta_land` automatically across 4 layers:
1. **Nominee Pool Contributed Shares**: Evaluates `claims.share_register` for all active contributions. If `owner_type === 'PATTA_HOLDER'` or contains `'PATTA'`, the contribution originates from patta land.
2. **Plot Schedule Classification**: Inspects `acquisition.plot_schedule_land_type` joining `master.landtype`. If the land type category resolves to `'PATTA'` via `buildLandCategoryMap()`, `has_patta_land` resolves to `true`.
3. **Project Master Scope**: Checks `master.project.approved_patta_area`. If $> 0$, the project contains sanctioned Patta land.
4. **Entity Flag Overrides**: Land Cell officers can explicitly set or override `flag_code = 'has_patta_land'` in `public.entity_flag`.

#### 3.5.3 Conditional Statutory Documents Triggered
When `has_patta_land === true`, the statutory checklist dynamically activates three mandatory instruments:
- **FORM-XVIII (Certificate for Government Patta Land Employment)**: Prepared by the Land Clerk and countersigned by the Colliery Manager, ALDO, and Area GM, certifying that statutory FC/EC clearances are in order and the patta has been annulled by State authorities.
- **FORM-XIX (Affidavit by Patta-Holder)**: Sworn by the patta-holder before a **First-Class Executive Magistrate**, affirming physical possession handover to ECL, absence of boundary or title disputes, and voluntary acceptance of employment nomination in lieu of land.
- **FORM-XX (Agreement with Patta-Holder)**: Formal bipartite agreement executed between the patta-holder and the Area General Manager under Section 14(1) of the CBA Act 1957.

> [!NOTE]
> If `has_patta_land === false` (purely raiyati land), the checklist engine automatically bypasses Forms XVIII, XIX, and XX, allowing standard raiyati applications to proceed directly without artificial blockers.

---

### Step 3.6: Mandatory Female Nominee Counselling (BR-11 / Form-XXIII)

If the nominated candidate is female (`gender = 'F'`), the platform enforces statutory gender protections:

> [!IMPORTANT]
> **Statutory Requirement (BR-11 / Form-XXIII)**:
> Under CIL R&R Policy 2012, female land losers nominated for mining jobs must receive formal counselling by the General Manager regarding underground vs opencast working conditions, welfare provisions, and alternative monetary compensation options before appointment is finalized.

1. Open the nominee application and click the **Form-XXIII Counselling** tab.
2. Click **Schedule Female Counselling Session**.

> 📸 **Screenshot Placeholder**: Form-XXIII Female Nominee Counselling Modal
> *Visual Description*: Formal modal card with options for: Counselling Date, General Manager's Name, Confirmation of Working Hours Explanation, Consent to Mining Shift Duties, and 'Upload Signed Form-XXIII PDF' box.
> *File Path*: `usermanual/screenshots/m09_female_counselling_modal.png`

3. The Area General Manager conducts the personal interview with the candidate and her legal guardians.
4. Record the counselling details:
   - Date and venue of counselling.
   - Candidate choice affirmed: *'Candidate opts for permanent colliery employment in opencast surface/clerical roster.'*
5. Scan and attach the signed physical **Form-XXIII Counselling Certificate**.
6. The AGM clicks **Digitally Endorse Form-XXIII**.
7. The system records the data into `employment.application.female_counselling_data`, clearing Gate ⑤.

---

### Step 3.7: 21-Day Publication Notice Window & Active Workflow Freeze Trigger

To ensure community transparency, identify undisclosed co-sharers, and prevent fraudulent nominations:

1. When the application passes Area Verification and enters `HQ_SCREENING`, the General Manager (L&RE) or authorized HQ Officer navigates to the application console and clicks **Publish in Official 21-Day Provisional Roll**.
2. **Automated Workflow Freeze Trigger**:
   - The platform dispatches `PublishEmploymentApplicationUseCase.ts`.
   - The application advances from `HQ_SCREENING` to **`WEBSITE_PUBLICATION`**.
   - A formal freeze record is inserted into `disbursement.workflow_freeze`:
     ```json
     {
       "freeze_type": "WEBSITE_PUBLICATION",
       "entity_type": "EMPLOYMENT_APP",
       "entity_id": "<application_id>",
       "status": "ACTIVE",
       "start_ts": "<current_epoch>",
       "end_ts": "<current_epoch + (21 * 86400)>",
       "reason": "21-Day Statutory Website Publication Notice"
     }
     ```
   - The provisional candidate roll is published on the official company portal and physical noticeboards.
3. **Objection Handling & Automated Sweep**:
   - During the 21-day window, any public objection is investigated by the Land Cell.
   - The platform runs an automated background cron sweep job (`employmentPublicationSweep.job.ts`).
   - Once the statutory 21 calendar days elapse ($now \ge end\_ts$) and zero unresolved objections exist:
     - The workflow freeze status transitions from `ACTIVE` to `CLEARED`.
     - `application.publication_data.publication_cleared` is set to `true`.
     - Gate ④ unlocks automatically, permitting the application to advance to final appointment.

---

### Step 3.8: Screening Committee Review & Statutory Milestone Recording

#### 3.8.1 The Colliery Screening Committee
1. The **3-Member Colliery Screening Committee** convenes:
   - Member 1: Sub-Area Manager.
   - Member 2: Area Personnel Manager (APM).
   - Member 3: Area Medical Officer.
2. In the **Screening & Fitness** tab, enter the official verification results:
   - **Educational Certificate Verification**: Board / University verification clearance.
   - **Initial Medical Examination (IME)**: Record fitness status (`FIT Category-A` for surface/mining work).
   - **Police Character & Antecedents Verification**: Police Station clearance certificate number.
3. Each committee member clicks **Endorse Screening Finding**.
4. Application status updates to `SCREENING_APPROVED`.

#### 3.8.2 Offline Corporate Sanctions Recorded as Statutory Milestones
Because apex corporate authorities (Director Personnel, CMD, Corporate Board) do not operate interactive software accounts, their statutory approvals are recorded into the dossier via the **Milestones** tab (`manual_milestone` records):

| Milestone Code | Official Milestone Description | Offline Statutory Authority | Required Proof & Attachment |
|:---|:---|:---|:---|
| **`BOARD_RESOLUTION`** | Corporate Board Sanction Order | ECL Corporate Board | Scanned copy of Board Resolution Extract (PDF) |
| **`CMD_SANCTION`** | CMD Executive Sanction Order | Chairman-cum-Managing Director | CMD Approval Note Sheet & Sanction Order Number |
| **`DIRECTOR_PERSONNEL_SANCTION`** | Administrative Sanction for Employment | Director (Personnel) | Director (P) Sanction Order Letter Ref. No. |
| **`SCREENING_COMMITTEE_CLEARANCE`** | HQ 3-Member Screening Committee Clearance | HQ Screening Committee | Minutes of Screening Committee Meeting |
| **`GAZETTE_PUBLICATION`** | 21-Day Statutory Notice Gazette Publication | Central / State Govt Gazette | Gazette Notification Copy / URL Ref |
| **`MEDICAL_FITNESS_CERTIFICATE`** | Colliery Medical Board Fitness (Form-XXII) | Colliery Medical Board | Form-O Medical Fitness Examination Certificate |
| **`POLICE_VERIFICATION_CLEARANCE`** | District Police Verification & Character Clearance | District Superintendent of Police | Police Verification Report & Dispatch Ref. |

---

### Step 3.9: Atomic Job Serial Allocation & Appointment Order (BR-07)

When the Area General Manager executes the final appointment:

1. Open the approved application and click the green button: **Execute Formal Appointment**.

> 📸 **Screenshot Placeholder**: Formal Appointment Order Generation Screen
> *Visual Description*: Executive modal displaying candidate photo, designated colliery pit, employee designation ('Trainee CAT-I / General Mazdoor'), basic pay scale, and 'Generate Appointment Order' button.
> *File Path*: `usermanual/screenshots/m09_appointment_order_view.png`

2. Click **Confirm Appointment & Allocate Serial**.
3. **What happens behind the scenes**:
   - The platform executes stored procedure `employment.appoint_nominee`:
     1. Acquires an exclusive row-level lock (`SELECT ... FOR UPDATE`) on `master.project(proj_cd)` to guarantee sequential numbers without race conditions (**BR-07**).
     2. Generates the permanent serial: `JOB/DAL/2026/0014`.
     3. Inserts a permanent debit into `disbursement.entitlement_ledger` with `delta_type = 'JOB_CONSUMED'`, binding the candidate's PAN for all time (**BR-01**).
     4. Updates the contributing land shares in `claims.share_register` to `STATUS = 'EXHAUSTED_JOB'`.
4. The system renders the official **Appointment Order** in PDF format bearing the official seal and digital signature of the General Manager.
5. The candidate is formally placed on the colliery payroll.

---

## 4. Statutory Acquisition Mode-Wise Employment Policy Manual

Employment entitlements differ across statutory modes:

```mermaid
flowchart LR
    subgraph M1_JOB["<b>Mode 1: CBA Act (CIL 2012 Policy)</b>"]
        M1_NORM["Standard Norm: 1 Job per 2.0000 Acres"]
        M1_POOL["Nominee Pooling Permitted across Mouza"]
        M1_CAT["Appointed as Category-I Daily Rated Mazdoor"]
    end
    
    subgraph M2_JOB["<b>Mode 2: RFCTLARR Act 2013</b>"]
        M2_CHOICE["Section 31(2) & 2nd Sch Statutory Choice:"]
        M2_OPT1["Option A: Job per Family (per CIL rules)"]
        M2_OPT2["Option B: One-Time ₹5,00,000 Cash Package"]
        M2_OPT3["Option C: ₹2,000/Month Annuity for 20 Years"]
    end
    
    subgraph M6_JOB["<b>Mode 6: Direct Purchase</b>"]
        M6_COND["Zero Automatic Statutory Right to Employment"]
        M6_SPEC["Governed strictly by Project-Specific Board Scheme"]
    end
```

### 4.1 Mode 1: CBA Act 1957 Employment Specifics
- **Governing Policy**: CIL R&R Policy 2012.
- **Quota Formula**: 1 employment appointment for every $2.0000$ acres of cultivable/acquired land.
- **Pooling**: Small landowners with $< 2.0000$ acres may pool contiguous or project-associated plots to achieve $\ge 2.0000$ acres.

### 4.2 Mode 2: RFCTLARR Act 2013 Employment Specifics
- **Statutory Mandate (Section 31(2) & Second Schedule Clause 4)**:
  The Collector's Rehabilitation Scheme must offer affected families the statutory choice between:
  1. Employment in the project (where feasible).
  2. One-time lump sum payment of ₹ 5,00,000.
  3. Annuity policy paying not less than ₹ 2,000/month for 20 years indexed to inflation.
- **System Guard**: In Module 09, selecting Option B or C permanently disables the employment nomination wizard for that family.

### 4.3 Mode 6: Direct Purchase Employment Specifics
- **General Rule**: Direct purchase agreements do not confer automatic employment rights; transactions are settled on commercial cash value.
- **Board Exceptions**: If the CIL Board has explicitly sanctioned an employment quota for a specific high-priority mine expansion, the Area Personnel Manager attaches the Board Sanction Docket to activate the nomination wizard.

---

## 5. Field Edge Cases & Statutory Exception Protocols in Land Loser Employment

### Edge Case 9.1: Nominee Initial Medical Examination (IME) Category-A Unfitness
- **Symptom**: Candidate passes all document verification, but the Colliery Medical Board finds the candidate medically unfit (`UNFIT: Color Blindness / Severe Spine Scoliosis / Cardiac Arrhythmia`).
- **Operational Reality**: Underground coal mines require strict Mines Medical Standards (Category-A); employing an unfit candidate violates the Mines Act 1952.
- **COALRR Protocol (Alternate Nominee Substitution)**:
  1. The Medical Board uploads the **Form-O Medical Rejection Certificate**.
  2. Application transitions to `MEDICAL_DISQUALIFIED`.
  3. Under CIL R&R Policy Clause 9.2, the contributing land family does not lose its employment quota due to medical unfitness of the first nominee.
  4. The system activates the **Alternate Nominee Substitution Docket**:
     - The family uploads an affidavit nominating an alternative legal heir (e.g., younger sibling).
     - The new candidate's PAN is verified via BR-01.
     - The new candidate is routed for fresh IME without re-litigating the land pooling threshold.

### Edge Case 9.2: Demise of Nominated Candidate During 21-Day Publication Window
- **Symptom**: Tragically, candidate passes away in a road accident on Day 14 of the statutory 21-day notice period.
- **Legal Reality**: Deceased person cannot be appointed; prior consent affidavits were specific to the deceased.
- **COALRR Protocol**:
  1. Open application and select **Record Candidate Demise**.
  2. Upload Death Certificate.
  3. The pool status reverts from `NOMINEE_ATTACHED` to `THRESHOLD_MET_VACANT`.
  4. Contributing shareholders execute a fresh joint affidavit nominating another candidate.

### Edge Case 9.3: Female Nominee Marriage Outside Acquisition Command Area
- **Symptom**: Unmarried female candidate gets married during screening processing and moves to her husband's residence in an adjoining district. Villagers lodge an objection claiming she is no longer part of the village.
- **Constitutional Protection**: Supreme Court and High Court precedents affirm that marital status does not extinguish a daughter's statutory land loser rights under the Constitution of India.
- **COALRR Protocol**:
  1. The objection is dismissed automatically by the Area Legal Officer under the **Equal Daughter Entitlement Invariant**.
  2. The candidate's name is updated to reflect post-marriage identity (Aadhaar update).
  3. If she affirms willingness to attend colliery shifts, the AGM proceeds with Form-XXIII counselling and appointment.

### Edge Case 9.4: Co-Sharer Hostile Withdrawal of Consent from Locked Pool
- **Symptom**: In a 3-shareholder pool ($0.8 + 0.75 + 0.55 = 2.1000$ acres), Shareholder C gets into a personal dispute with the nominee and submits a stamp paper affidavit revoking consent.
- **Legal Precedent**: A registered consensual pooling agreement once submitted and accepted by the screening committee cannot be unilaterally revoked to extort the nominee.
- **COALRR Protocol**:
  1. If withdrawal occurs **before** screening committee approval: The pool drops below $2.0000$ acres, and status reverts to `ACCUMULATING`; the nominee must bring another contributing shareholder to restore $\ge 2.0000$ acres.
  2. If withdrawal occurs **after** screening committee approval: The revocation is barred by promissory estoppel. The General Manager conducts a conciliation hearing. If Shareholder C insists, their 0.55-acre share is released, and the nominee is granted 60 days to substitute equivalent acreage from another eligible land loser.

### Edge Case 9.5: Suspected Educational Certificate Forgery & Police Verification
- **Symptom**: Nominee submits a Class 8 / Class 10 pass certificate from an unaccredited or non-existent educational board.
- **Legal Consequence**: Forgery is a criminal offence under IPC/BNS and results in immediate dismissal.
- **COALRR Protocol**:
  1. During Screening Committee review, if educational verification fails:
  2. Committee selects: `FAILED_EDUCATIONAL_AUTHENTICATION`.
  3. The application is permanently blocked with status `FRAUD_DISQUALIFIED`.
  4. The candidate's PAN is blacklisted in `audit.blacklisted_identities`.
  5. The Land Acquisition Cell is notified to issue a Show Cause Notice to the family.

---

## 6. Common Errors & Troubleshooting

| Error Code / Message | Root Cause | Practical Resolution Step |
|:---|:---|:---|
| `ERR_BR01_JOB_ALREADY_CONSUMED` | Candidate PAN already has an active employment record in Coal India. | Lifetime invariant BR-01 cannot be bypassed. The family must select an alternative eligible legal heir who has never held a CIL job. |
| `ERR_POOL_THRESHOLD_NOT_MET` | Cumulative acreage in the nominee pool is $< 2.0000$ Acres (e.g., 1.8500 Acres). | Under CIL R&R Policy (BR-10), minimum 2.0000 acres is mandatory. Add another contiguous co-sharer's land share to the pool to reach $\ge 2.0000$ acres. |
| `ERR_FEMALE_COUNSELLING_REQUIRED` | Attempted to approve appointment for a female candidate without Form-XXIII data. | The Area General Manager must conduct the personal counselling session and upload Form-XXIII before proceeding. |
| `ERR_CANDIDATE_UNDERAGE_OR_OVERAGE` | Candidate's age on cutoff date is $< 18$ years or $> 35$ years. | Check date of birth on matriculation certificate. Candidate must meet statutory age limits on the gazette notification date. |
| `ERR_MONETARY_ALREADY_CHOSEN` | Claimant selected monetary compensation in lieu of employment in Module 04/07. | Once monetary compensation is accepted under BR-02, employment rights are permanently exhausted ($Money \oplus Job$). |

---

*Proceed to [Module 10: Resettlement Colony](./M10_Resettlement_Colony.md) to manage township planning and plot allotment.*
