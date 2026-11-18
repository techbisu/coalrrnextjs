# Manual Test Guide: Citizen Portal Form-I Land Compensation Claims

**Module**: Module 03 — Citizen Claims & Share Register Verification  
**Sub-System**: Citizen Public Self-Service Portal (`/citizen`) & Form-I Submission Wizard  
**Target Release**: COALRR Enterprise Next.js App Router  
**Document Version**: 1.0.0 (Production Verification Standard)  
**Date**: November 2026  

---

## 1. Test Environment & Demo Proposal Anchors

All test cases in this suite utilize the certified test fixtures from `db/seed_demo_m2_m3_m4_m7_pipeline.sql` anchored to the **Bankola CoalMine OCP Phase-I** acquisition pipeline:

| Parameter | Master / Cadastral Anchor | Details |
| :--- | :--- | :--- |
| **Project Code** | `19410141030001` | Bankola CoalMine OCP Phase-I (ECL) |
| **Proposal ID** | `235d4791-928f-4cc7-a3f7-9100096013dc` | `ECL/4101/4103/0001/ACQ/0001` (CBA Act 1957) |
| **Area / Colliery** | Area `4101` (Bankola Area), Mine `4103` | Eastern Coalfields Limited |
| **State & District LGD** | State `19` (West Bengal), District `305` (Paschim Bardhaman) | Block `30501` (Andal) |
| **Mouza LGD** | `30501108` | Mouza **KOTALSHOLE**, J.L. No. **108** |
| **Citizen Portal URL** | `http://localhost:3000/citizen` (or `http://localhost:3000/` with citizen session) | Public Access Gateway |
| **Officer Portal URL** | `http://localhost:3000/claims` | Internal Claims Registry & Share Register |

---

## 2. Test Personas & Approved Cadastral Test Data

The database contains approved plot schedules in proposal `235d4791-928f-4cc7-a3f7-9100096013dc` specifically designated in `UNCLAIMED` status for manual verification:

### Test Data Matrix:

| Persona ID | Claimant Name | Mobile / Auth | PAN (Decrypted) | Target Plot / Dag | Khatian No | Total Area | Claimable Share | Scenario Type |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-CIT-01** | **Amit Kumar Sharma** | `9876543212` | `ABCDE1234F` | Plot **201** (`19305011081201`) | `201` | 2.0000 ac | 2.0000 ac (100%) | **Standard Single Owner Full Claim** |
| **TC-CIT-02** | **Goutam Roy** | `9876543213` (Fresh Register) | `ABCDE4401G` | Plot **206/1** (`193050110812061`) | `206/1` | 1.2000 ac | 1.2000 ac (100%) | **Bata / Subdivided Cadastral Plot** |
| **TC-CIT-03** | **Kalyan Ghosh** | `9876543214` (Fresh Register) | `ABCDE4404K` | Plot **208** (`19305011081208`) | `208` | 3.0000 ac | 1.0500 ac (35%) | **Co-Sharer Partial Share Claim** |
| **TC-CIT-04** | **Sita Devi Mohanty** | `9876543215` (Fresh Register) | `ABCDE9312M` | Plot **207** (`19305011081207`) | `207` | 1.5000 ac | 1.5000 ac (100%) | **Monetary-in-Lieu Option Selected** |
| **TC-CIT-NEG** | Any Tester | Any | Any | Plot **201** | `201` | 2.0000 ac | 2.5000 ac (125%) | **Negative Boundary: Over-Claim & Duplicate** |

> **Development OTP Note**: When running locally, OTP SMS dispatch is simulated. The API returns `devOtp` directly in the network response, or accepts standard default `123456` in development mode.

---

## 3. Step-by-Step Test Scenarios

---

### Scenario 1: Citizen Portal Authentication & e-KYC Verification
**Objective**: Verify that a land loser can authenticate via mobile OTP, accept DPDP statutory consent, and land on the personal Citizen Dashboard.

#### Step 1.1: Access the Citizen Gateway
1. Open a modern web browser and navigate to `http://localhost:3000/`.
2. Locate the **"Citizen Portal"** entry card / tab or navigate directly to `http://localhost:3000/citizen`.
3. **Expected UI**:
   - Clean, bilingual (English/Bengali) welcome interface.
   - Input field: **"Enter 10-Digit Mobile Number"**.
   - Button: **"Send OTP"**.

#### Step 1.2: Mobile OTP Dispatch & Login
1. Enter Mobile Number: `9876543212` (Pre-seeded for Amit Kumar Sharma).
2. Click **"Send OTP"**.
3. **Expected UI**:
   - Success toast appears: *"OTP sent to your registered mobile number."*
   - An OTP input modal / form displays 6 individual digit cells.
4. Enter OTP: `123456` (or the `devOtp` shown in Browser Developer Tools > Network payload).
5. Click **"Verify & Proceed"**.
6. **Expected UI**:
   - Page redirects automatically to `http://localhost:3000/citizen`.
   - Header displays: *"Welcome, Amit Kumar Sharma"*, masked PAN `•••• 1234`, and green badge `KYC: VERIFIED`.
   - Claims table shows current submitted claims or empty state: *"No claims submitted yet. Click below to file Form-I."*

---

### Scenario 2: Filing Form-I Claim for Approved Standard Plot (Plot 201)
**Objective**: File a complete, legally compliant Form-I claim for 2.0000 acres on Plot 201 in Mouza KOTALSHOLE.

#### Step 2.1: Launch the Form-I Wizard
1. On the Citizen Dashboard, click the prominent action button: **"+ Submit New Land Claim (Form-I)"**.
2. **Expected UI**:
   - The 5-step modal wizard (`FormIWizardView`) opens with progress bar at **Step 1: Identity & Profile**.

#### Step 2.2: Step 1 — Claimant Profile & PAN
1. Verify pre-populated fields:
   - **Claimant Full Name**: `Amit Kumar Sharma`
   - **Mobile Number**: `9876543212`
   - **PAN**: `ABCDE1234F`
2. Enter Father's / Husband's Name: `Late Satish Sharma`.
3. Enter 12-Digit Aadhaar Number: `4101 8472 9305`.
4. Select Gender: `Male`.
5. Select Ownership Category: `Individual Owner`.
6. Click **"Next: Land Parcel Details"**.
7. **Expected Validation**: All fields validate green via Zod resolver; step advances to Step 2.

#### Step 2.3: Step 2 — Cadastral Land Parcel Selection
1. Select Project / Proposal: Choose **"Bankola CoalMine OCP Phase-I (`ECL/4101/4103/0001/ACQ/0001`)"**.
2. Select Mouza: **"KOTALSHOLE (LGD: 30501108, J.L. 108)"**.
3. Enter Khatian Number: `201`.
4. Select Plot Number: **`201`** (Raw cadastral ID: `19305011081201`).
5. **Expected UI Behavior**:
   - The system displays the approved total plot area: **`2.0000 Acres`**.
   - Status badge shows: **`APPROVED / UNCLAIMED`**.
6. Click **"Next: Share & Bank Details"**.

#### Step 2.4: Step 3 — Land Share Extent & DBT Bank Details
1. **Claimed Share Extent (Acres)**: Enter `2.0000`.
2. **Employment vs Monetary Choice**:
   - Leave `Opt for Monetary Compensation in lieu of Employment` toggle as **OFF** (Claimant wishes to seek employment consideration under CIL R&R Policy 2012).
3. **Direct Benefit Transfer (DBT) Bank Account Details**:
   - **Bank Account Holder Name**: `Amit Kumar Sharma`
   - **Bank Account Number**: `30510001201984`
   - **Confirm Bank Account Number**: `30510001201984`
   - **Bank IFSC Code**: `SBIN0001234`
4. Click **"Verify IFSC"**:
   - Bank Name displays: `State Bank of India`
   - Branch Name displays: `Asansol Main Branch`
5. Click **"Next: Upload Documents"**.

#### Step 2.5: Step 4 — Supporting Statutory Document Uploads
Upload sample PDFs (or images) for the required statutory categories:
1. **Land Title Deed / Record of Rights (Parcha / Khatian)**: Upload `Khatian_201_Parcha.pdf`.
2. **Aadhaar Card Copy**: Upload `Aadhaar_Amit_Sharma.pdf`.
3. **PAN Card Copy**: Upload `PAN_ABCDE1234F.pdf`.
4. **Cancelled Cheque / Bank Passbook**: Upload `SBI_Passbook.pdf`.
5. **Statutory First-Class Magistrate Affidavit**: Upload `Magistrate_Affidavit.pdf`.
6. **Expected UI**: Each file displays green upload checkmark with SHA-256 integrity hash.
7. Click **"Next: Review & Submit"**.

#### Step 2.6: Step 5 — Summary Review & Final Submission
1. Review the full application summary card:
   - Claimant: Amit Kumar Sharma | PAN: `•••• 1234` | Aadhaar: `•••• •••• 9305`
   - Parcel: Mouza KOTALSHOLE (30501108) | Khatian 201 | Plot 201 | Share: 2.0000 ac
   - Bank: State Bank of India | A/C: `•••• •••• 1984` | IFSC: `SBIN0001234`
2. Check the statutory declaration: *"I hereby solemnly declare that the land details and documents submitted are authentic under RFCTLARR Act 2013."*
3. Click **"Submit Claim (Form-I)"**.
4. **Expected Outcome**:
   - Success toast appears: *"Form-I Claim submitted successfully. Unique Reference: FORM1-2026-XXXX"*.
   - Modal closes and Citizen Dashboard refreshes.
   - The new claim appears in the claims table:
     - **Claim Code**: `FORM1-2026-XXXX`
     - **Status Badge**: `TitleScrutiny` (Orange badge)
     - **Plot / Extent**: Plot 201 | 2.0000 Acres
     - **Statutory Freeze**: *"Transparency Window: 21 Days Remaining"*
     - **Action**: **"Download Form-I PDF"** button enabled.

---

### Scenario 3: Filing Claim on Bata / Subdivided Plot (Plot 206/1)
**Objective**: Verify that the cadastral engine correctly handles fractional/bata dag numbers (`206/1`) without stripping or corrupting the bata suffix.

1. **Log in as New Citizen**:
   - Mobile: `9876543213`
   - Verify OTP (`123456`).
   - Complete e-KYC: Name: `Goutam Roy`, PAN: `ABCDE4401G`, Aadhaar: `4101 8472 9306`.
2. Click **"+ Submit New Land Claim (Form-I)"**.
3. In **Step 2 (Land Parcel)**:
   - Mouza: `KOTALSHOLE (30501108)`
   - Khatian Number: `206/1`
   - Plot Number: Select **`206/1`** (Cadastral composite: `193050110812061`, `bata_no = '1'`).
4. **Verify Cadastral Formatting**:
   - Plot number must display accurately as **"LR 206/1"** (NOT "12061" or "206").
   - Acquirable Area displays: **`1.2000 Acres`**.
5. In **Step 3 (Share)**:
   - Claimed Extent: `1.2000`.
   - Bank Details: Enter valid bank account and IFSC (`PUNB0002345`).
6. Complete document uploads and click **"Submit Claim (Form-I)"**.
7. **Expected Outcome**:
   - Claim code generated: `FORM1-2026-XXXX`.
   - Database record created in `public.form_i_claim` and `claims.form_i_claim_plot` with `plot_no = '193050110812061'` and `khatian_no = '206/1'`.

---

### Scenario 4: Partial Co-Sharer Claim on Multi-Owner Parcel (Plot 208)
**Objective**: Verify that a co-sharer can claim their exact fractional legal share (`1.0500` acres) without being blocked by co-owners.

1. **Log in as Kalyan Ghosh**:
   - Mobile: `9876543214`
   - Verify OTP (`123456`).
   - KYC: Name: `Kalyan Ghosh`, PAN: `ABCDE4404K`.
2. Launch Form-I Wizard.
3. Select Plot: Mouza `KOTALSHOLE`, Khatian `208`, Plot **`208`** (`19305011081208`, Total Area: `3.0000` acres).
4. In Step 3 (Share Extent):
   - Note that co-sharers Sunita Ghosh (`1.2000` ac) and Madhumita Ghosh (`0.7500` ac) already hold confirmed shares.
   - Enter Claimed Extent: **`1.0500`** acres (Exact legal entitlement: $3.0000 - 1.2000 - 0.7500 = 1.0500$).
5. Enter Bank Details and Submit.
6. **Expected Outcome**:
   - Submission succeeds.
   - Total claimed shares on Plot 208 sum to exactly $1.2000 + 0.7500 + 1.0500 = 3.0000$ acres ($\le \text{plot total area}$).

---

### Scenario 5: Negative & Validation Testing (Statutory Guards)

| Test ID | Test Condition | Input Action | Expected System Response | Invariant Enforced |
| :--- | :--- | :--- | :--- | :--- |
| **NEG-01** | **Area Over-Claim** | On Plot 201 (`to_be_acquired_area = 2.0000 ac`), enter claimed share: `2.5000 ac`. | Validation error under field: *"Claimed extent (2.5000 ac) cannot exceed available acquirable area (2.0000 ac)"*. Submit disabled. | Mathematical Capacity Guard |
| **NEG-02** | **Duplicate Claim by Same Citizen** | Re-attempt filing a claim on Plot 201 using Amit Kumar Sharma's verified account. | System displays alert: *"A Form-I claim has already been registered for this citizen on Plot 201 (Reference: FORM1-2026-XXXX)"*. | Zero Duplicate Claim Rule |
| **NEG-03** | **Unmatched Bank Account Confirmation** | In Step 3, enter Bank Account `1234567890` and Confirm Account `1234567899`. | Field displays red error: *"Bank account numbers do not match"*. Next step blocked. | DBT Safeguard |
| **NEG-04** | **Missing Mandatory Title Deed** | In Step 4, proceed without uploading Land Title Deed / Parcha. | Toast error: *"Mandatory statutory document 'Land Title Deed / Parcha' is missing."* | Statutory Evidence Gate |

---

### Scenario 6: Revenue Officer Scrutiny & Share Register Verification
**Objective**: Log in as an internal ECL Revenue Officer to verify the submitted claim and confirm the official Share Register.

1. **Log Out** of the Citizen Portal.
2. Log in as Internal ECL Revenue Officer (`revenue_officer@ecl.gov.in` / demo employee credentials).
3. Navigate via Left Sidebar: **Claims** (`http://localhost:3000/claims`).
4. **Registry Inspection**:
   - In **Tab 1 (Form-1 Claims Registry)**, find the submitted claim `FORM1-2026-XXXX` for Amit Kumar Sharma.
   - Click **"View Details & Scrutinize"**.
   - Verify uploaded Parcha, Aadhaar, and Bank Passbook.
5. **Bridge to Share Register**:
   - Click **"Proposal Share Register"** or navigate to `http://localhost:3000/claims?tab=share-register`.
   - Filter by Proposal: `Bankola CoalMine OCP Phase-I`.
   - Locate Plot `201` (`Schedule 105`).
   - Notice the Share Register slice status has transitioned from `UNCLAIMED` to `CLAIMED` with citizen link.
   - Click **"Approve Scrutiny & Confirm Share"**.
   - Status updates to `CONFIRMED`.
6. **Statutory 21-Day Notice**:
   - Under Tab **Public Notices (Form-III)**, verify that Plot 201 is included in the draft 21-day notification schedule.

---

## 4. Verification Checklist & Sign-Off Matrix

| Checkpoint | Pass Criteria | Verified (Yes/No) |
| :--- | :--- | :--- |
| **1. Cadastral Numbering** | Plot 201 displays clean without raw LGD prefix; Plot 206/1 displays bata `/1` cleanly. | [ ] |
| **2. OTP Authentication** | Citizen receives devOtp, authenticates cleanly, and sees verified KYC badge. | [ ] |
| **3. Privacy & DPDP** | PAN card is masked (`•••• 1234`); Bank account numbers are masked in display views. | [ ] |
| **4. Area Constraints** | Claimed share cannot exceed plot acquirable area; multi-owner shares sum $\le 100\%$. | [ ] |
| **5. PDF Generation** | Clicking "Download Form-I PDF" instantly produces a signed statutory A4 application. | [ ] |
| **6. Share Register Sync** | Submitting Form-I instantly links to `claims.share_register` without manual re-entry. | [ ] |

---
*Manual Test Suite compiled for COALRR Project QA & User Acceptance Testing (UAT).*
