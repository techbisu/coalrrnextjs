# Module 07: Rehabilitation & Resettlement (R&R) Asset Payroll

Welcome to the operational manual for **Module 07: R&R Asset Payroll**.

This module calculates, verifies, and publishes statutory Rehabilitation and Resettlement (R&R) cash entitlement awards payable to Project Affected Families (PAFs). It materializes data directly from verified and locked census records (**Module 06**), computing mandatory statutory allowances under the **Coal India Limited (CIL) R&R Policy 2012** and the **Second Schedule of the RFCTLARR Act 2013**.

---

## 1. Module Overview & Statutory Invariants

### 1.1 Purpose
Module 07 enables Area R&R Officers, Area Finance Managers, and General Managers to:
1. Create statutory **R&R Payroll Batches** anchored to an acquisition proposal.
2. Materialize only verified, locked PAF records (`paf.paf_family.status = 'LOCKED'`) under **BR-18**.
3. Compute mandatory statutory cash packages:
   - **Subsistence Allowance**: Monthly subsistence support for 12 months (e.g., ₹ 3,000/month or statutory equivalent).
   - **Shifting / Transportation Allowance**: Lump-sum grant for transporting household belongings and livestock (e.g., ₹ 50,000).
   - **House Construction Grant**: Cash package in lieu of colony house plot (e.g., ₹ 1,50,000 to ₹ 3,00,000) for displaced families choosing cash.
   - **Cattle Shed / Petty Shop Assistance**: Grant for displaced livestock owners, rural artisans, or shopkeepers (e.g., ₹ 25,000).
   - **Resettlement One-Time Grant**: Additional financial rehabilitation assistance for affected families.
4. Calculate additional **Vulnerability Assistance Grants** for Scheduled Caste (SC), Scheduled Tribe (ST), Differently Abled (PwD), and Widow-headed households.
5. Provide line-by-line custom adjustments with mandatory audit reasons.
6. Conduct 8-stage multi-tier review (**Unit $\to$ Area $\to$ HQ $\to$ Director Personnel $\to$ CMD**) and formally publish the **R&R Statutory Award**.

### 1.2 Key Statutory & System Invariants
- **BR-18 (PAF Census Lock Mandatory Prerequisite)**: R&R payroll batches strictly reject any PAF family whose census status is `DRAFT` or `PENDING`. Only records with finalized `paf.paf_card` records are materialized.
- **BR-46 (Entitlement Partition by Displacement)**: Displaced PAFs (`is_displaced = true`) are entitled to both relocation grants (shifting + house building) and subsistence allowances. Affected PAFs (`is_displaced = false`) receive economic rehabilitation and transition grants only.
- **DEC-40 (Multi-Tier R&R Sanction)**: R&R packages involve substantial social policy commitments; hence, final R&R award sanction requires explicit Director (Personnel) consent and CMD sanction.

---

## 2. Prerequisites & User Permissions

| Operational Step | Authorized Roles | Required Permission | Menu Navigation Path |
|:---|:---|:---|:---|
| View R&R Batches | Area R&R Officer, AFM, AGM, GM LRE, Director | `rnr.payroll.view` | Sidebar > **R&R Asset** (`/rnr-asset`) |
| Create R&R Batch | Area R&R Officer, Area Land Officer | `rnr.payroll.create` | Sidebar > **R&R Asset** > **+ New Batch** |
| Materialize Locked PAFs | Area R&R Officer, Welfare Officer | `rnr.payroll.materialize` | R&R Batch > **Materialize PAFs** |
| Edit Custom Grant Adjustments | Area R&R Officer, Area Finance Officer | `rnr.payroll.line.edit` | R&R Batch > **Entitlement Lines** |
| Forward to Area / HQ | Area R&R Officer, AGM, GM LRE | `rnr.payroll.forward` | R&R Batch Sticky Dock > **Forward** |
| Director Consent & CMD Sanction | Director (Personnel), CMD | `rnr.payroll.sanction` | R&R Batch > **Executive Sanction** |
| Publish R&R Award | Area Finance Manager, CMD, Admin | `rnr.payroll.publish` | R&R Batch > **Publish Award** |

---

## 3. Step-by-Step Operational Instructions

### Step 3.1: Creating an R&R Payroll Batch

1. Log into COALRR with your **Area R&R Officer** credentials.
2. In the left navigation menu, click on **R&R Asset** (`/rnr-asset`).
3. Click the top-right button: **+ Create R&R Payroll Batch**.

> 📸 **Screenshot Placeholder**: Create R&R Payroll Batch Screen
> *Visual Description*: Modal dialog with inputs for: Associated Land Proposal dropdown, R&R Batch Name, Governing R&R Policy (CIL 2012 / RFCTLARR 2013), and 'Initialize Batch' button.
> *File Path*: `usermanual/screenshots/m07_create_rnr_batch.png`

4. Fill in the batch parameters:
   - **Associated Proposal**: Select the land proposal (e.g., `PROP-ECL-SAL-2026-004`).
   - **Batch Reference Title**: Enter descriptive name (e.g., *'Alkusha Village Displaced Families R&R Package — Batch 01'*).
   - **Policy Framework**: Select `CIL Rehabilitation & Resettlement Policy 2012` or `RFCTLARR Act 2013 (2nd Schedule)`.
   - **Valuation Cutoff Date**: Set the official cutoff date.
5. Click **Initialize R&R Batch**.
6. The batch enters state `DRAFTING`.

---

### Step 3.2: Materializing Locked PAF Records (BR-18)

Instead of manually typing family names, the system materializes eligible families directly from Module 06:

1. Open the created batch and click the **PAF Materialization** tab.
2. Click the prominent button: **Materialize Eligible Locked PAFs**.

> 📸 **Screenshot Placeholder**: PAF Materialization & Eligibility Filter Modal
> *Visual Description*: Modal showing summary of available PAF records in the Mouza. Metrics cards display: 'Total Locked Families: 45', 'Displaced Families: 28', 'Affected Families: 17', and 'Materialize All Locked PAFs' button.
> *File Path*: `usermanual/screenshots/m07_materialize_pafs_modal.png`

3. **What happens behind the scenes**:
   - The system executes a query:
     $$\text{SELECT} * \text{FROM paf.paf\_family WHERE proposal\_id = X AND status = 'LOCKED'}$$
   - Any family still in `DRAFT` status is excluded.
   - For every eligible family, a corresponding record is inserted into `rnr.rnr_payroll_line`.
   - The system imports the family's HoF details, verified bank account, displacement flag, and vulnerability tags.

---

### Step 3.3: Automated Calculation of Statutory R&R Grants

Once materialized, click **Compute Statutory Entitlements**:

```mermaid
flowchart TD
    PAF["Locked PAF Record<br>(HoF, Category, Displaced Flag)"] --> CALC["R&R Calculation Engine<br>(CIL Policy 2012 / RFCTLARR Sch II)"]
    
    CALC --> SUB["Subsistence Grant<br>(12 × ₹3,000 = ₹36,000)"]
    CALC --> SHIFT["Shifting Allowance<br>(₹50,000 Lump-sum)"]
    CALC --> HOUSE["House Construction Grant<br>(₹1,50,000 if Cash Chosen)"]
    CALC --> CATTLE["Cattle Shed / Artisan Grant<br>(₹25,000 if eligible)"]
    CALC --> VULN["Vulnerability Assistance<br>(₹50,000 for SC/ST/PwD/Widow)"]
    
    SUB --> TOTAL["<b>Total Statutory R&R Award (INR)</b>"]
    SHIFT --> TOTAL
    HOUSE --> TOTAL
    CATTLE --> TOTAL
    VULN --> TOTAL
```

#### Detailed Breakdown of Grants:
1. **Subsistence Allowance (Clause 5.1 CIL R&R Policy)**:
   - Granted to displaced families to cover temporary livelihood disruption:
     $$\text{Subsistence} = 12 \text{ Months} \times \text{₹ 3,000/month} = \text{₹ 36,000}$$
2. **Transportation / Shifting Allowance**:
   - One-time lump-sum grant of **₹ 50,000** for moving personal effects, building scrap, and domestic animals.
3. **House Construction Grant (In Lieu of Colony Plot)**:
   - If the family chooses cash instead of a physical plot in the Resettlement Colony:
     $$\text{House Grant} = \text{₹ 1,50,000 to ₹ 3,00,000}$$
4. **Cattle Shed & Petty Shop Grant**:
   - For families maintaining rural dairy cattle or village grocery kiosks: **₹ 25,000**.
5. **Special Vulnerability Grant**:
   - An additional lump-sum grant of **₹ 50,000** automatically added if the family is classified as SC, ST, PwD, or Woman-Headed.

> 📸 **Screenshot Placeholder**: R&R Payroll Calculation Grid
> *Visual Description*: Table listing each PAF with columns: PAF Code, Head Name, Displaced Status, Subsistence (₹), Shifting (₹), House Grant (₹), Cattle Grant (₹), Vulnerability Grant (₹), and Total Grant (₹).
> *File Path*: `usermanual/screenshots/m07_rnr_calculation_grid.png`

---

### Step 3.4: Custom Valuation Adjustments & Audit Justification

If a family has special statutory circumstances (e.g., additional ex-gratia sanctioned by the State Government):

1. Click on the family row in the grid.
2. Click **+ Add Custom Grant Line**.
3. Select Adjustment Type: `Special Ex-Gratia Grant`, `Artisan Tool Kit Assistance`, or `Interim Relief Deduction`.
4. Enter Amount: e.g., `₹ 40,000`.
5. Enter the mandatory statutory sanction order reference and detailed remarks.
6. Click **Save Adjustment**.
7. The adjustment is stamped into `audit.rnr_modifications` with user ID and timestamp.

---

### Step 3.5: Multi-Tier Approval Workflow (Unit $\to$ Board)

Under `rnr.flow.ts`, R&R payroll batches follow a structured 8-state governance flow:

```mermaid
sequenceDiagram
    autonumber
    actor RO as Area R&R Officer
    actor AGM as Area General Manager
    actor HQ as GM (LRE) / GM Finance
    actor Dir as Director (Personnel)
    actor CMD as Chairman & Managing Director

    RO->>AGM: 1. Submit for Area Vetting (Forward)
    AGM->>HQ: 2. Endorse & Forward to HQ
    HQ->>Dir: 3. Legal & Financial Clearance (Forward)
    Dir->>CMD: 4. Director Consent Granted (Forward)
    CMD->>CMD: 5. CMD Sanction & Statutory Award Approval
```

1. **Step 1: Submit for Area Review**:
   - The Area R&R Officer reviews the checklist and clicks **Forward to Area Review**. Status updates to `AREA_VETTING`.
2. **Step 2: Area General Manager Endorsement**:
   - The AGM verifies mouza coverage and clicks **Forward to HQ Vetting**. Status updates to `HQ_VETTING`.
3. **Step 3: Director (Personnel) Consent**:
   - The Director (Personnel) inspects the vulnerability rosters and clicks **Grant Director Consent**. Status updates to `DIRECTOR_CONSENT`.
4. **Step 4: CMD Administrative Sanction**:
   - The Chairman & Managing Director (CMD) clicks **Execute CMD Sanction**. Status updates to `CMD_SANCTION`.
5. **Step 5: Publish Statutory R&R Award**:
   - Click **Publish Final R&R Award**.
   - Status updates to **`RNR_AWARD_APPROVED`**.
   - Official R&R Award Entitlement Letters are generated with cryptographic QR codes for every family.
   - The approved lines are now released into **Module 08: Disbursement Ledger** for immediate bank transfer.

---

## 4. Statutory Acquisition Mode-Wise R&R Grant Architecture

Grant structures and legal ceilings are governed by the statutory regime:

```mermaid
flowchart LR
    subgraph M1_RNR["<b>Mode 1: CBA Act (CIL 2012 Policy)</b>"]
        M1_SUB["Subsistence: ₹3,000/mo × 12 mos"]
        M1_SHI["Shifting: ₹50,000 lump sum"]
        M1_HOU["House Cash: ₹1.50L - ₹3.00L"]
        M1_JOB["One-time cash in lieu of job: ₹5.00L - ₹15.00L"]
    end
    
    subgraph M2_RNR["<b>Mode 2: RFCTLARR (Second Schedule)</b>"]
        M2_SUB["Subsistence: ₹3,000/mo + ₹50,000 for SC/ST"]
        M2_SHI["Transportation: ₹50,000"]
        M2_CAT["Cattle Shed: ₹25,000"]
        M2_RES["Resettlement Allowance: ₹50,000"]
        M2_CPI["Mandatory All-India CPI Indexation"]
    end
    
    subgraph M6_RNR["<b>Mode 6: Direct Purchase</b>"]
        M6_CON["Consolidated Commercial R&R Package"]
        M6_BIK["Agreed via Mutual Bilateral Bikrinama"]
    end
```

### 4.1 Mode 1: CBA Act (CIL R&R Policy 2012)
- **Framework**: Standardized public sector coal mining R&R scheme.
- **Core Package**: Displaced PAFs receive ₹36,000 subsistence allowance, ₹50,000 shifting grant, and choice between a 150-200 sqm colony plot or cash-in-lieu (₹ 1,50,000 to ₹ 3,00,000).
- **Cash in Lieu of Employment**: Families entitled to colliery jobs under CIL rules can opt for a one-time cash lump-sum (e.g., ₹ 5,00,000 to ₹ 15,00,000) under **BR-02 (XOR Entitlement Burn)**.

### 4.2 Mode 2: RFCTLARR Act 2013 (Second Schedule)
- **Statutory Mandate**: Legally binding minimum floors that cannot be reduced by any corporate policy:
  - Subsistence grant: ₹ 3,000/month for 12 months.
  - Special SC/ST grant: Additional lump-sum ₹ 50,000 for Scheduled Caste and Scheduled Tribe displaced families.
  - Cattle shed / petty shop grant: ₹ 25,000.
  - One-time Resettlement Allowance: ₹ 50,000.
  - Consumer Price Index (CPI) Adjustment: Rates index annually to inflation.

### 4.3 Mode 6: Direct Purchase Consolidated Package
- **Negotiated Settlement**: In bilateral purchase, R&R cash assistance is typically factored into the enhanced per-acre commercial rate or paid as a separate lump-sum relocation grant documented in the registered sale deed.

---

## 5. Field Edge Cases & Statutory Exception Protocols in R&R Payroll

### Edge Case 7.1: The Plot-or-Cash Revocation Dilemma
- **Symptom**: In Module 07, a displaced family formally selects Cash-in-Lieu of House Plot (`₹ 2,50,000`) and receives the money. Six months later, during colony construction in Module 10, the family demands allotment of a physical corner plot.
- **Statutory Conflict**: Double-dipping is illegal under CIL policy and CAG audit regulations.
- **COALRR Protocol (DEC-36 / BR-46 Enforcement)**:
  1. The system permanently marks the PAF record as: `ALLOTMENT_CHOICE_CASH_EXHAUSTED`.
  2. When the Town Planner attempts to select this family in Module 10, the system blocks with error: `DEC-36 VIOLATION: PAF Family has already received Cash-in-Lieu of Resettlement Plot (Receipt AWD/RNR/2026/042). Physical Plot Barred.`
  3. If exceptional circumstances exist, the family must refund the ₹ 2,50,000 grant with statutory interest into the colliery account before plot allotment can be unlocked.

### Edge Case 7.2: Scheduled Tribe (ST) 20-Year Customary Occupancy & Forest Rights (FRA)
- **Symptom**: A Santhal tribal family has resided on the fringe of a coal mining block for 25 years. They hold no revenue khatian, but hold a community Forest Rights Act (FRA 2006) recognition slip.
- **Statutory Protection**: Section 41 RFCTLARR Act mandates an additional 25% rehabilitation cash award and 1 acre of alternative agricultural/fuel-fodder land for displaced Scheduled Tribes.
- **COALRR Protocol**:
  1. In the R&R line item, check: `[x] Scheduled Tribe Forest Rights Holder (Section 41 RFCTLARR)`.
  2. The system automatically calculates:
     $$\text{ST Special Rehabilitation Grant} = 1.25 \times \text{Standard R\&R Award}$$
  3. Prompts the Area Land Officer to tag an alternative 1-acre fuel/fodder land parcel from the project's compensatory master pool.

### Edge Case 7.3: Lump-Sum Cash in Lieu of Employment (BR-02 Entitlement Burn)
- **Symptom**: A land loser holding 2.5000 acres does not wish to work in an underground coal mine and formally applies for one-time monetary compensation in lieu of employment (`monetary_in_lieu = true`).
- **Statutory Invariant (BR-02 XOR Invariant)**: Cash and employment are mutually exclusive ($Money \oplus Job$).
- **COALRR Protocol**:
  1. In the R&R grant editor, select: `Cash in Lieu of Employment Package`.
  2. Enter Sanctioned Amount: e.g., `₹ 12,00,000.00`.
  3. Attach the landowner's notarized **Affidavit of Employment Relinquishment**.
  4. Upon disbursement in Module 08, the system marks the land share as `AREA_EXHAUSTED_MONETARY`, irreversibly extinguishing all employment nomination rights for that family.

### Edge Case 7.4: Rural Artisan & Customary Craftsman Livelihood Disruption
- **Symptom**: A village blacksmith (*Kamar*) and a village carpenter (*Chhutar*) whose workshops are demolished lose their specialized rural trade tools and customer base.
- **Statutory Provision**: CIL Policy Clause 8.3 & RFCTLARR Second Schedule mandate specialized artisan toolkit and workshop grants.
- **COALRR Protocol**:
  1. Select Livelihood Category: `RURAL_ARTISAN_CRAFTSMAN`.
  2. Enter Trade Type: `Blacksmith / Carpenter / Potter`.
  3. The system appends a statutory **Artisan Tool Kit Assistance Grant** of ₹ 25,000 + **Livelihood Disruption Transition Allowance** of ₹ 50,000, requiring verification from the Area General Manager.

### Edge Case 7.5: Demise of Head of Family Prior to R&R Grant Release
- **Symptom**: The Head of Family (HoF) dies of natural causes 2 weeks after the R&R payroll batch is drafted, before the award is signed by CMD.
- **Operational Reality**: The bank account of the deceased is frozen; transferring funds will result in bank bounce.
- **COALRR Protocol**:
  1. Open the payee row and click **Subrogate R&R Grant to Surviving Spouse / Elder Heir**.
  2. Enter Death Certificate details.
  3. Upload the family consent affidavit nominating the surviving widow as the new Primary Beneficiary.
  4. The system updates the payee name, DBT bank account, and re-computes vulnerability assistance to include the **Widow Vulnerability Top-up Grant (+₹ 50,000)**.

---

## 6. Common Errors & Troubleshooting

| Error Code / Message | Root Cause | Practical Resolution Step |
|:---|:---|:---|
| `ERR_NO_LOCKED_PAFS_FOUND` | No PAF families in this proposal are currently in `LOCKED` status. | Open **Module 06 (PAF Census)**. Ensure door-to-door surveys, identity checks, and the Census Lock Protocol are completed for the families. |
| `ERR_UNAUTHORIZED_DISPLACEMENT_GRANT` | Shifting allowance was added for an affected family whose residential house was not acquired. | Verify the family's dwelling survey in Module 06. If house is unacquired, uncheck shifting allowance; non-displaced families receive economic rehabilitation only. |
| `ERR_INVALID_BANK_MANDATE` | A materialized family does not have verified bank details attached. | Open the family profile in Module 06. Update and verify the DBT Bank Account Number and IFSC code. |
| `ERR_DIRECTOR_CONSENT_REQUIRED` | AGM attempted to publish the R&R award directly without Director/CMD workflow sanction. | R&R packages must proceed upward through the mandatory workflow spine (`HQ_VETTING` $\to$ `DIRECTOR_CONSENT` $\to$ `CMD_SANCTION`). Forward the batch to HQ. |
| `ERR_PLOT_CASH_DOUBLE_DIP` | Attempted to issue house cash grant for a family already allotted a physical colony plot. | Verify Module 10 records. If plot is already allotted, family is disqualified from cash-in-lieu of house grant. |

---

*Proceed to [Module 08: Disbursement Ledger](./M08_Disbursement_Ledger.md) to execute bank payment orders and the cryptographic ledger.*
