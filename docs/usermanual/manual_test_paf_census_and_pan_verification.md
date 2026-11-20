# Manual Test Guide: PAF Census & Cross-DB PAN Auto-Attestation Verification

**Module**: Module 06 — Project Affected Family (PAF) Census & Demographics  
**Sub-System**: 5-Step Stepper Wizard (`/paf-census/register`), Cross-DB Identity Engine & Workflow Spine FSM  
**Target Release**: COALRR Enterprise Next.js App Router  
**Document Version**: 1.0.0 (Production Verification Standard)  
**Date**: November 2026  

---

## 1. Test Environment & Demo Proposal Anchors

All test cases in this suite utilize certified test fixtures from `db/seed_demo_m2_m3_m4_m7_pipeline.sql` and `db/seed_demo_citizen_portal_and_paf.sql` anchored to the **Bankola CoalMine OCP Phase-I** acquisition pipeline:

| Parameter | Master / Cadastral Anchor | Details |
| :--- | :--- | :--- |
| **Project Code** | `19410141030001` | Bankola CoalMine OCP Phase-I (ECL) |
| **Proposal ID** | `235d4791-928f-4cc7-a3f7-9100096013dc` | `ECL/4101/4103/0001/ACQ/0001` (CBA Act 1957) |
| **Area / Colliery** | Area `4101` (Bankola Area), Mine `4103` | Eastern Coalfields Limited |
| **State & District LGD** | State `19` (West Bengal), District `305` (Paschim Bardhaman) | Block `30501` (Andal) |
| **Mouza LGD** | `30501108` | Mouza **KOTALSHOLE**, J.L. No. **108** |
| **Surveyor Portal URL** | `http://localhost:3000/paf-census` | Colliery Surveyor Operational Desk |
| **Registration Stepper URL** | `http://localhost:3000/paf-census/235d4791-928f-4cc7-a3f7-9100096013dc/new` | 5-Step PAF Census Wizard (`PafStepperForm`) |
| **Area Officer Portal URL** | `http://localhost:3000/paf-census` | Area Land Officer Statutory Desk |

---

## 2. Test Personas & Approved Cadastral Test Data

The database contains approved cadastral records and pre-seeded cross-database entities specifically configured to validate all PAN auto-attestation sources, duplicate detection gates, and workflow role transitions:

### Test Data Matrix:

| Test Case ID | Test Persona Name | Role / Context | Input PAN | Expected Discovery Source | Expected Behavioral Outcome |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-PAF-01** | **Amit Kumar Sharma** | Titleholder Land Owner | `ABCDE1234F` | `master.land_owner` | Auto-attests name, address, caste (`GEN`), verified badge, `pan_verified: true`. |
| **TC-PAF-02** | **Ramesh Kumar Sahoo** | Citizen Portal Registrant | `ABCDE9701K` | `citizen.account` | Decrypts AES-256 mobile (`9876543210`), DOB (`1978-05-12`), gender (`M`), auto-attested badge. |
| **TC-PAF-03** | **Rajesh Sahoo** | Nominee Pool Candidate | `ABCDE1122S` | `employment.nominee_pool` / `application` | Pre-fills candidate demographics, nominee category, mobile, auto-attested badge. |
| **TC-PAF-04** | **Buddhadev Bauri** | Unregistered Fresh LOSER | `ABCDE9999Z` | *None (Fresh PAN)* | No match, requires manual entry, document upload via `DocumentUploader`, unverified badge. |
| **TC-PAF-05** | Any Surveyor | Same Proposal Duplicate | `ABCDE1234F` (Re-entered) | `paf.paf_family` (In-Proposal) | **Hard Gate**: System blocks with `DUPLICATE_IN_PROPOS`, red alert and existing PAF ID link. |
| **TC-PAF-06** | **Nirmal Chandra Mondal**| Cross-Project Registrant | `ABCDE6640B` | `paf.paf_family` (Cross-Project) | **Soft Warning**: Amber banner `WARNING_CROSS_PROJECT`, allowed to proceed with enrollment. |
| **TC-PAF-07** | **Colliery Surveyor** | Unit Field Officer | *Active Family Record* | Workflow Engine (`TransitionRouter`) | Unblocked forwarding (`PAF_FIELDSURVEY` $\rightarrow$ `PAF_VERIFICATION`) displaying Area Land Officer. |
| **TC-PAF-08** | **Area Land Officer & AGM**| Area Management Officers | *Verified Family Record* | FSM Lock Engine (`pafGuards`) | Area Officer stamps PAN; Area GM seals census, generating CR-80 card and A4 print sheet. |

---

## 3. Step-by-Step Test Scenarios

---

### TC-PAF-01: Cross-DB Auto-Attestation & Pre-Fill from Land Owner
**Objective**: Verify that entering a 10-character PAN corresponding to a verified land owner in `master.land_owner` triggers real-time discovery, auto-attests identity, pre-fills demographics, and sets `pan_verified = true`.

#### Step 1.1: Launch Registration Stepper
1. Log in with **Surveyor** credentials (e.g., `surveyor.bankola@coalindia.in`).
2. Navigate to `http://localhost:3000/paf-census`.
3. Locate the proposal card for **Bankola CoalMine OCP Phase-I** (`235d4791-928f-4cc7-a3f7-9100096013dc`).
4. Click **+ Register Family**.
5. Verify that the **5-Step Stepper Wizard (`PafStepperForm`)** opens on **Step 1: Identification**.
6. Verify that the top statutory banner displays:
   `Statutory Baseline Active — Cut-off Date: 12-Mar-2024`.

#### Step 1.2: Enter Land Owner PAN
1. Focus on the **PAN Number** field (`pan`).
2. Type the 10-character PAN: `ABCDE1234F`.
3. Observe the UI during the 800ms debounce interval:
   - A spinning loader icon appears with text: `Checking PAN...`.
4. Wait for the API response from `/api/paf/pan/check`.

#### Expected UI Outcome:
1. An emerald green verification badge appears immediately below the input:
   ```
   ✓ Verified Identity in COALRR Registry (LAND_OWNER) — PAN Auto-Attested
   ```
2. The following form fields are automatically populated:
   - **Family Head Name**: `Amit Kumar Sharma`
   - **Social Category**: `General` (or matched caste from record)
   - **Occupation**: Auto-filled if present in `master.land_owner`
   - **Present / Permanent Address**: Populated from khatian/deed registry
3. Internal hidden form state sets:
   - `pan_verified: true`
   - `is_preverified: true`
   - `matched_source: "LAND_OWNER"`
   - `owner_id: "b1010001-0000-4000-8000-000000000001"` (or matched UUID)

#### Database Verification Query:
Execute via `psql` or Prisma Client inspection:
```sql
SELECT owner_id, full_name, caste_category, pan_hash
FROM master.land_owner
WHERE pan_hash = encode(sha256(('PAN:' || upper('ABCDE1234F'))::bytea), 'hex');
```
*Expected Result*: Returns 1 row confirming matching `owner_id` and name `Amit Kumar Sharma`.

---

### TC-PAF-02: Cross-DB Auto-Attestation from Citizen Portal e-KYC
**Objective**: Verify that entering a PAN linked to a self-service citizen account (`citizen.account`) decrypts the AES-256 encrypted mobile number, extracts DOB and gender, and auto-derives female-headed household rules.

#### Step 2.1: Enter Citizen Account PAN
1. Open a fresh PAF Registration Wizard: `http://localhost:3000/paf-census/235d4791-928f-4cc7-a3f7-9100096013dc/new`.
2. In **Step 1: Identification**, enter PAN: `ABCDE9701K`.
3. Observe the debounced verification request.

#### Expected UI Outcome:
1. The emerald verification badge renders:
   ```
   ✓ Verified Identity in COALRR Registry (CITIZEN) — PAN Auto-Attested
   ```
2. The following fields are pre-populated:
   - **Family Head Name**: `Ramesh Kumar Sahoo`
   - **Gender of Head**: `Male` (`M`)
   - **Contact Number**: Decrypted mobile `9876543210` (decrypted server-side from `mobile_number_enc`)
   - **Date of Birth**: `1978-05-12`
3. If testing with a female citizen persona (e.g., `Savitri Sahoo` / `ABCDE8821S`):
   - **Gender of Head** selects `Female` (`F`).
   - The switch **Female-Headed Household (`is_female_headed`)** automatically toggles to **ON** (`true`).

#### Database Verification Query:
```sql
SELECT id, owner_id, full_name, date_of_birth, gender, status, mobile_number_enc
FROM citizen.account
WHERE pan_hash = encode(sha256(('PAN:' || upper('ABCDE9701K'))::bytea), 'hex');
```
*Expected Result*: Returns citizen account with non-null `mobile_number_enc` and `status = 'ACTIVE'`.

---

### TC-PAF-03: Cross-DB Auto-Attestation from Nominee Pool / Employment Application
**Objective**: Verify that entering a candidate PAN enrolled in the employment nominee pool (`employment.nominee_pool` / `employment.application`) auto-attests identity and populates candidate demographics.

#### Step 3.1: Enter Nominee PAN
1. In Step 1 of the wizard, enter PAN: `ABCDE1122S` (Rajesh Sahoo).
2. Wait for the debounce check to complete.

#### Expected UI Outcome:
1. Badge renders:
   ```
   ✓ Verified Identity in COALRR Registry (NOMINEE) — PAN Auto-Attested
   ```
2. Demographics pre-fill:
   - **Family Head Name**: `Rajesh Sahoo`
   - **Social Category**: `OBC` (from nominee profile)
   - **Contact Phone**: Populated from application record
   - `pan_verified` flag asserted to `true`

#### Database Verification Query:
```sql
SELECT application_id, nominee_name, nominee_gender, nominee_category, nominee_phone
FROM employment.application
WHERE nominee_pan_hash = encode(sha256(('PAN:' || upper('ABCDE1122S'))::bytea), 'hex');
```

---

### TC-PAF-04: Fresh Unregistered PAN with Physical Document Attachment
**Objective**: Verify that when a fresh, previously unregistered PAN is entered, the system reports availability without pre-fill, requires manual data entry, and allows uploading a physical PAN card scan via `DocumentUploader`.

#### Step 4.1: Enter Unregistered PAN
1. Open the Step 1 wizard.
2. Enter a brand-new valid PAN: `ABCDE9999Z`.
3. Wait for the check to complete.

#### Expected UI Outcome:
1. A green checkmark appears with status text:
   `PAN is valid & available`.
2. Auto-attestation badge is **NOT** displayed (`is_preverified = false`).
3. Demographics fields remain empty, prompting surveyor manual entry:
   - Enter Family Head Name: `Buddhadev Bauri`
   - Select Gender: `Male`
   - Select Social Category: `Scheduled Caste (SC)`
   - Enter Occupation: `Agricultural Labour`

#### Step 4.2: Upload Supporting Physical PAN Card Scan
1. Scroll down to the **Attach PAN Card Scan / Photo** field.
2. Verify the integrated `DocumentUploader` component renders with label:
   `Attach PAN Card (PDF/Image)`.
3. Drag and drop a test file `pan_card_buddhadev.pdf` (or click to browse).
4. **Expected UI Behavior**:
   - The document uploads to `/api/documents/upload`.
   - File progress shows 100%, and a green checkmark appears with the file name and SHA-256 hash.
   - Form field `pan_card_file_id` is populated with the generated document UUID.
5. Click **Save & Continue**.
6. The family record is created in `paf.paf_family` with:
   - `census_state = 'PAF_INTAKE'`
   - `pan_verified = false` (Awaiting Area Officer verification)
   - `pan_card_file_id` recorded in socioeconomic metadata

---

### TC-PAF-05: Hard Duplicate Prevention Gate (Same Proposal)
**Objective**: Verify that entering a PAN that already exists within the *same* land acquisition proposal halts execution with a hard duplicate blocker and links directly to the existing record.

#### Step 5.1: Trigger In-Proposal Duplicate
1. Click **+ Register Family** in proposal `235d4791-928f-4cc7-a3f7-9100096013dc`.
2. In Step 1, enter a PAN that has already been registered in this proposal (e.g., `ABCDE1234F` from TC-PAF-01).
3. Wait for the debounce check to complete.

#### Expected UI Outcome:
1. The input field displays a red border (`aria-invalid="true"`).
2. A prominent red error alert appears with a shield icon:
   ```
   PAN already exists in this proposal (PAF Reference: 4101847293051640)
   ```
3. The **Save & Continue** button is disabled, or clicking it halts with toast:
   `PAN already exists in this proposal`.
4. Double registration is completely blocked.

#### API Response Verification:
Inspect the network response payload for `POST /api/paf/pan/check`:
```json
{
  "status": "DUPLICATE_IN_PROPOS",
  "existing_paf_id": "4101847293051640"
}
```

---

### TC-PAF-06: Cross-Project Soft Warning Gate
**Objective**: Verify that entering a PAN associated with a *different* acquisition proposal displays an informative amber warning banner with cross-project references, while permitting legitimate multi-tenancy registration.

#### Step 6.1: Enter Cross-Project PAN
1. Open Step 1 of the wizard in proposal `235d4791-928f-4cc7-a3f7-9100096013dc`.
2. Enter PAN `ABCDE6640B` (Pre-seeded in another colliery project).
3. Wait for the check to complete.

#### Expected UI Outcome:
1. An amber warning box appears below the PAN input:
   ```
   Warning: PAN is associated with another project (PAF Reference: ECL/SAL/2025/0018)
   ```
2. The system does **NOT** block the form.
3. The surveyor is allowed to complete demographics, attach justification if necessary, and proceed to Step 2.

#### API Response Verification:
```json
{
  "status": "WARNING_CROSS_PROJECT",
  "is_preverified": true,
  "matched_source": "PAF",
  "existingPafId": "ECL/SAL/2025/0018"
}
```

---

### TC-PAF-07: Workflow Forward Routing from Surveyor to Area Land Officer
**Objective**: Verify that a Colliery Surveyor can submit a completed field survey (`PAF_FIELDSURVEY`) and forward it to an Area Land Officer (`PAF_VERIFICATION`) without premature PAN verification blockers.

#### Step 7.1: Complete Steps 2 through 5 for Registered Household
1. Open the draft PAF record created in TC-PAF-04 (where `pan_verified = false`).
2. **Step 2 (Members)**: Add 2 family members:
   - Wife: `Sumitra Bauri` (Age 38)
   - Major Son: `Bikas Bauri` (Age 20, DOB: `10-Jan-2004`) $\rightarrow$ Verify system marks `Major Unit`.
3. **Step 3 (Assets)**: Add 1 Residential Pucca House (`750 sq. ft.`) on Plot `201`. Upload geotagged photo. Verify satellite freeze status is `MATCHED`.
4. **Step 4 (Socio-Economic)**: Set `Homestead Lost = YES` $\rightarrow$ System classifies as `DISPLACED PAF (Category A)`. Check `BPL = YES`.
5. **Step 5 (Review & Submit)**: Affirm declaration and click **Submit Census Record**.
6. The family record transitions to `PAF_FIELDSURVEY`.

#### Step 7.2: Forward to Area Officer via Unified Action Dialog
1. In the right-hand action dock of the Family Detail workspace, locate the **Universal Workflow Action Center**.
2. Click the primary action button: **Forward for Area Officer Statutory Verification**.
3. The **`UnifiedRoutingActionDialog`** opens.
4. **Verify Route Preview**:
   - Transition: `PAF_FIELDSURVEY` $\rightarrow$ `PAF_VERIFICATION`.
   - Target Desk: `Area Land Officer` (Assigned Role).
   - Candidate Assignees list displays active officers with role `Area Land Officer` (e.g., `alo.bankola@coalindia.in`).
5. **Verify Guard Evaluation**:
   - `pafAssetsRecorded`: **PASSED** (1 asset recorded).
   - `pafNoUnresolvedFlaggedAssets`: **PASSED** (0 unresolved).
   - `checklistComplete`: **PASSED**.
   - **CRITICAL CHECK**: Verify that the absence of manual PAN verification (`pan_verified: false`) does **NOT** block submission! The guard `pafPanVerified` is not present on this transition.
6. Enter forwarding remarks: *"Field survey and plinth measurements completed on-site in presence of ward member."*
7. Click **Confirm Forwarding**.

#### Expected UI Outcome:
- Success toast: *"Workflow transition executed successfully."*
- State badge updates to **`PAF_VERIFICATION`** (Amber badge).
- Family record appears in the Area Land Officer's verification inbox.

---

### TC-PAF-08: Area Land Officer Verification & Area General Manager Lock
**Objective**: Verify that an Area Land Officer conducts statutory verification and stamps `pan_verified = true`, and the Area General Manager executes the final census lock, enforcing all guards and generating the CR-80 Digital PAF Card and A4 Print Sheet.

#### Step 8.1: Area Land Officer Review & Verification Stamping
1. Log in with **Area Land Officer** credentials (e.g., `alo.bankola@coalindia.in`).
2. Open the PAF record in `PAF_VERIFICATION` state: `http://localhost:3000/paf-census/235d4791-928f-4cc7-a3f7-9100096013dc/families/4101847293051640`.
3. Select the **Statutory Checklist** tab.
4. Review the attached PAN Card scan (`pan_card_buddhadev.pdf`), Khatian RoR, and plinth measurements.
5. In the Action Dock, click **Verify PAF Census & Stamp Identity**.
6. System updates:
   - `paf_family.pan_verified = true`
   - `paf_family.pan_verified_by = 'alo.bankola@coalindia.in'`
   - `paf_family.pan_verified_ts = CURRENT_TIMESTAMP`
   - Badge changes from `PAN Unverified` to green **`PAN Verified`**.

#### Step 8.2: Area General Manager Final Lock Protocol
1. Log in with **Area General Manager** credentials (e.g., `agm.bankola@coalindia.in`).
2. Navigate to the verified PAF record.
3. In the Action Dock, click **Seal PAF Card & Lock Census**.
4. The **Census Lock Confirmation Dialog** appears.
5. **Verify Guard Evaluation (Pre-Lock Gates)**:
   - `pafPanVerified`: **PASSED** (`pan_verified === true`).
   - `pafMembersVerified`: **PASSED** ($\ge 1$ living member).
   - `pafAssetsRecorded`: **PASSED** (Immovable assets recorded).
   - `pafNoUnresolvedFlaggedAssets`: **PASSED** (No unresolved satellite flags).
   - `checklistComplete`: **PASSED** (All statutory checks green).
6. Enter statutory lock remarks: *"Endorsed and sealed following full Area Scrutiny Committee hearing on 20-Nov-2026."*
7. Click **Confirm & Seal PAF Record**.

#### Expected UI Outcome:
1. Status updates to **`PAF_LOCKED`** (Blue sealed badge).
2. The Action Dock changes to read-only; editing is locked.
3. The right-hand sidebar updates the **PAF Identity Card** preview widget:
   - Card Number: Displays generated alphanumeric identifier (e.g., `ECL/PAF/2026/0042`).
   - Version: `FULL`.
   - Card Type: `ORIGINAL`.
   - Card Status: `ISSUED`.
   - High-density QR code renders with embedded cryptographic payload.
   - Button appears: **Print / Download Card**.

#### Step 8.3: Inspecting CR-80 Card & A4 Print Docket Sheet
1. Click **Print / Download Card**.
2. The `PafCardModal` opens:
   - Verify front of card displays ECL emblem, card number, Family Head photo, `DISPLACED PAF (Category A)`, mouza name, and QR code.
   - Toggle to **Back Face**: Verify 16-digit security identifier (`4101 8472 9305 1640`), family size (3 members), major adult unit count (1 unit), and Area GM digital seal.
3. Click **Print A4 Docket Sheet**:
   - The preview switches to `PafCardPrintSheet`.
   - Verify standard A4 page layout with cut-out scissor guidelines for the CR-80 card, accompanied by complete demographic roster and asset inventory.
   - Click **Download PDF** to verify that client-side PDF export generates cleanly.

---

## 4. End-to-End Database & Event Verification

Execute the following SQL verification suite to validate state immutability, card issuance, and asynchronous event bus dispatch:

### 4.1 Verify PAF Family Record State:
```sql
SELECT 
    paf_id,
    family_head_name,
    pan_last4,
    pan_verified,
    pan_verified_by,
    census_state,
    is_displaced,
    category
FROM paf.paf_family
WHERE proposal_id = '235d4791-928f-4cc7-a3f7-9100096013dc'
ORDER BY updt_ts DESC
LIMIT 5;
```
*Expected Invariants*:
- `census_state = 'LOCKED'`
- `pan_verified = true`
- `pan_verified_by` contains the Area Land Officer's user ID or username
- `is_displaced = true` for homestead losers

### 4.2 Verify Issued Digital PAF Card:
```sql
SELECT 
    card_id,
    paf_id,
    card_no,
    card_type,
    card_status,
    security_identifier,
    entry_ts
FROM paf.paf_card
WHERE paf_id = '4101847293051640';
```
*Expected Invariants*:
- `card_no` matches format `ECL/PAF/%`
- `card_type = 'ORIGINAL'`
- `card_status = 'ISSUED'`
- `security_identifier` contains a 16-character string

### 4.3 Verify Recorded Workflow Milestones:
```sql
SELECT 
    entity_type,
    entity_id,
    milestone_type,
    outcome,
    entry_by,
    entry_ts
FROM master.manual_milestone
WHERE entity_type = 'paf_family' AND entity_id = '4101847293051640'
ORDER BY entry_ts ASC;
```
*Expected Sequence*:
1. `PAF_SUBMITTED` (`ACHIEVED`)
2. `PAF_VERIFIED` (`ACHIEVED`)
3. `PAF_LOCKED` (`ACHIEVED`)

---

## 5. Failure Recovery & Troubleshooting Notes

1. **Failure: PAN Auto-Attestation Spinner Never Resolves**:
   - *Cause*: Network timeout or rate limiter trip on `POST /api/paf/pan/check`.
   - *Recovery*: Check browser console. If HTTP 429 (`Too Many Requests`), wait for the `Retry-After` duration (60 seconds) or clear client session cookies.

2. **Failure: Forwarding to Area Officer Blocked by `pafPanVerified`**:
   - *Cause*: Stale client bundle or obsolete guard registration.
   - *Recovery*: Confirm that `pafFamilyFlow` in `src/core/workflow/flows/paf.flow.ts` has removed `pafPanVerified` from `PAF_FORWARD_VERIFICATION`. Run `npm run test tests/unit/paf/PafPanCrossVerification.test.ts` to confirm unit test compliance.

3. **Failure: Area GM Cannot Lock Census (`FLAGGED assets require justification`)**:
   - *Cause*: One or more assets in `paf.paf_asset` have `freeze_status = 'FLAGGED'` without a recorded justification note.
   - *Recovery*: Log in as Surveyor or Area Land Officer. Open the Assets tab. Click **Justify Asset** on each flagged row and record inspection details. Once saved, retry the lock action.

4. **Failure: Digital Card Fails to Generate on Lock**:
   - *Cause*: Missing sequence or null parameters in `GeneratePafCardUseCase`.
   - *Recovery*: Inspect server logs for `[pafFamilyPlugin] Error handling PAF_LOCKED transition`. Verify that `paf.paf_card` table has appropriate write permissions.
