# Module 03: Citizen Claims & Share Register Verification

Welcome to the user operational manual for **Module 03: Citizen Claims & Share Register**.

This module manages the statutory submission, scrutiny, and formal verification of ownership claims submitted by project-affected citizens and land losers. It bridges the public citizen interface with internal revenue scrutiny, ensuring every rupee of compensation is mapped to verified cadastral shares.

---

## 1. Module Overview & Statutory Invariants

### 1.1 Purpose
Module 03 allows Citizens, Unit Land Clerks, and Area Revenue Officers to:
1. Enable land losers to register and submit **Form-I Land Claims** either self-service via the online **Citizen Portal** (`/citizen/portal`) or via assisted counter service at the Colliery Land Cell.
2. Capture and encrypt sensitive personal identifying information (PII) and bank details under **BR-14 (DPDP Act Compliance & AES-256-GCM Encryption)**.
3. Automatically match claimed land parcels against pre-seeded government **Record of Rights (RoR / Khatian)** records.
4. Establish the official **Share Register**, apportioning exact mathematical ownership percentages ($0.0000\% \dots 100.0000\%$) across co-sharers and legal heirs.
5. Publish the statutory **21-Day Public Notice (Form-III)** under **BR-08**, allowing the community to inspect preliminary claims and lodge objections.
6. Facilitate objection hearings, title disputes, and **Tribunal Transformations (BR-13)** when legal disputes prevent direct settlement.

### 1.2 Key Statutory & System Invariants
- **BR-14 (PII Encryption & Deterministic PAN Hash)**: Citizen bank accounts are stored strictly using authenticated AES-256-GCM. PAN cards are stored as deterministic HMAC-SHA256 hashes (`pan_hash`), preventing identity theft while enabling lifetime duplicate checks.
- **BR-08 (Statutory 21-Day Notice Freeze)**: No claim can be finalized into a payment payroll until the 21-day public notice objection window has elapsed.
- **BR-13 (Tribunal Transformation)**: If a land parcel has an active title dispute in court, the claim cannot block coal mining possession; instead, the compensation is routed to the District Legal Tribunal Court Account (`'TribunalDeposited'`).

---

## 2. Prerequisites & User Permissions

| Operational Step | Authorized Roles | Required Permission | Menu Navigation Path |
|:---|:---|:---|:---|
| Citizen Self-Registration & Claim | Affected Citizen / Land Loser | Citizen Role (`citizen.claim.submit`) | Citizen Portal (`/citizen/portal`) |
| Counter Intake / Assisted Claim | Colliery Land Clerk, Surveyor | `claims.counter_intake` | Sidebar > **Claims** > **New Claim** (`/claims/new`) |
| Scrutiny & RoR Reconciliation | Area Revenue Officer, Land Officer | `claims.scrutiny` | Claim Detail > **Scrutiny & Share Register** |
| Manage Proposal Share Register | Revenue Officer, Land Officer, Surveyor | `claims.create`, `claims.edit`, `claims.scrutiny` | Sidebar > **Claims** > **Share Register** (`/claims?tab=share-register`) |
| Issue Form-III Public Notice | Revenue Officer, Area General Manager | `claims.notice.issue` | Sidebar > **Claims** > **Public Notices** |
| Lodge / Resolve Dispute | Grievance Officer, Revenue Officer | `claims.dispute.manage` | Claim Detail > **Objections & Disputes** |
| Finalize Share Register | Area Revenue Officer, Area GM | `claims.share_register.lock` | Claim Detail > **Lock Share Register** |

---

## 3. Step-by-Step Operational Instructions

### Step 3.1: Citizen Onboarding & Mobile Login

A land loser citizen can access their land claim dashboard from home or a Common Service Centre (CSC):

1. Open a browser and navigate to: `https://coalrr.ecl.gov.in/citizen/portal`.
2. The **Citizen Land Portal Welcome Screen** opens:

> 📸 **Screenshot Placeholder**: Citizen Portal Landing & OTP Login
> *Visual Description*: Citizen-friendly card with multi-lingual toggle (English / Hindi / Bengali), Aadhaar/Mobile Number input, 'Send OTP' button, and Helpdesk emergency toll-free number.
> *File Path*: `usermanual/screenshots/m03_citizen_login.png`

3. Enter the citizen's **Registered 10-Digit Mobile Number**.
4. Click **Send OTP**.
5. Enter the 6-digit OTP received via SMS on the mobile phone.
6. Click **Verify & Enter Portal**.
7. The **Citizen Claim Dashboard** appears, listing any existing land proposals active in the citizen's registered village.

---

### Step 3.2: Submitting Form-I (Statutory Land Compensation Claim)

To file a formal claim for compensation or rehabilitation:

1. Click the large action button: **+ Submit New Land Claim (Form-I)**.
2. The multi-step claim submission wizard opens:

> 📸 **Screenshot Placeholder**: Form-I Land Claim Submission Wizard
> *Visual Description*: 4-step wizard interface: 'Step 1: Claimant Profile & PAN', 'Step 2: Land Parcel Details', 'Step 3: Bank Account Verification', and 'Step 4: Document Uploads'.
> *File Path*: `usermanual/screenshots/m03_form_i_wizard.png`

3. **Step 1: Claimant Details**:
   - Enter Full Name as per Aadhaar/PAN.
   - Enter Father's / Husband's Name.
   - Enter Permanent Account Number (PAN). *The system instantly runs an anti-fraud check in the background to ensure this PAN has not already been used for colliery employment under BR-01.*
   - Select Claimant Category: `Individual Owner`, `Joint Heir / Co-Sharer`, or `Power of Attorney Holder`.

4. **Step 2: Land Parcel & Plot Information**:
   - Select District, Block, and Mouza.
   - Select the published **Proposal Reference Number** from the dropdown.
   - Enter the **Khatian Number** (RoR Ledger).
   - Enter the **Plot / Dag Number**.
   - Enter the **Claimed Extent / Share Area** (in Acres, e.g., `0.7500`).
   - Specify whether homestead structures, trees, or wells exist on the parcel.

5. **Step 3: Direct Benefit Transfer (DBT) Bank Account Details**:
   - Enter Bank Account Holder Name (must match claimant name).
   - Enter Bank Account Number and Confirm Account Number.
   - Enter Bank IFSC Code (e.g., `SBIN0001234`).
   - Click **Verify IFSC**. The system instantly queries the master bank directory and displays the Bank Name and Branch (e.g., *State Bank of India, Asansol Main Branch*).

6. **Step 4: Supporting Document Uploads**:
   - Upload scanned PDF/JPEG of **Land Title Deed (Khatian / Parcha)**.
   - Upload scanned copy of **Aadhaar Card** & **PAN Card**.
   - Upload scanned copy of **Bank Passbook / Cancelled Cheque**.
   - If claiming as an heir: Upload **Legal Heir Certificate / Genealogical Tree (Waris Sanad)** issued by the Revenue Inspector / BDO.

7. **Review & Final Submission**:
   - Review the summary confirmation card.
   - Check the declaration box: *'I solemnly affirm that the information provided is true and no prior compensation has been drawn for these plots.'*
   - Click **Submit Form-I Claim**.
   - The system generates an official **Claim Receipt (Acknowledgement Slip)** with an alphanumeric tracking number (e.g., `CLM-2026-SAL-0089`).

---

### Step 3.3: Assisted Intake by Colliery Land Clerk

If a rural land loser visits the Colliery Land Cell with physical paperwork:

1. The Colliery Land Clerk logs into COALRR and navigates to **Claims** > **Assisted Intake**.
2. Click **+ New Counter Claim**.
3. Fill in the exact same Form-I details on behalf of the citizen.
4. Scan and attach physical paper documents directly via USB flatbed scanner or file picker.
5. Print and hand over the stamped physical **Acknowledgement Receipt** to the visiting citizen.

---

### Step 3.4: Internal Scrutiny & Share Register Verification

Once claims are received, the **Area Revenue Officer** conducts cadastral scrutiny:

1. Navigate to **Claims** > **Scrutiny Queue** (`/claims`).
2. Click on a claim marked `PENDING_SCRUTINY`.

> 📸 **Screenshot Placeholder**: Scrutiny & Share Register Matching Screen
> *Visual Description*: Split-screen comparison interface. Left side displays Citizen Submitted Claim data; right side displays Government Record of Rights (RoR) database entries for that Khatian/Plot.
> *File Path*: `usermanual/screenshots/m03_scrutiny_split_view.png`

3. **Verify Title & Shareholding**:
   - Compare the claimed share against the seeded RoR Khatian record.
   - Example: If Khatian 105 lists total plot area as `2.0000 Acres` owned equally by 4 brothers, verify that this claimant's share does not exceed $25.0000\%$ (`0.5000 Acres`).
4. **Approve or Adjust Share Extent**:
   - If accurate, enter the verified share percentage: `25.0000%`.
   - The system recalculates verified acreage to: `0.5000 Acres`.
5. **Select Entitlement Preference**:
   - Select whether the claimant opted for **Statutory Employment Eligibility** or **Cash-in-Lieu of Employment (BR-02)**.
6. Click **Approve Scrutiny & Add to Share Register**.

---

### Step 3.5: Proposal Share Register Management (M3 Statutory Bridge)

The **Proposal Share Register** serves as the statutory and mathematical bridge between Module 02 (Land Acquisition Cadastral Schedule) and Module 03/04 (Citizen Claims & Compensation Disbursement). It establishes a mathematically bounded, auditable ledger of all parcel shareholdings, tying every acquired square meter to confirmed or pending title owners before public gazette notices are issued.

The user interface is implemented in [`src/shared/components/coalrr/claims/ShareRegisterPanel.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/claims/ShareRegisterPanel.tsx) and backed by the REST API route [`src/app/api/claims/share-register/route.ts`](file:///d:/coalrrnextjs/src/app/api/claims/share-register/route.ts) under **DEC-50 (Terminal M2 to M3 Hand-off Gate & Automatic Share Register Lock)**.

```mermaid
flowchart LR
    M2_SCHED["<b>M02 Land Schedule</b><br>Gazetted Cadastral Plots"] --> BRIDGE["<b>Proposal Share Register</b><br>(M3 Statutory Bridge)"]
    BRIDGE --> KPI["<b>5-KPI Scrutiny Metrics</b><br>Registered | Claimed | Confirmed"]
    BRIDGE --> M1["<b>Mode A: Plot → Khatians</b><br>1-Click Multi-Khatian Batch"]
    BRIDGE --> M2["<b>Mode B: Khatian → Plots</b><br>Multi-Parcel Allocation"]
    BRIDGE --> DEPT["<b>Dept Presets</b><br>NHAI / WB_LA / CAMPA"]
    BRIDGE --> LOCK["<b>Lock Register (BR-08)</b><br>DEC-50 Terminal Gate"]
    LOCK --> FORM3["<b>M03 Form-III Notice</b><br>21-Day Statutory Freeze"]
```

#### 3.5.1 The 5-KPI Title & Claim Metrics Dashboard

At the top of the Proposal Share Register console, five real-time Key Performance Indicators (KPIs) provide executive oversight of cadastral title distribution across the acquisition proposal:

| Metric Card | State Field | Operational & Statutory Significance |
|:---|:---|:---|
| **Registered Plots** | `kpi.totalPlots` | Total number of cadastral land schedule parcels gazetted and scheduled under the selected acquisition proposal. |
| **Total Share Entries** | `kpi.totalShares` / `kpi.totalAcres` | Cumulative count of mapped khatian shareholding rows and aggregate registered acreage (e.g. `142 Shares • 48.7500 Ac`). |
| **Active Claimed** | `kpi.claimedShares` | Cadastral shares linked to citizen claims currently undergoing the statutory 21-day public notice objection window (BR-08). |
| **Confirmed Title** | `kpi.confirmedShares` | Statutorily cleared, objection-free, or locked titles ready for award determination and compensation disbursement under BR-08 and DEC-50. |
| **Unclaimed Shares** | `kpi.unclaimedShares` | Registered land shares where no citizen claim or assisted intake has yet been filed, highlighting parcels requiring village field-camp outreach. |

> [!NOTE]
> For proposals involving Government Transfer (`ACQ_MODE_ID = 4`) or Forest Land Diversion (`ACQ_MODE_ID = 6`), the dashboard additionally reports **Auto-Claimed Shares** (`kpi.autoClaimedShares`), representing statutory public landholdings pre-cleared for departmental inter-crediting.

> 📸 **Screenshot Placeholder**: Proposal Share Register Header & 5-KPI Metrics Dashboard
> *Visual Description*: Share register console header displaying proposal selector dropdown, search bar, status filter tabs (`ALL`, `UNCLAIMED`, `CLAIMED`, `CONFIRMED`, `LOCKED`), and five KPI summary cards with active badges and color-coded title distribution counters.
> *File Path*: `usermanual/screenshots/m03_share_register_kpi_dashboard.png`

---

#### 3.5.2 Land Parcel & RoR Reference Card

When an officer initiates a new share entry or selects a plot from the proposal schedule, the console dynamically renders the **Plot Reference — RoR Schedule Details Card**:

- **Plot Type Badge**: Rendered dynamically via [`getPlotTypeLabel()`](file:///d:/coalrrnextjs/src/shared/utils/plot.utils.ts) (e.g., `LR` for Land Reforms, `RS` for Revisional Settlement, or `CS` for Cadastral Survey).
- **Standardized Plot Number**: Formatted via [`getDisplayPlotNo()`](file:///d:/coalrrnextjs/src/shared/utils/plot.utils.ts), accounting for state and mouza LGD codes.
- **Bata / Sub-Plot Number**: Displays the cadastral bata fraction (e.g., `124/859`) or `—` if undivided.
- **Mouza Name**: Cadastral revenue village associated with the parcel.
- **Total Area**: Gazetted plot boundary acreage (e.g., `2.5000 Ac`).
- **Already Allocated Area**: Running sum of acreage already assigned to saved khatian shares.
- **Remaining Area & Dynamic Visual Balance**: Real-time remaining unallocated area rendered with dynamic color-coding:
  - 🟢 **Green** (`border-emerald-300/30 bg-emerald-50/30`): Ample remaining unallocated capacity.
  - 🟡 **Amber** (`border-amber-300/50 bg-amber-50/40`): Nearly full (unallocated balance $< 0.1000\text{ Ac}$).
  - 🔴 **Red** (`border-red-300/50 bg-red-50/40`): Fully allocated ($0.0000\text{ Ac}$ remaining; displays `(Fully Allocated)` and disables further additions).
- **Possession Status Indicator**: Highlights `[Possession Taken]` (`poss_status === 'TAKEN'`) in vibrant emerald or displays `PENDING`.

---

#### 3.5.3 Mode A: 1 Plot → Multiple Khatians in 1 Click (`plot_to_khatians` Mode)

In many rural revenue settings, a single large cadastral plot is partitioned among multiple co-sharers across several khatian records. The `plot_to_khatians` mode enables instantaneous multi-khatian apportionment:

1. Click **+ Register Share Entry** and ensure **1 Plot → Multiple Khatians** is selected.
2. Select the target plot from the **Land Parcel & RoR Schedule Reference** dropdown.
3. The **Multi-Khatian Row Editor** initializes with entry rows. For each co-sharer, configure:
   - **Khatian Type**: Select `LR`, `RS`, or `CS` (automatically defaults to the plot's native land record type).
   - **Khatian Number**: Enter the RoR ledger number (e.g., `104/1`).
   - **Share Area (Acres)**: Enter the fractional acreage (e.g., `0.7500 Ac`).
   - **Owner Type**: Choose from:
     - `CITIZEN`: Private land loser (prompts for Full Name and optional 10-character PAN).
     - `PATTA_HOLDER`: Forest Rights Act (FRA) or tribal patta beneficiary.
     - `GOVT_DEPARTMENT`: Central or State Government department (triggers Department Preset menu).
     - `FOREST_DEPARTMENT`: State Forest Department or CAMPA authority.
4. Click **+ Add Khatian Entry** to add further co-sharers.
5. **Real-Time Mathematical Balance Calculation**:
   The panel evaluates running totals on every keystroke:
   $$\text{Batch Total} = \sum_{i=1}^{n} \text{Share Area}_i$$
   $$\text{Remaining Balance} = \text{Plot Total Area} - \text{Already Allocated Area} - \text{Batch Total}$$
   - If $\text{Batch Total} > (\text{Plot Total Area} - \text{Already Allocated Area})$, an alert banner warns:
     `Total allocated area (X.XXXX Ac) exceeds remaining plot area` and the **Register All Khatian Entries** button is automatically disabled.
6. Click **Register All Khatian Entries (Atomic Batch Save)**:
   - Dispatches a single atomic mutation payload to `POST /api/claims/share-register` with `action: 'add_batch'`.
   - All rows are validated and committed in a single database transaction, preventing orphan records or partial allocations.

> 📸 **Screenshot Placeholder**: 1 Plot → Multiple Khatians Batch Row Editor
> *Visual Description*: Multi-row dynamic table showing 3 co-sharer rows with Khatian Type dropdowns, Khatian numbers, acreage inputs, owner details, and a dynamic green running balance footer displaying 'Batch Total: 1.5000 Ac | Remaining: 0.5000 Ac'.
> *File Path*: `usermanual/screenshots/m03_plot_to_khatians_editor.png`

---

#### 3.5.4 Mode B: 1 Khatian → Multiple Plots in 1 Click (`khatian_to_plots` Mode)

When an individual landowner, corporate entity, or public department holds an undivided khatian spanning across multiple land parcels:

1. Toggle to **1 Khatian → Multiple Plots**.
2. Define the **Khatian & Owner Header**:
   - Set Khatian Type (`LR`, `RS`, `CS`), Khatian Number, Owner Type, and Owner Name / PAN.
3. In the **Plot Allocations Table**, map the khatian across multiple parcels:
   - Row 1: Select Plot #101, enter Share Area = `0.5000 Ac`.
   - Row 2: Select Plot #105, enter Share Area = `0.8500 Ac`.
   - Row 3: Select Plot #112, enter Share Area = `0.6500 Ac`.
4. Click **Register Across All Plots**:
   - The platform verifies that each parcel has adequate unallocated capacity.
   - Atomic batch requests are dispatched per plot, instantly establishing cross-parcel ownership linkages in the share register.

---

#### 3.5.5 Government & Forest Department Auto-Population

To prevent typographical errors and eliminate phantom department names, the system includes pre-configured statutory department registries:

1. In any khatian row, select **Owner Type** as `GOVT_DEPARTMENT` or `FOREST_DEPARTMENT`.
2. The **Department Preset** dropdown displays canonical statutory presets:
   - **Government Departments**:
     - `STATE_LA_WB`: State Land Acquisition Authority
     - `NHAI`: National Highway Authority of India
     - `STATE_PWD`: Public Works Department
     - `STATE_IRRI`: State Irrigation & Waterways Dept
     - `STATE_REVENUE`: State Revenue & Land Reforms Dept
     - `MUNICIPAL_CORP`: Asansol / Durgapur Municipal Corporation
     - `RAILWAYS`: Eastern Railway / Indian Railways
     - `WBSEDCL`: West Bengal State Electricity Distribution Co.
     - `OTHER_GOVT`: Custom Government Entity (permits manual name input)
   - **Forest Authorities**:
     - `CAMPA_WB`: West Bengal Forest Department (CAMPA)
     - `STATE_FOREST`: State Directorate of Forests
     - `RESERVED_FOREST`: Reserved Forest Authority
     - `PROTECTED_FOREST`: Protected Forest Division
     - `WILDLIFE_SANCTUARY`: Wildlife Sanctuary Division
3. **Automated Synchronization**:
   - Selecting a preset automatically populates the official legal entity name (e.g., *National Highway Authority of India (NHAI)*) and locks the statutory `dept_code` (e.g., `NHAI`).
   - The share is automatically categorized for inter-departmental book transfer rather than private cash compensation.

---

#### 3.5.6 Locking the Proposal Share Register (BR-08 / DEC-50 Gate)

Once all scheduled plots are fully apportioned across khatians:

1. The Area Revenue Officer reviews the complete register.
2. Click the action button: **Lock Proposal Share Register**.
3. The platform invokes `lockShareRegisterUseCase.ts`:
   - Validates that zero unallocated surpluses or unmapped overlaps exist across scheduled parcels.
   - Sets `register_locked_ts = Date.now()` across all share records for this proposal.
   - Locks the share register against further manual edits (`isLocked = true`).
   - Unlocks the proposal for **Form-III Public Notice Generation** (Step 3.6).

---

### Step 3.6: Publishing the 21-Day Public Notice (Form-III)

Under statutory land acquisition rules (BR-08), preliminary share determinations must be published for public scrutiny:

1. Navigate to **Claims** > **Public Notices**.
2. Click **+ Generate Form-III Notice**.
3. Select the target Land Proposal and Mouza.
4. Click **Compile Draft Notice**.
5. The system generates **Form-III: Public Notice of Land Shares & Preliminary Awards**, listing all claimants, plot numbers, shares, and proposed compensation values.
6. Click **Publish 21-Day Notice**.

> 📸 **Screenshot Placeholder**: 21-Day Public Notice Publication Screen
> *Visual Description*: Published Form-III document view displaying statutory countdown timer: 'Objection Window Closes in: 20 Days, 14 Hours', along with the list of included claimants and plots.
> *File Path*: `usermanual/screenshots/m03_public_notice_timer.png`

7. *Behind the scenes*:
   - The proposal enters `STATUTORY_FREEZE` state.
   - A public copy is automatically made visible on the Citizen Portal noticeboard.
   - Physical copies are printed for display at the Gram Panchayat and Colliery Notice Boards.

---

### Step 3.7: Managing Objections & Tribunal Transformations (BR-13)

If an objection is submitted during the 21-day window (e.g., family inheritance dispute):

1. Navigate to the **Objections** tab under the relevant claim.
2. Review the objection grounds (e.g., *'Claimant is not sole heir; mother is entitled to 1/3 share'*).
3. Schedule a hearing by clicking **Issue Hearing Notice**.
4. **Resolution Options**:
   - **Case A: Mutual Compromise**: If parties agree, update the respective share percentages in the Share Register and attach the signed joint compromise deed.
   - **Case B: Ongoing Civil Court Litigation (BR-13)**: If title ownership is actively disputed in court:
     1. Click the action button: **Transform to Legal Tribunal Deposit**.
     2. Select the designated **District Land Acquisition Tribunal / Court**.
     3. Enter Court Title Suit Number (e.g., `Title Suit No. 44 of 2025`).
     4. The system switches claimant status to `'TribunalDeposited'`.
     5. Personal bank details are detached, and the statutory compensation is locked to be transferred directly into the Court's official bank account, allowing coal mining possession to proceed unhindered.

---

## 4. Statutory Acquisition Mode-Wise Claim Intake & Scrutiny

How claims and title inquiries operate across different statutory modes:

```mermaid
flowchart TD
    CLAIM["<b>Claim Intake & Title Verification</b>"] --> MODE{"<b>Governing Acquisition Regime</b>"}
    
    MODE -->|Mode 1: CBA Act 1957| CBA_CLAIM["<b>CBA Section 9 Claim Scrutiny</b><br>• Inquiry conducted post-vesting<br>• Title & share apportionment focus only<br>• Cannot dispute government acquisition legality<br>• Claims decided by Central Competent Authority"]
    
    MODE -->|Mode 2: RFCTLARR Act 2013| RFCTLARR_CLAIM["<b>RFCTLARR Section 21/23 Scrutiny</b><br>• Inquiry conducted directly by District Collector<br>• Public notice invites valuation & R&R claims<br>• 60-day mandatory hearing window<br>• Formal award inquiry before compensation lock"]
    
    MODE -->|Mode 6: Direct Purchase| DP_CLAIM["<b>Bilateral Purchase Title Verification</b><br>• Replaces public claims with vendor intake<br>• Mandatory 30-year Non-Encumbrance TSR<br>• 15-day newspaper public notice of intention to buy<br>• All co-sharers must sign consent Bikrinama"]
```

### 4.1 Mode 1: CBA Act 1957 Claim Verification
- **Legal Premise**: Under Section 9 of the CBA Act, land already vests legally in the Central Government/CIL free from all encumbrances.
- **Scope of Scrutiny**: The Competent Authority's inquiry does not entertain challenges to whether the coal company should acquire the land; inquiry is restricted strictly to **who owns what share** and **who is entitled to the compensation money**.
- **Public Notice**: 21-day notice under Form-III is served to identify rival claimants and co-heirs before disbursing public funds.

### 4.2 Mode 2: RFCTLARR Act 2013 Claim Verification
- **Legal Premise**: Under Section 21 of the RFCTLARR Act, the Collector issues public notices inviting claims for compensation, rehabilitation entitlements, and objections to the measurement of land.
- **Inquiry Process**: Under Section 23, the Collector conducts a formal quasi-judicial inquiry into claims, market values, and asset counts. All objections must be formally disposed of in writing with reasons recorded in the proceedings.

### 4.3 Mode 6: Direct Purchase Title Scrutiny
- **Legal Premise**: Voluntary sale under the Indian Contract Act 1872.
- **Inquiry Process**: No quasi-judicial powers exist. The Area Land Officer engages an empanelled legal advocate who inspects the District Sub-Registrar's books for 30 years to issue a clean **Title Search Report (TSR)**.
- **Newspaper Notice**: A 15-day notice of intended purchase is published in one English and one Bengali/Hindi daily newspaper inviting public objections before sale deed execution.

---

## 5. Field Edge Cases & Exception Handling in Claims & Share Register

### Edge Case 3.1: Competing Title Lawsuits & Civil Court Injunctions (BR-13)
- **Symptom**: Branch A and Branch B of a family both claim 100% of Khatian #88. Branch B files a Title Suit in the Sub-Divisional Civil Court and serves an interim stay notice on the Colliery Manager.
- **Statutory Conflict**: Civil disputes between private heirs can take 15 years in Indian courts; coal mining excavation cannot stop.
- **COALRR Protocol (BR-13 Tribunal Transformation)**:
  1. Open the claim in the Scrutiny queue.
  2. Click **Execute Tribunal Transformation (BR-13)**.
  3. Enter Civil Court Case Number: `Title Suit 104/2025 (Sub-Judge Senior Division, Asansol)`.
  4. Select Payee Type: `TRIBUNAL`.
  5. The system removes personal claimant bank details and routes 100% of the computed award to the District Court Registrar's escrow account.
  6. The claim transitions to `'TribunalDeposited'`, and the colliery is legally cleared to proceed with physical possession and mining.

### Edge Case 3.2: Agricultural Bank Mortgages & Institutional Liens
- **Symptom**: Landowner mortgaged Plot #15 to the Central Cooperative Bank for a Kisan Credit Card (KCC) loan of ₹ 3,50,000; the bank issues a formal demand notice asserting a statutory lien on compensation.
- **Statutory Conflict**: Paying the farmer directly leaves the bank unpaid, while withholding payment triggers landowner resistance.
- **COALRR Protocol**:
  1. Under the Claim Scrutiny tab, click **+ Add Institutional Lien / Mortgage**.
  2. Select Bank / Institution from master directory.
  3. Enter Outstanding Principal + Interest as per bank Demand Certificate (e.g., `₹ 3,50,000`).
  4. Upload Bank Lien Intimation Letter.
  5. In Module 04/08, the system automatically bifurcates the compensation payment into two payment order lines:
     - Line 1: `₹ 3,50,000` transferred directly to the Bank's loan settlement account.
     - Line 2: Remaining net balance transferred to the landowner's verified personal bank account.

### Edge Case 3.3: Power of Attorney (PoA) Fraud & Middlemen Interception
- **Symptom**: A commercial broker submits Form-I claims representing 18 rural illiterate landowners, presenting a general power of attorney authorizing payment into the broker's personal account.
- **Statutory Mandate**: Anti-fraud regulations strictly prohibit third-party/middleman bank transfers for land compensation.
- **COALRR Protocol**:
  1. The system enforces **Beneficiary-Bank Name Exact Match**: The account holder name in the DBT bank record must match the verified land loser's Aadhaar/PAN name.
  2. Any PoA claim where bank details point to an attorney holder is flagged with a red alert: `CRITICAL: Third-Party PoA Bank Accounts Prohibited for Compensation Disbursement`.
  3. The officer issues an assisted counter notice requiring direct DBT account opening in the landowner's individual name under the Pradhan Mantri Jan Dhan Yojana (PMJDY).

### Edge Case 3.4: Minor or Mentally Incapacitated Claimant (Guardian Protocol)
- **Symptom**: A 10-year-old child inherits a 1.5000-acre land share after both parents died in an accident.
- **Statutory Conflict**: A minor cannot legally contract or execute financial discharge; releasing funds directly risks misappropriation by relatives.
- **COALRR Protocol**:
  1. In claimant profile, select Category: `Minor Beneficiary (Through Legal Guardian)`.
  2. Enter Minor Date of Birth (Age: `10 Years`).
  3. Enter Legal Guardian Name and Court Guardianship Order / Certificate under the Guardians and Wards Act 1890.
  4. The system mandates that bank details must be a **Joint Term Deposit / Special Minor Savings Account** with the District Collector / Sub-Divisional Officer as ex-officio joint holder until the child turns 18.

### Edge Case 3.5: Death of Claimant During Scrutiny (Legal Heir Substitution)
- **Symptom**: Landowner submits Form-I claim and passes away 10 days later while the claim is in `PENDING_SCRUTINY`.
- **Statutory Conflict**: Original claimant cannot receive DBT funds; payment to a dead person violates banking laws.
- **COALRR Protocol**:
  1. Open the claim and click **Record Claimant Demise & Initiate Legal Heir Substitution**.
  2. Enter Death Certificate Number and Date of Death.
  3. Upload Waris Sanad (Legal Heir Certificate) issued by the BDO / Revenue Inspector.
  4. The system cancels the deceased person's single payee line and spawns substituted sub-lines apportioning the verified fractional shares among the surviving spouse and children.

### Edge Case 3.6: Recorded Bargadars (Sharecroppers / Cultivating Tenants)
- **Symptom**: Under the West Bengal Land Reforms Act 1955, Plot #52 has a recorded Bargadar (*Adhiar / Bhagchasi*) holding registered cultivation rights on 2.0000 acres.
- **Statutory Mandate**: Section 14-X WB Land Reforms Act entitles recorded Bargadars to a mandatory statutory share (typically 25% or 30%) of the land compensation.
- **COALRR Protocol**:
  1. In the plot scrutiny screen, check: `[x] Recorded Bargadar / Protected Tenant Present`.
  2. Enter Bargadar Registration Number from Khatian Parcha.
  3. Enter Statutory Bargadar Apportionment Ratio: `25.0000%`.
  4. The system automatically creates two distinct legal entitlement rows in the Share Register:
     - Row 1: **Raiyat (Landowner)** $\to 75.0000\%$ Land Award.
     - Row 2: **Bargadar (Protected Cultivator)** $\to 25.0000\%$ Land Award + 100% Crop Compensation + CIL R&R Policy Livelihood Rehabilitation Assistance.

---

## 6. Common Errors & Troubleshooting

| Error Code / Message | Root Cause | Practical Resolution Step |
|:---|:---|:---|
| `ERR_PAN_LIFETIME_DUPLICATE` | The submitted PAN card already has an active employment record in another CIL subsidiary (BR-01). | Check the Central Entitlement Ledger. The claimant is disqualified from job nomination, but may still claim monetary compensation. |
| `ERR_SHARE_EXCEEDS_100_PERCENT` | Total shares approved across all co-owners for this plot exceed $100.0000\%$. | Review all co-sharer claims under this Khatian. Adjust the individual percentages so the cumulative total equals exactly $100.0000\%$. |
| `ERR_21_DAY_FREEZE_ACTIVE` | Officer attempted to approve compensation payroll while the 21-day notice is still running. | Check the countdown timer on the Public Notice. Statutory payroll processing is locked until the notice window expires. |
| `ERR_INVALID_IFSC_CODE` | The entered IFSC code was not recognized by the RBI master directory. | Verify the IFSC code from claimant's physical bank passbook. Ensure 11 alphanumeric characters (e.g., 5th character is '0'). |
| `ERR_POA_ACCOUNT_MISMATCH` | Bank account holder name does not match the land loser's verified Aadhaar/PAN name. | Reject third-party bank account. Re-enter a verified bank account belonging strictly to the legal land loser. |

---

*Proceed to [Module 04: Compensation Payroll](./M04_Compensation_Payroll.md) to calculate statutory land and asset awards.*
