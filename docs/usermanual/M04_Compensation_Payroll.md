# Module 04: Compensation Payroll & Statutory Valuations

Welcome to the operational manual for **Module 04: Compensation Payroll**.

This module governs the mathematical computation, multi-tier vetting, and formal statutory publication of financial compensation awards payable to land losers. It transforms verified cadastral plot shares from **Module 03** into auditable financial payroll lines, strictly applying statutory formulas under the **CBA Act 1957**, **RFCTLARR Act 2013**, and **Direct Purchase** frameworks.

---

## 1. Module Overview & Statutory Invariants

### 1.1 Purpose
Module 04 allows Area Revenue Officers, Valuers, and Area Finance Managers to:
1. Generate statutory **Compensation Payroll Batches** tied to an approved acquisition proposal.
2. Automatically pull verified plot shares from the **Share Register (Module 03)**.
3. Compute **Base Land Compensation** using state-notified Circle / Market Rates and statutory Multiplier Factors ($1.0 \times \dots 2.0 \times$).
4. Input and calculate immovable asset valuations (buildings, wells, standing crops, fruit-bearing and timber trees).
5. Automatically compute statutory **Solatium**:
   - **RFCTLARR Act 2013 (Mode 2)**: Exactly **100% Solatium** on Total Market Value (Land + Assets).
   - **CBA (A&D) Act 1957 (Mode 1)**: Exactly **30% Solatium** on Total Market Value.
   - **Direct Purchase (Mode 6)**: **0% Solatium** (negotiated commercial package).
6. Automatically compute statutory **Escalation (Additional Compensation)** at **12% per annum** on Land Base Value from the preliminary notification date to the date of award.
7. Perform line-by-line custom adjustments (e.g., deducting advance payments or apportioning specific tree valuations).
8. Execute the **4-Eye Anti-Duplication Certificate (BR-03)**, guaranteeing zero double-payments.
9. Formally publish the **Statutory Award Sheet** and allocate permanent legal award numbers (`allocate_award_no()`).

### 1.2 Key Statutory & System Invariants
- **BR-03 (Single Payment per Payroll Line)**: A payroll line cannot be generated or paid twice for the same land entitlement. Unique idempotency keys and cryptographic locks guarantee zero duplicate disbursement.
- **BR-12 (Four-Eyes Dual Financial Control)**: Every financial payroll batch must be independently vetted and digitally signed by both the **Area Revenue Officer (Operational Maker)** and the **Area Finance Manager (Financial Checker)** before award publication.

---

## 2. Prerequisites & User Permissions

| Operational Step | Authorized Roles | Required Permission | Menu Navigation Path |
|:---|:---|:---|:---|
| View Compensation Batches | Revenue Officer, AFM, AGM, GM Finance | `payroll.view` | Sidebar > **Payrolls** (`/payrolls`) |
| Create New Payroll Batch | Area Revenue Officer, Land Officer | `payroll.create` | Sidebar > **Payrolls** > **+ New Batch** (`/payrolls/new`) |
| Edit Valuations & Custom Lines | Area Valuer, Revenue Officer | `payroll.line.edit` | Payroll Batch > **Payee Lines** |
| Run Valuation Calculation Engine | Revenue Officer, Land Officer | `payroll.calculate` | Payroll Batch > **Calculate Awards** |
| Sign 4-Eye Anti-Duplication Cert | Revenue Officer, Colliery Manager, AFM, AGM | `payroll.certify.anti_duplication` | Payroll Batch > **Certificates** |
| Approve & Publish Award | Area Finance Manager, GM Finance, Director | `payroll.award.publish` | Payroll Batch > **Publish Award** |

---

## 3. Step-by-Step Operational Instructions

### Step 3.1: Creating a Compensation Payroll Batch

1. Log into COALRR as the **Area Revenue Officer**.
2. In the left navigation menu, click on **Payrolls**.
3. Click the top-right button: **+ Create Compensation Batch**.

> 📸 **Screenshot Placeholder**: Create Compensation Batch Dialog
> *Visual Description*: Modal dialog with inputs for: Target Land Proposal dropdown, Batch Title, Compensation Type (Land + Immovable Assets), Valuation Cutoff Date, and 'Initialize Batch' button.
> *File Path*: `usermanual/screenshots/m04_create_batch_modal.png`

4. Fill in the batch parameters:
   - **Land Proposal**: Select the published proposal (e.g., `PROP-ECL-SAL-2026-004`).
   - **Batch Reference Name**: Enter descriptive identifier (e.g., *'Alkusha Mouza — Phase 1 Compensation Batch'*).
   - **Acquisition Regime**: Auto-populated from the parent proposal (e.g., `RFCTLARR Act 2013` or `CBA Act 1957`).
   - **Notification Date**: Auto-populated statutory gazette date (e.g., `15-Jan-2025`).
   - **Award Determination Date**: Set current or target award date (e.g., `15-Mar-2026`).
5. Click **Initialize Batch**.
6. The system imports all verified claimants from the **Share Register** for this proposal and creates draft payroll lines with status `DRAFTING`.

---

### Step 3.2: Automated Land Base Rate Calculation

The system calculates base land values using the statutory rate catalog (`master.comp_rate_config`):

$$\text{Base Land Value} = \text{Verified Acreage} \times \text{Circle Rate per Acre} \times \text{Rural Multiplier Factor}$$

1. In the Batch Detail view, open the **Land Valuation Summary** tab.
2. Review the pre-populated base rates:
   - **Class of Land**: e.g., *Danga (Upland)*, *Baad (Lowland)*, *Sali (Paddy)*, or *Bastu (Homestead)*.
   - **Circle Rate per Decimal / Acre**: Derived from the District Sub-Registrar Office (e.g., `₹ 8,50,000 per Acre`).
   - **Multiplier Factor**: Defaults to $1.0\times$ for urban areas, and $1.1\times \dots 2.0\times$ for rural zones depending on distance from urban centers.
3. Click **Recalculate Land Base Values**.

---

### Step 3.3: Adding Immovable Asset Valuations (Structures, Trees, Wells)

For claimants who possess houses, tube-wells, or trees on the acquired plot:

1. Click on the **Payee Lines** tab.
2. Click the **Edit Valuation** icon (pencil) next to a specific payee's name.

> 📸 **Screenshot Placeholder**: Immovable Asset Valuation Modal
> *Visual Description*: Modal showing tabs for 'Structures / Buildings', 'Trees & Forestry', and 'Other Assets (Wells/Ponds)' with unit quantities, PWD schedule rates, depreciation factors, and net asset totals.
> *File Path*: `usermanual/screenshots/m04_asset_valuation_modal.png`

3. **Valuation Section A: Buildings & Structures**:
   - Select Construction Type: `Pucca (R.C.C.)`, `Semi-Pucca (Brick & Tin)`, or `Kutcha (Mud/Thatch)`.
   - Enter Built-up Plinth Area (sq. ft. or sq. meters).
   - PWD Schedule Rate: Auto-populated (e.g., `₹ 1,450 / sq.ft.`).
   - Depreciation: Enter age-based depreciation percentage as certified by PWD / Civil Valuer (e.g., `15%`).
   - Net Structure Valuation is computed.

4. **Valuation Section B: Trees & Forestry**:
   - Select Tree Species (e.g., *Mango, Sal, Teak, Mahua*).
   - Select Maturity Category: `Fruit Bearing` or `Timber`.
   - Enter Count / Girth in inches.
   - Valuation rate is derived from State Forest Department schedule.

5. **Valuation Section C: Water Bodies / Borewells**:
   - Add deep tube-well, dug well, or pond valuation as certified by the State Water Resources Department.

6. Click **Save Asset Valuation**.
7. The payee's line item automatically updates with the combined asset total.

---

### Step 3.4: Applying Statutory Solatium & 12% p.a. Escalation

Once base land and asset values are recorded, click the prominent button: **Compute Statutory Solatium & Escalation**.

The platform executes the statutory financial calculation engine:

```mermaid
flowchart TD
    LV["1. Base Land Value<br>(Acreage × Rate × Multiplier)"] --> TMV["Total Market Value (TMV)<br>(Land + Immovable Assets)"]
    AV["2. Immovable Assets<br>(Houses + Trees + Wells)"] --> TMV
    
    TMV --> SOL["3. Statutory Solatium<br>RFCTLARR: 100% of TMV<br>CBA: 30% of TMV"]
    LV --> ESC["4. Statutory Escalation<br>12% p.a. on Land Base<br>(From Notification to Award Date)"]
    
    TMV --> GAW["<b>Gross Statutory Award</b><br>(TMV + Solatium + Escalation)"]
    SOL --> GAW
    ESC --> GAW
    
    GAW --> DED["5. Statutory Deductions<br>(TDS / Advance Paid)"]
    DED --> NAW["<b>Net Payable Award</b>"]
```

#### Exact Mathematical Formula:
$$\begin{aligned}
\text{Total Market Value (TMV)} &= \text{Base Land Value} + \text{Immovable Asset Value} \\
\text{Solatium} &= \begin{cases} 
1.00 \times \text{TMV} & (\text{RFCTLARR Mode 2}) \\
0.30 \times \text{TMV} & (\text{CBA Mode 1}) \\
0.00 & (\text{Direct Purchase Mode 6})
\end{cases} \\
\text{Escalation (12\% p.a.)} &= \text{Base Land Value} \times 0.12 \times \frac{\text{Days between Notification \& Award Date}}{365.25} \\
\text{Gross Statutory Award} &= \text{TMV} + \text{Solatium} + \text{Escalation} \\
\text{Net Payable Award} &= \text{Gross Statutory Award} - \text{TDS (if applicable)} - \text{Prior Advances}
\end{aligned}$$

> 📸 **Screenshot Placeholder**: Compensation Payroll Calculation Matrix
> *Visual Description*: Grid showing detailed columns for each payee: Claimant Name, Share Acreage, Land Value, Asset Value, Solatium (100%/30%), Escalation (12%), Gross Award, TDS, and Net Payable INR.
> *File Path*: `usermanual/screenshots/m04_payroll_calculation_matrix.png`

---

### Step 3.5: Custom Payee Line Editing & Audit Trail

If a specific claimant has special statutory adjustments (e.g., an interim ex-gratia advance was previously paid by bank cheque):

1. Click on the payee row in the grid.
2. Click **Add Adjustment Line**.
3. Select Adjustment Type: `Prior Advance Deduction`, `Legal Fee Recovery`, or `Special Ex-Gratia`.
4. Enter the amount (e.g., `- ₹ 50,000`).
5. Enter the mandatory statutory reference order number and justification.
6. Click **Apply Adjustment**.
7. *Behind the scenes*: The adjustment is logged in `audit.payroll_line_modifications` with user ID, timestamp, and before/after values.

---

### Step 3.6: Executing the 4-Eye Anti-Duplication Certificate (BR-03)

To ensure zero duplicate payments across collieries and subsidiaries:

1. In the Batch Detail view, navigate to the **Certificates & Endorsements** tab.
2. Select **4-Eye Anti-Duplication Certificate**.

> 📸 **Screenshot Placeholder**: 4-Eye Anti-Duplication Digital Signing Ceremony
> *Visual Description*: Quad-signature card showing signature blocks for: 1. Colliery Surveyor, 2. Colliery Manager, 3. Area Revenue Officer, and 4. Area Finance Manager, each with 'Digitally Sign' button and status indicator.
> *File Path*: `usermanual/screenshots/m04_four_eye_cert_modal.png`

3. The system automatically runs an internal verification query against the central **Disbursement Entitlement Ledger**:
   - Checks if any plot schedule in this batch has already been disbursed.
   - Checks if any claimant has duplicate active payment lines.
4. If clean: Green message displays: `No Prior Disbursement Detected. Idempotency Keys Verified.`
5. Each authorized officer reviews the statement and clicks **Digitally Sign Certificate**:
   - Signature 1: **Colliery Surveyor** (Affirms cadastral boundary correctness).
   - Signature 2: **Colliery Manager** (Affirms on-ground physical possession necessity).
   - Signature 3: **Area Revenue Officer** (Affirms title and shareholding legitimacy).
   - Signature 4: **Area Finance Manager** (Affirms financial arithmetic and budget provision).
6. Once all 4 signatures are affixed, the certificate seals with a tamper-evident cryptographic hash.

---

### Step 3.7: Formal Award Publication & Number Allocation

1. The **Area Finance Manager (AFM)** reviews the finalized payroll batch.
2. Click the prominent green button: **Approve & Publish Statutory Award**.
3. In the confirmation dialog, enter your authorization PIN.
4. Click **Confirm Award Publication**.
5. *Behind the scenes*:
   - The system calls `employment.allocate_award_no()` to assign sequential statutory award numbers (e.g., `AWD/SAL/2026/00042`).
   - The batch status transitions to `AWARD_PUBLISHED`.
   - Formal statutory **Award Letters (Notice of Award)** are generated in PDF format for every payee, ready to be dispatched to land losers.
   - The batch is now unlocked and immediately visible in **Module 08: Disbursement Ledger** for payment order execution.

---

## 4. Statutory Acquisition Mode-Wise Valuation Manual

Valuation mathematics vary fundamentally across the three statutory acquisition modes:

```mermaid
flowchart LR
    subgraph M1_MATH["<b>Mode 1: CBA Act 1957</b>"]
        M1_BASE["Land Market Value<br>+ PWD Structures<br>+ Forest Trees"] --> M1_SOL["+ 30% Statutory Solatium"]
        M1_SOL --> M1_ESC["+ 12% p.a. Escalation<br>(from Sec 9 Gazette Date)"]
        M1_ESC --> M1_TDS["- TDS under Sec 194LA<br>(if applicable)"]
    end
    
    subgraph M2_MATH["<b>Mode 2: RFCTLARR Act 2013</b>"]
        M2_BASE["Sec 26 Base Land × Multiplier<br>+ PWD Structures<br>+ Forest Trees"] --> M2_SOL["+ 100% Statutory Solatium<br>(Doubles Total Market Value)"]
        M2_SOL --> M2_ESC["+ 12% p.a. Escalation<br>(from Sec 11 Notification Date)"]
        M2_ESC --> M2_TAX["<b>ZERO TDS (100% Tax Exempt<br>under RFCTLARR Sec 96)</b>"]
    end
    
    subgraph M6_MATH["<b>Mode 6: Direct Purchase</b>"]
        M6_BASE["Bilateral Commercial Rate<br>(Agreed Rate per Decimal)"] --> M6_SOL["+ 0% Solatium<br>(Built into Base)"]
        M6_SOL --> M6_ESC["+ 0% Escalation<br>(Lump-Sum Agreed Contract)"]
    end
```

### 4.1 Mode 1: CBA Act 1957 Valuation Specifics
- **Land Valuation**: Assessed by the Competent Authority (CBA) based on the preceding 3-year registered sales transactions or circle rates in the mouza.
- **Solatium**: Fixed by statute at **30%** of Total Market Value (Land + Immovable Assets).
- **Statutory Escalation**: 12% per annum simple interest on Base Land Value calculated strictly from the **Section 9 Gazette Notification Date** to the date of the award.
- **TDS Deduction**: Subject to Section 194LA of the Income Tax Act 1961 (10% TDS on compensation exceeding ₹ 2,50,000 for non-agricultural land), unless an exemption certificate under Section 197 is furnished.

### 4.2 Mode 2: RFCTLARR Act 2013 Valuation Specifics
- **Land Valuation**: Section 26 mandates selecting the highest of:
  1. Market value specified in the Indian Stamp Act circle rates.
  2. Average sale price of the top 50% highest value transactions in the village over the preceding 3 years.
  3. Consented amount in similar acquisitions.
- **Rural Multiplier Factor**: Applied directly to the land base:
  $$\text{Multiplier} = 1.0 + \left(\frac{\text{Distance from Urban Boundary in KM}}{10}\right) \quad (\text{min } 1.0, \text{ max } 2.0)$$
- **Solatium**: Section 30 mandates **100% Solatium** on Total Market Value ($1.00 \times \text{TMV}$).
- **Escalation**: Section 26(2) mandates **12% per annum** on Base Land Value calculated from the **Section 19 Preliminary Notification Date** to the date of award.
- **Complete Tax Exemption**: Under Section 96 of the RFCTLARR Act 2013, **no income tax or TDS is deductible** on any compensation award or agreement, as affirmed in CBDT Circular No. 36/2016. The system forces TDS deduction to ₹0.00.

### 4.3 Mode 6: Direct Purchase Valuation Specifics
- **Consideration**: Single negotiated lump-sum rate per acre or decimal agreed between the landowner and the Area Purchase Committee.
- **Solatium & Escalation**: Explicitly set to **0.00%**, as all statutory compensation components are consolidated into the negotiated commercial rate.

---

## 5. Field Edge Cases & Statutory Exception Protocols in Payroll

### Edge Case 4.1: Statutory Income Tax TDS Exemption (RFCTLARR Sec 96 vs CBA Sec 194LA)
- **Symptom**: An Area Accountant mistakenly enters a 10% TDS deduction on a ₹ 50,00,000 award issued under RFCTLARR Mode 2, deducting ₹ 5,00,000 and prompting an aggrieved landowner legal notice.
- **Statutory Protection**: Section 96 RFCTLARR Act 2013 and Supreme Court judgments explicitly prohibit tax deduction on RFCTLARR awards.
- **COALRR Protocol**:
  1. The platform's calculation engine automatically binds the TDS rule to the proposal's acquisition regime.
  2. If regime is `RFCTLARR Act 2013 (Mode 2)`: The TDS input field is permanently locked to ₹0.00 with the badge: `Tax Exempt under Section 96 RFCTLARR`.
  3. If regime is `CBA Act 1957 (Mode 1)`: The system prompts for the PAN. If valid agricultural land is certified by the Revenue Officer, TDS is waived; if commercial/industrial, 10% TDS is auto-calculated with Form-16A generation.

### Edge Case 4.2: High-Value Commercial Timber vs Horticulture Tree Disputes
- **Symptom**: A claimant's 2-acre plot contains 150 mature Teak and Mahogany trees. The Divisional Forest Officer (DFO) values them at ₹ 35,00,000 based on timber volume, but the farmer demands ₹ 70,00,000 claiming future 20-year seed and fruit harvests.
- **Statutory Conflict**: Over-valuation results in CAG audit queries; under-valuation results in High Court stay on mine entry.
- **COALRR Protocol**:
  1. Open the Payee Valuation Modal > **Trees & Forestry**.
  2. The system enforces **Institutional DFO Schedule Valuation**: Valuation requires uploading the signed DFO Valuation Assessment Slip with stamp.
  3. If the farmer disputes the valuation, the officer clicks **Trigger Joint Forestry Re-enumeration**.
  4. A joint field team (DFO Range Officer + Colliery Surveyor + Claimant) re-measures girth and height. The finalized joint certificate is attached, locking the timber valuation against further administrative tampering.

### Edge Case 4.3: Post-Freeze Unauthorized Brick Kilns & Structures (BR-17)
- **Symptom**: In Mouza Alkusha, satellite imagery captured on the Section 9/11 notification date showed vacant agricultural land. During the valuation survey, a fully operational brick kiln and 12 tin sheds are found erected on the plot.
- **Statutory Invariant (BR-17)**: Structures erected after statutory freeze dates are disqualified from public compensation.
- **COALRR Protocol**:
  1. The surveyor uploads ground coordinates of the brick kiln.
  2. The platform's in-memory ray-casting engine compares coordinates against `master.satellite_freeze`.
  3. System flags a red violation: `BR-17 FRAUD ALERT: Structure Erected Post-Statutory Freeze Date (Delta Detected: +12 Buildings)`.
  4. The valuation engine automatically excises the brick kiln and tin sheds from the payee line, restricting compensation to the bare land value.
  5. An eviction intimation is automatically generated for the Sub-Divisional Magistrate (SDM).

### Edge Case 4.4: Negative Net Award (Excessive Bank Debt / Court Decrees)
- **Symptom**: A landowner is entitled to a gross compensation of ₹ 6,00,000. However, the State Cooperative Bank has attached a debt lien of ₹ 7,50,000 against the land.
- **Mathematical Paradox**: Gross Award (₹ 6,00,000) - Bank Lien (₹ 7,50,000) = Net Award (-₹ 1,50,000). A negative payment cannot be executed.
- **COALRR Protocol**:
  1. The system enforces the **Zero Floor Invariant**: Net Payable cannot drop below ₹0.00.
  2. The system caps the Bank Lien deduction at 100% of the available award:
     $$\text{Bank Remittance} = \text{₹ 6,00,000}, \quad \text{Landowner Net Award} = \text{₹ 0.00}$$
  3. The system generates an official **Partial Debt Discharge Certificate** notifying the Bank that the entire compensation has been surrendered to the loan, leaving remaining recovery to civil proceedings.

### Edge Case 4.5: Absentee / Untraceable Landlord Escrow Deposit
- **Symptom**: Out of 4 co-owners of Khatian #22, one co-owner migrated overseas 25 years ago, has no reachable relatives, and cannot be traced to provide bank details.
- **Operational Need**: The other 3 co-owners must receive their money, and coal mining must proceed without leaving unvested land.
- **COALRR Protocol**:
  1. In the payee line, select Payee Status: `ABSENTEE_UNTRACEABLE_CO_SHARER`.
  2. The system isolates the absentee share (e.g., $25.0000\% = \text{₹ 4,50,000}$).
  3. Under Section 77 RFCTLARR / Section 14 CBA Act, the system transfers the absentee share into the **District Collector / Land Acquisition Judge Escrow Account**.
  4. The 3 present co-owners are paid their respective 75% shares immediately under **BR-05 (Per-Payee Convergence Isolation)**.

---

## 6. Common Errors & Troubleshooting

| Error Code / Message | Root Cause | Practical Resolution Step |
|:---|:---|:---|
| `ERR_DOUBLE_PAYMENT_DETECTED` | A plot schedule or claimant in this batch has already received payment in another payroll batch (BR-03). | Open the Anti-Duplication audit tab. Locate the flagged plot number. Remove that specific plot or payee line from this batch. |
| `ERR_SOLATIUM_PERCENTAGE_MISMATCH` | Solatium rate does not match the statutory regime (e.g., 30% applied to an RFCTLARR proposal). | Verify the parent proposal's acquisition regime. RFCTLARR strictly requires 100%; CBA strictly requires 30%. Click 'Recalculate Awards' to auto-align. |
| `ERR_INCOMPLETE_FOUR_EYES` | AFM attempted to publish the award before all 4 officers signed the certificate. | Notify the pending officers (Surveyor, Colliery Manager, or Revenue Officer) to log in and sign their respective certificate blocks. |
| `ERR_NEGATIVE_NET_AWARD` | Deductions or prior advances exceed the gross compensation amount. | Open the custom adjustment view for the payee. Correct the deduction figure so that net payable is $\ge 0$. |
| `ERR_INVALID_TDS_ON_RFCTLARR` | User attempted to enter a manual TDS percentage on an RFCTLARR batch. | Under Section 96 of RFCTLARR Act 2013, TDS is statutorily barred. Remove the manual TDS entry. |

---

*Proceed to [Module 05: Physical Possession](./M05_Physical_Possession.md) to manage ground boundary demarcation and Form-IV handover.*
