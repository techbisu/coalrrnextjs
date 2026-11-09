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

| Operational Step | Authorized Roles | Required Permission | Menu Navigation Path |
|:---|:---|:---|:---|
| View Employment Register | Personnel Manager, AGM, GM Personnel | `employment.view` | Sidebar > **Employment** (`/employment`) |
| Create Nominee Application | Citizen, Personnel Clerk, Liaison Officer | `employment.apply` | `/employment-wizard` or `/citizen/portal` |
| Create / Manage Nominee Pool | Area Land Officer, Personnel Officer | `employment.pool.manage` | Sidebar > **Nomination** > **Nominee Pools** |
| Conduct Female Counselling | Area General Manager, GM Personnel | `employment.counsel.female` | Candidate Detail > **Form-XXIII Counselling** |
| Screening Committee Approval | Sub-Area Manager, Area Personnel Mgr, AGM | `employment.screening.approve` | Candidate Detail > **Screening Committee** |
| Issue Appointment Order | Area General Manager, Director (Personnel) | `employment.appoint` | Candidate Detail > **Issue Appointment** |

---

## 3. Step-by-Step Operational Instructions

### Step 3.1: Launching the Employment Nomination Wizard

1. Log into COALRR as the **Area Personnel Manager** or via the **Citizen Portal** as an eligible land loser.
2. In the navigation sidebar, click on **Employment Wizard** (`/employment-wizard`).
3. The **Land Loser Employment Application Wizard** opens:

> 📸 **Screenshot Placeholder**: Employment Application Wizard Screen
> *Visual Description*: 4-step wizard interface displaying: '1. Land Share Selection', '2. Nominee Profile & PAN', '3. Statutory Eligibility Gates', and '4. Document Attachments'.
> *File Path*: `usermanual/screenshots/m09_employment_wizard.png`

4. **Step 1: Land Share Selection**:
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

### Step 3.4: Mandatory Female Nominee Counselling (BR-11 / Form-XXIII)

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

### Step 3.5: 21-Day Publication Notice Window (BR-08)

To ensure community transparency and prevent fraudulent nominations:

1. In the Application Detail view, click **Publish in Provisional Employment Roll**.
2. The candidate's name, parentage, mouza, contributing plots, and nomination grounds are published on the official noticeboard.
3. The platform initiates the statutory **21-Day Workflow Freeze**:
   - Any objection received from co-heirs or villagers is investigated by the Land Officer.
   - If zero objections are received when the 21 days expire, the background job `employmentPublicationSweep.job.ts` lifts the freeze, transitioning status to `VETTING_COMPLETED`.

---

### Step 3.6: Screening Committee Review & Medical Examination

1. The **Colliery Screening Committee** convenes:
   - Member 1: Sub-Area Manager.
   - Member 2: Area Personnel Manager (APM).
   - Member 3: Area Medical Officer.
2. In the **Screening & Fitness** tab, enter the official verification results:
   - **Educational Certificate Verification**: Board / University verification clearance.
   - **Initial Medical Examination (IME)**: Record fitness status (`FIT Category-A` for surface/mining work).
   - **Police Character & Antecedents Verification**: Police Station clearance certificate number.
3. Each committee member clicks **Endorse Screening Finding**.
4. Application status updates to `SCREENING_APPROVED`.

---

### Step 3.7: Atomic Job Serial Allocation & Appointment Order (BR-07)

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
