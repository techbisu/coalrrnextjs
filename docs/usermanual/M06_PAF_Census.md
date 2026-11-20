# Module 06: Project Affected Family (PAF) Census & Demographics

Welcome to the operational manual for **Module 06: PAF Census**.

This module manages the statutory demographic survey, household enumeration, family roster composition, socio-economic categorization, and cryptographic identity attestation of Project Affected Families (PAFs). It ensures every displaced and affected family is accounted for under the **National Rehabilitation & Resettlement Policy (NRRP 2007)**, **RFCTLARR Act 2013**, and **Coal India Limited (CIL) R&R Policy 2012**, with full data protection compliance under the **Digital Personal Data Protection (DPDP) Act 2023**.

---

## 1. Module Overview & Statutory Invariants

### 1.1 Purpose
Module 06 enables Colliery Surveyors, Welfare Officers, Area Land Officers, and Area General Managers to:
1. Conduct and record comprehensive door-to-door socio-economic household surveys in acquisition-affected revenue villages (mouzas) via a unified **5-Step Stepper Wizard**.
2. Execute **Cross-DB PAN Auto-Attestation & Identity Discovery**, seamlessly linking family heads with existing verified records in the land acquisition, citizen, employment, claims, and banking registries.
3. Establish the **Family Head (HoF)** and enumerate all living family members (Spouse, Sons, Daughters, Dependent Parents, Minor Dependents).
4. Record statutory adult entitlements (Major unmarried sons/daughters $\ge 18$ years on the statutory notification cutoff date treated as separate units under CIL R&R Policy Clause 4.2).
5. Survey residential dwellings, plinth dimensions, construction materials, trees, wells, and sanitation assets, reconciling structures against the satellite-freeze baseline.
6. Strictly classify households into statutory categories under **BR-46**:
   - **Displaced PAF (Category A / PDF)**: Families losing their primary dwelling/homestead residence and physically displaced, unlocking Resettlement Colony house plots (Module 10) and shifting grants (Module 07).
   - **Affected PAF (Category B / PAF)**: Families losing agricultural/commercial land or livelihood, but whose residential house remains unacquired.
7. Verify Permanent Account Numbers (PAN) and Aadhaar for all adult members under **BR-01 (1-Job-per-PAN Anti-Fraud Lifetime Check)**.
8. Guide families through the **4-State Finite State Machine (FSM)** lifecycle (`PAF_INTAKE` $\rightarrow$ `PAF_FIELDSURVEY` $\rightarrow$ `PAF_VERIFICATION` $\rightarrow$ `PAF_LOCKED`).
9. Execute the **PAF Census Lock Protocol (BR-18 / Contract C9)**, generating high-security **CR-80 Digital PAF Identity Cards** and statutory A4 Print Docket Sheets required for Module 07 (R&R Payroll) and Module 10 (Resettlement Colony Allotment).

### 1.2 Key Statutory & System Invariants

- **BR-18 (PAF Census Lock Prerequisite)**: R&R statutory cash packages (Module 07) and colony plots (Module 10) can only be computed or disbursed when the corresponding PAF record in `paf.paf_family` is in **`LOCKED`** status.
- **BR-46 (Displaced vs Affected Distinction)**: Only families verified as **Displaced** (`is_displaced = true` due to homestead loss) are eligible for Resettlement Colony house plot allotment or shifting allowances. Affected families are entitled strictly to land compensation and economic rehabilitation grants.
- **BR-01 (1-Job-per-PAN Lifetime Check)**: Every adult family member's PAN is checked in real time against `disbursement.entitlement_ledger`. Any PAN already associated with colliery employment across any subsidiary of Coal India Limited is permanently disqualified from future employment nominations.
- **BR-36 / DEC-11 (Cross-DB Identity Discovery & Attestation)**: Entering a valid 10-character PAN executes a real-time cross-database federated query across 6 enterprise registries (`master.land_owner`, `citizen.account`, `employment.application`/`nominee_pool`, `claims.form_i_claim`/`share_register`, `paf.paf_family`, and `public.bank_account`), automatically attesting verified identities and pre-filling demographics.
- **DPDP Act 2023 Compliance**: Plain PAN and Aadhaar are never stored in plain text. Deterministic cryptographic hashes ($\text{SHA-256}$) are used for indexing and cross-DB matching, while sensitive mobile numbers and account numbers are encrypted using AES-256-GCM (`IdentityCryptoService`). Only the last 4 characters (`pan_last4`, `aadhaar_last4`) are displayed in officer workspaces.
- **MANDATORY USER SCOPE BOUNDARY**: Operational user login scopes are strictly **`UNIT`**, **`AREA`**, and **`HQ (LRE)`**. At Corporate Headquarters (HQ), ONLY officers of the Land & Revenue / Land & Estate (L&RE) Department operate within the software. Apex corporate authorities (Director Personnel, Director Technical, Director Finance, CMD, Corporate Board, Ministry of Coal) are strictly **OFFLINE**; their sanctions are recorded exclusively as milestones (`manual_milestone`).

---

## 2. Prerequisites & User Permissions

| Operational Step | Authorized Roles | Required Permission | Menu Navigation Path |
| :--- | :--- | :--- | :--- |
| View PAF Census Directory | Surveyor, Welfare Officer, Area Land Officer, Area GM | `paf.view` | Sidebar > **PAF Census** (`/paf-census`) |
| Register New Family / Stepper Intake | Colliery Surveyor, Welfare Officer | `paf.create` | Sidebar > **PAF Census** > **+ Register Family** (`/paf-census/register`) |
| Manage Roster & Members | Colliery Surveyor, Welfare Officer | `paf.member.manage` | Stepper Step 2 / Family Detail > **Family Members** |
| Asset & Property Survey | Certified Surveyor, Valuer | `paf.dwelling.edit` | Stepper Step 3 / Family Detail > **Assets & Property** |
| Submit Field Survey | Colliery Surveyor | `paf.create` | Stepper Step 5 / Detail > Action Dock > **Submit Field Survey** |
| Forward to Area Officer | Colliery Surveyor | `paf.create` | Detail > Action Dock > **Forward for Area Verification** |
| Area Statutory Verification | Area Land Officer, Area Revenue Officer | `paf.verify.identity` | Detail > Action Dock > **Verify PAF Census** |
| Execute Census Lock & Issue Card | Area General Manager (AGM) | `paf.lock` | Detail > Action Dock > **Seal PAF Card & Lock Census** |

---

## 3. Step-by-Step Operational Instructions

```mermaid
flowchart LR
    STEP1["<b>Step 1: Identification</b><br>• PAN Cross-DB Attestation<br>• Demographics & Bank Pre-Fill<br>• Cut-Off Date Baseline"] --> STEP2["<b>Step 2: Members Roster</b><br>• Family Head & Dependents<br>• Major Unit Evaluation (≥18)<br>• BR-01 Employment Check"]
    STEP2 --> STEP3["<b>Step 3: Assets & Property</b><br>• Structures, Wells, Trees<br>• Geotagged Photos<br>• Satellite Freeze Diff"]
    STEP3 --> STEP4["<b>Step 4: Socio-Economic</b><br>• Displacement Status (BR-46)<br>• Vulnerability Flags (BPL/PwD)<br>• Income & Livelihood"]
    STEP4 --> STEP5["<b>Step 5: Review & Submit</b><br>• Verification Checklist<br>• Consent Declaration<br>• FSM Intake State"]
```

---

### Step 3.1: Navigating to the PAF Census Master Directory

1. Log in with your **Surveyor** or **Colliery Welfare Officer** credentials.
2. In the main navigation sidebar, click **PAF Census** (`/paf-census`).
3. The **PAF Census Master Workspace** appears, displaying real-time summary statistics:
   - **Total Families Enumerated**: Total count across the selected proposal.
   - **Verified Families**: Count of families in `PAF_VERIFICATION` status.
   - **Locked Families**: Count of families sealed with issued digital cards (`PAF_LOCKED`).
   - **Pending Field Survey**: Count of families in `PAF_INTAKE` or `PAF_FIELDSURVEY`.

> 📸 **Screenshot Placeholder**: PAF Master Census Directory Screen  
> *Visual Description*: Data table showing columns: PAF Reference Code, Family Head Name, Masked PAN (`•••• 1234`), Mouza / Village, Displaced/Affected Status badge (Amber for Displaced, Slate for Affected), Member Count, Asset Count, State Badge (`PAF_INTAKE`, `PAF_FIELDSURVEY`, `PAF_VERIFICATION`, `PAF_LOCKED`), and Action buttons.  
> *File Path*: `usermanual/screenshots/m06_paf_directory.png`

---

### Step 3.2: Launching the 5-Step Registration Wizard

To register a newly surveyed household:

1. Click the primary button in the header: **+ Register Family** (`/paf-census/register` or `/paf-census/[proposalId]/new`).
2. The modern **5-Step Stepper Wizard (`PafStepperForm`)** initializes:
   - `Step 1: Identification` (Family Head, PAN Discovery, Demographics, Bank Details)
   - `Step 2: Members` (Family Roster, Adult Unit Identification, BR-01 Gate)
   - `Step 3: Assets` (Structures, Wells, Fruit Trees, Satellite Reconciliation)
   - `Step 4: Socio-Economic` (BR-46 Displacement Determination, Vulnerability Indices)
   - `Step 5: Review & Submit` (Verification Summary, Checklist Clearances, Declaration)

---

### Step 3.3: Step 1 — Family Identification & Cross-DB PAN Auto-Attestation

Step 1 is equipped with the **Cross-DB PAN Auto-Attestation & Identity Discovery Engine**:

> 📸 **Screenshot Placeholder**: Step 1 Identification with PAN Auto-Attestation Badge  
> *Visual Description*: Step 1 form showing Statutory Baseline banner with proposal cut-off date, Family Head Name input, Gender dropdown, PAN input field with spinning verification indicator and green badge: `✓ Verified Identity in COALRR Registry (LAND_OWNER) — PAN Auto-Attested`, auto-filled bank details section, and DocumentUploader dropzone for PAN card scan.  
> *File Path*: `usermanual/screenshots/m06_step1_pan_auto_attestation.png`

#### How Cross-DB PAN Auto-Attestation Works:

1. **Statutory Baseline Cut-Off Date**:
   - The top banner automatically displays the statutory preliminary gazette notification date (e.g., `12-Mar-2024`) fetched from `acq_proposal`.
   - All subsequent age evaluations, dependency durations, and asset freeze baselines calculate against this anchor date.

2. **Entering the 10-Character PAN**:
   - As the surveyor enters the 10-character PAN (e.g., `ABCDE1234F`), an 800ms debounce timer (`PAF_PAN_CHECK_DEBOUNCE_MS`) fires a POST request to `/api/paf/pan/check`.
   - The server computes the deterministic hash:
     $$\text{pan\_hash} = \text{SHA-256}(\text{'PAN:'} + \text{UPPER}(\text{TRIM}(\text{pan})))$$
   - The full plain PAN never leaves the server-side memory context.

3. **Multi-Database Registry Discovery**:
   The engine executes sequential matching across 6 enterprise databases:
   - **`master.land_owner`**: Searches for recorded titleholders. Extracts `full_name`, `caste_category`, `occupation`, and `present_address`/`permanent_address`.
   - **`citizen.account`**: Searches for citizen portal self-service users. Extracts `full_name`, `gender`, `date_of_birth`, `father_husband_name`, and decrypts `mobile_number_enc` via AES-256-GCM.
   - **`employment.application` / `employment.nominee_pool`**: Searches for registered employment candidates. Extracts `nominee_name`, `nominee_gender`, `nominee_category`, `nominee_dob`, `nominee_address`, and `nominee_phone`.
   - **`claims.form_i_claim` / `claims.share_register`**: Searches for title claim records. Extracts claimant name, caste, occupation, address, and DBT bank account particulars (`bank_name`, `bank_branch`, `bank_account_number`, `bank_ifsc`).
   - **`paf.paf_family`**: Searches for previously verified PAF records (`pan_verified = true`). Extracts family head details, socio-economic flags, and decrypted bank details.
   - **`public.bank_account`**: Searches active verified DBT accounts, decrypting `account_number_enc` to pre-fill banking fields.

4. **Automated Demographic & Bank Pre-Filling**:
   When a match is found:
   - **Family Head Name** is auto-filled and validated.
   - **Gender of Head** is pre-selected (`M`, `F`, `O`). If `F` (Female), the system automatically asserts `is_female_headed: true`.
   - **Social Category** (`SC`, `ST`, `OBC`, `General`) is pre-selected.
   - **Occupation** and **Address** are populated.
   - **DBT Bank Account Particulars** (Bank Name, Account Number, IFSC Code, Branch Name, Account Type) are populated.
   - The identity banner renders:
     ```
     ✓ Verified Identity in COALRR Registry ({source}) — PAN Auto-Attested
     ```
   - The record attribute `pan_verified` is automatically asserted to `true`, and `matched_source` and `owner_id` are anchored to the PAF entity.

5. **Duplicate Prevention Gates**:
   - **Hard In-Proposal Block (`DUPLICATE_IN_PROPOS`)**: If the entered PAN already exists in an active PAF record within the *same* land proposal, the system halts with a red alert:
     `PAN already exists in this proposal (PAF Reference: {pafId})`. Further progress is locked to prevent double enrollment.
   - **Soft Cross-Project Warning (`WARNING_CROSS_PROJECT`)**: If the PAN exists in a *different* acquisition proposal (e.g., historical acquisition in another colliery), the system displays an amber warning banner:
     `Warning: PAN is associated with another project ({pafId})`. The surveyor is permitted to proceed, provided the statutory relocation criteria are met.

6. **Physical Document Attachment**:
   - If the PAN is fresh/unregistered, or to fulfill verification audit requirements, the surveyor attaches the physical document scan using the embedded `DocumentUploader` component (`PAF_CENSUS_DOC_TYPES.PAN_CARD`).
   - The file is cryptographically hashed with SHA-256 and stored with entity tag `paf_pan_card`.

7. Click **Save & Continue** to proceed to Step 2.

---

### Step 3.4: Step 2 — Family Members Roster & Major Unit Determination

Under statutory R&R policy, every adult son or unmarried daughter who attained 18 years on or before the cutoff date is recognized as an independent entitlement unit:

> 📸 **Screenshot Placeholder**: Family Members Roster & BR-01 Check  
> *Visual Description*: Roster table listing Family Head (Member #1) and added members. Badges display: 'Head of Family', 'Major Unit (CIL Policy Cl. 4.2)', 'Dependent Minor', and BR-01 status: 'CLEAN (0 Prior Jobs)'. Button: '+ Add Member'.  
> *File Path*: `usermanual/screenshots/m06_step2_family_roster.png`

1. The Head of Family is automatically listed as Member #1.
2. Click **+ Add Member** to open the `MemberFormDialog`.
3. Enter member particulars:
   - **Full Legal Name**: As per Aadhaar / School Leaving Certificate.
   - **Relationship to Head**: `Spouse`, `Son`, `Daughter`, `Father`, `Mother`, `Brother`, `Sister`, `Grandchild`, `Other`.
   - **Date of Birth**: System computes exact age on the proposal notification cutoff date.
   - **Marital Status**: `Unmarried`, `Married`, `Widowed`, `Divorced`.
   - **Educational Qualification**: `Illiterate`, `Primary`, `Middle`, `Matriculate (10th)`, `Higher Secondary (12th)`, `Graduate`, `Post Graduate`, `Technical / ITI / Diploma`.
   - **Permanent Account Number (PAN)**: 10 alphanumeric characters.
4. **BR-01 Real-Time Entitlement Ledger Check**:
   - Upon entering the member's PAN, the system performs an asynchronous check against `disbursement.entitlement_ledger`.
   - If the member has already consumed a colliery employment quota anywhere in India, the system flags:
     `ERR_BR01_JOB_ALREADY_CONSUMED: Member already provided employment in CIL`.
   - The member remains enrolled in the household roster for family size determination, but the employment eligibility flag is permanently disabled.
5. **Major Adult Unit Recognition**:
   - If age on cutoff date $\ge 18$ years:
     - The system assigns badge: `Major Unit — Independent Entitlement (CIL R&R Policy Clause 4.2)`.
6. Click **Save Member**. Repeat for all residents sharing the common hearth/mess.
7. Click **Continue to Assets** to advance to Step 3.

---

### Step 3.5: Step 3 — Assets & Property Inventory (Satellite Reconciliation)

This step inventories all immovable property, dwellings, and agricultural assets attached to the household:

> 📸 **Screenshot Placeholder**: Asset Inventory & Satellite Freeze Reconciliation  
> *Visual Description*: Asset summary cards showing Structures (Residential Pucca House, Cattle Shed), Wells, and Trees. Satellite baseline badge shows 'MATCHED (Pre-Freeze Baseline)'. Uploaded geotagged photograph with GPS coordinates embedded.  
> *File Path*: `usermanual/screenshots/m06_step3_assets_inventory.png`

1. Click **+ Add Structure / Asset** to open `AssetFormDialog`.
2. Select Asset Class:
   - **Structure**: `Residential Dwelling`, `Kitchen / Outhouse`, `Cattle Shed`, `Boundary Wall`, `Commercial Shop`.
   - **Water Resource**: `Dug Well (Concrete)`, `Kachha Well`, `Tube Well / Borewell`, `Pond / Tank`.
   - **Fruit & Timber Trees**: `Mango (Fruit Bearing)`, `Mahua`, `Teak`, `Sal`, `Bamboo Clump`.
3. **Capture Structural Dimensions & Construction Details**:
   - **Plinth Area**: Enter measured square feet (e.g., `850 sq. ft.`).
   - **Construction Material**: Select `Pucca (RCC Roof, Brick Wall)`, `Semi-Pucca (Asbestos/Tin, Brick)`, or `Kutcha (Mud Wall, Thatch)`.
   - **Number of Habitable Rooms**: e.g., `3`.
   - **Survey / Plot (Dag) Number**: Enter cadastral dag (e.g., `201`).
4. **Geotagged Photo Upload**:
   - Upload at least one front-facing photograph of the family standing before the structure.
   - The system extracts embedded EXIF GPS latitude and longitude coordinates.
5. **Satellite Freeze-Diff Evaluation (`SatelliteFreezeDiffService`)**:
   - The system compares the structure's GPS coordinates and construction timeline against the drone / satellite baseline imagery captured on the notification cutoff date.
   - **`MATCHED`**: Structure existed prior to notification. Approved without remark.
   - **`FLAGGED`**: Structure appears newly erected after notification date or outside baseline polygon.
     - *System Guard*: A flagged asset **cannot** be sealed without a formal written officer justification (`justification` field).
6. Click **Save Asset Record**. Repeat for all physical assets.
7. Click **Continue to Socio-Economic** to advance to Step 4.

---

### Step 3.6: Step 4 — Socio-Economic Profiling & Vulnerability Categorization (BR-46)

This step establishes the family's statutory legal classification under **BR-46**:

> 📸 **Screenshot Placeholder**: Socio-Economic Profiling & BR-46 Displacement Determination  
> *Visual Description*: Form card with statutory displacement toggle: 'Is primary residential homestead acquired?'. Result badge: 'DISPLACED PAF (Category A)' highlighted in amber. Vulnerability checkboxes for BPL, PwD, and Female-Headed Household.  
> *File Path*: `usermanual/screenshots/m06_step4_socioeconomic.png`

1. **Statutory Displacement Assessment (BR-46)**:
   - **Is the primary residential homestead dwelling acquired?**:
     - **Toggle `YES`**: The family loses its shelter. The system classifies the household as:
       **`DISPLACED PAF (Category A / PDF)`**.
       *Entitlements Unlocked*: Resettlement Colony house plot (Module 10), shifting allowance, 1-year subsistence grant (Module 07).
     - **Toggle `NO`** (Only agricultural, fallow, or commercial land acquired):
       The system classifies the household as:
       **`AFFECTED PAF (Category B / PAF)`**.
       *Entitlements*: Land compensation and economic rehabilitation allowances; no colony plot.
2. **Vulnerability Assessment**:
   - Check all applicable statutory vulnerability criteria:
     - [ ] **Below Poverty Line (BPL)**: Enter Ration Card Number and attach certificate. Unlocks additional lump-sum subsistence assistance under RFCTLARR Second Schedule.
     - [ ] **Female-Headed Household**: Auto-checked if Head Gender is `F`.
     - [ ] **Differently Abled (PwD) Member**: Check and upload disability certificate.
     - [ ] **Scheduled Tribe (ST) / Scheduled Caste (SC)**: Enter Caste Certificate details.
3. **Livelihood & Income Baseline**:
   - **Primary Income Source**: `Agriculture`, `Agricultural Labour`, `Allied Animal Husbandry`, `Small Business`, `Mining Contract Labour`.
   - **Annual Household Income**: Enter estimated baseline rupees (e.g., `₹ 75,000`).
4. Click **Continue to Review** to proceed to Step 5.

---

### Step 3.7: Step 5 — Review, Verification Clearances & Final Submission

Step 5 consolidates all data into a unified pre-submission dossier:

> 📸 **Screenshot Placeholder**: Step 5 Review & Submission Summary Screen  
> *Visual Description*: Summary view showing accordion panels for Family Head & PAN Status, Member Roster (3 members), Asset Inventory (2 structures, 1 well), and Socio-Economic Classification (`DISPLACED PAF`). Statutory checklist shows all green checkmarks. Button: 'Submit Census Record'.  
> *File Path*: `usermanual/screenshots/m06_step5_review_submission.png`

1. **Review Roster & Asset Breakdown**:
   - Confirm Family Head Name, Masked PAN (`•••• 1234`), and Aadhaar.
   - Verify that all living family members are accounted for.
   - Verify that the total surveyed plinth area aligns with valuation field sheets.
2. **Statutory Verification Checklist**:
   - The system checks that all mandatory documents are attached (`pan_card`, `ration_card` if BPL, `disability_cert` if PwD).
   - If any FLAGGED asset lacks officer justification, a blocking warning appears.
3. **Solemn Declaration**:
   - Check the statutory affirmation box:
     *"I hereby solemnly declare that the door-to-door enumeration, family roster, and asset inventory have been faithfully recorded in presence of the household head and village authorities under NRRP 2007 and CIL R&R Policy 2012."*
4. Click **Submit Census Record**.
5. **System Outcome**:
   - The record status updates to **`PAF_INTAKE`** (or `PAF_FIELDSURVEY` if field data is fully captured).
   - A modal confirms success and displays the allocated permanent reference:
     `PAF ID: 4101847293051640`
   - Click **View Family Details** to navigate to the 12-column operational workspace.

---

## 4. FSM Workflow Lifecycle & Role Hierarchy

The PAF census lifecycle is governed by a strict, unidirectional 4-State Finite State Machine (`PAF_FAMILY_CENSUS`):

```mermaid
flowchart LR
    INTAKE["<b>PAF_INTAKE</b><br>Role: Colliery Surveyor<br>• Initial Stepper Enrollment<br>• Demographics & PAN attestation"] 
    -->|PAF_SUBMIT_FIELD_SURVEY<br>(Surveyor)| FIELDSURVEY["<b>PAF_FIELDSURVEY</b><br>Role: Colliery Surveyor<br>• Asset Geotagging & Photos<br>• Member Roster Completion"]
    
    FIELDSURVEY -->|PAF_FORWARD_VERIFICATION<br>(Surveyor)| VERIFICATION["<b>PAF_VERIFICATION</b><br>Role: Area Land Officer<br>• Statutory Document Scrutiny<br>• PAN Physical/DB Stamping"]
    
    VERIFICATION -->|PAF_LOCK_CENSUS_RECORD<br>(Area GM)| LOCKED["<b>PAF_LOCKED</b><br>Role: Area General Manager<br>• CR-80 Digital Card Generation<br>• Trigger M7/M10 Event (CENSUS_LOCKED)"]

    FIELDSURVEY -.->|PAF_RETURN_TO_INTAKE<br>(Correction)| INTAKE
    VERIFICATION -.->|PAF_RETURN_TO_SURVEY<br>(Discrepancy)| FIELDSURVEY
```

### 4.1 State 1: `PAF_INTAKE` (Colliery Surveyor)
- **Assigned Role**: `Surveyor`
- **Activities**: Household basic intake, PAN auto-attestation, baseline cutoff date validation.
- **Forward Action**: `PAF_SUBMIT_FIELD_SURVEY` (or `FORWARD`).
- **Guards**: None. Moves smoothly to field survey once preliminary intake is saved.

### 4.2 State 2: `PAF_FIELDSURVEY` (Colliery Surveyor)
- **Assigned Role**: `Surveyor`
- **Activities**: Door-to-door ground verification, dwelling plinth measurements, asset photo geotagging, family member roster completion.
- **Forward Action**: `PAF_FORWARD_VERIFICATION` (or `FORWARD`).
- **Guards**:
  - `pafAssetsRecorded`: Household must have at least one active asset recorded.
  - `pafNoUnresolvedFlaggedAssets`: Any asset marked `FLAGGED` by satellite freeze-diff must carry an officer justification note.
  - `checklistComplete`: Mandatory survey checklist items must be signed off.
  - **Crucial Workflow Contract**: Notice that `pafPanVerified` is **deliberately NOT** a guard on this transition! Surveyors are empowered to submit field surveys to Area Land Officers without premature verification blockers.

### 4.3 State 3: `PAF_VERIFICATION` (Area Land Officer)
- **Assigned Role**: `Area Land Officer`
- **Activities**: Formal statutory review of field sheets, title deeds, Khatian RoR, and caste/BPL certifications.
- **Identity Stamping**:
  - If the PAN was auto-attested in Step 1, `pan_verified` is already `true`.
  - If manually submitted, the Area Land Officer compares the physical PAN scan against the field dossier and stamps verification (`pan_verified = true`, `pan_verified_by = actor`, `pan_verified_ts = now`).
- **Forward Action**: `PAF_LOCK_CENSUS_RECORD` (or `FORWARD`).
- **Return Action**: `PAF_RETURN_TO_SURVEY` (or `RETURN`) if any cadastral discrepancy or unauthorized structure is detected.

### 4.4 State 4: `PAF_LOCKED` (Area General Manager)
- **Assigned Role**: `Area General Manager`
- **Terminal State**: Permanent statutory seal. Immutability locks are activated.
- **Enforced Guards**:
  - `pafPanVerified`: Enforces that `pan_verified === true` (Contract C9).
  - `pafMembersVerified`: Household roster must contain $\ge 1$ verified member.
  - `pafAssetsRecorded`: Immovable asset inventory must be complete.
  - `pafNoUnresolvedFlaggedAssets`: Zero unresolved satellite discrepancies.
  - `checklistComplete`: All dynamic checklist clearance rules must be marked passed.
- **Automated Domain Reactions**:
  1. Sets `paf_family.census_state = 'LOCKED'`.
  2. Executes `GeneratePafCardUseCase`, generating the official **CR-80 Digital PAF Identity Card** (`FULL` version) in `paf.paf_card`.
  3. Records milestone `PAF_MILESTONES.LOCKED` in `master.manual_milestone`.
  4. Publishes event `CENSUS_LOCKED` via `EventBus`, immediately provisioning the family record in:
     - **Module 07 (R&R Asset Payroll)**: Unlocking R&R cash entitlement computation.
     - **Module 10 (Resettlement Colony)**: Unlocking colony plot reservations.

---

## 5. Digital PAF Card Specifications & Print Docket Sheets

Upon reaching `PAF_LOCKED` status, the system provides high-security digital identity credentials:

### 5.1 CR-80 Digital PAF Identity Card (`PafDigitalCard`)

> 📸 **Screenshot Placeholder**: CR-80 Digital PAF Identity Card Modal  
> *Visual Description*: Front and back preview of the CR-80 card. Front displays: Coal India / ECL emblem, card number (`ECL/PAF/2026/0042`), Family Head name, category (`DISPLACED PAF`), mouza, and high-density QR code. Back displays: Family roster summary, 16-digit security identifier, and Area GM digital signature seal.  
> *File Path*: `usermanual/screenshots/m06_digital_paf_card_cr80.png`

- **Physical Dimensions**: Exact international standard CR-80 specifications:
  $$\text{Width} = 85.60\text{ mm} \times \text{Height} = 53.98\text{ mm}$$
- **Front Face Elements**:
  - Enterprise Header: Subsidiary Name (e.g., *Eastern Coalfields Limited*), Ministry of Coal emblem.
  - Alphanumeric Card Number: Format `[SUBSIDIARY]/PAF/[YEAR]/[SEQUENCE]`.
  - Family Head Portrait & Name.
  - Statutory Classification: `DISPLACED PAF (Category A)` or `AFFECTED PAF (Category B)`.
  - Cadastral Coordinates: District, Block, Mouza (LGD Code), J.L. Number.
  - High-Density QR Code: Encodes cryptographic verification payload.
- **Reverse Face Elements**:
  - Adult Unit Summary: Total living members, count of major adult units ($\ge 18$).
  - 16-Digit Security Identifier: Displayed in 4 bold chunks (e.g., `4101 8472 9305 1640`).
  - Statutory Legal Footnote: *Issued under Section 3(c) CBA Act 1957 & RFCTLARR Act 2013*.
  - Digital Stamp & Signature of Area General Manager.

### 5.2 A4 Statutory Print Docket Sheet (`PafCardPrintSheet`)

For distribution to rural land losers during formal Gram Sabha ceremonies:

- The system generates an official **A4 Print Docket Sheet** containing:
  - Official colliery notification preamble.
  - Exact front and back cut-out templates with cut-guideline scissors marks.
  - Comprehensive family member roster table.
  - Immovable asset valuation summary.
  - Direct Benefit Transfer (DBT) bank mandate confirmation.

---

## 6. Statutory Acquisition Mode-Wise Protocols

Demographic census requirements and cutoff dates are legally anchored to the statutory acquisition regime:

```mermaid
flowchart TD
    CENSUS["<b>Demographic Census Intake</b>"] --> REGIME{"<b>Acquisition Regime</b>"}
    
    REGIME -->|Mode 1: CBA Act 1957| CBA_CENSUS["<b>CBA Census Protocol (CIL 2012)</b><br>• Cutoff date: Date of physical survey notification<br>• Separate unit: Major unmarried son/daughter ≥ 18<br>• Direct linkage to CIL employment quota & plot allotment"]
    
    REGIME -->|Mode 2: RFCTLARR Act 2013| RFCTLARR_CENSUS["<b>RFCTLARR Section 16 Census</b><br>• Cutoff date strictly Section 11 preliminary gazette date<br>• Conducted under supervision of State R&R Administrator<br>• Mandatory Gram Sabha public review & objection hearings"]
    
    REGIME -->|Mode 6: Direct Purchase| DP_CENSUS["<b>Direct Purchase Census Protocol</b><br>• Voluntary demographic enumeration<br>• Focus on identifying physically displaced tenant families<br>• Commercial relocation package agreed via Bikrinama"]
```

### 6.1 Mode 1: CBA Act 1957 Census Specifics
- **Governing Policy**: Coal India Limited Rehabilitation & Resettlement Policy 2012.
- **Statutory Cutoff Date**: Fixed as the date on which colliery management formally notified the village of the physical socio-economic survey.
- **Adult Unit Recognition**: Major unmarried sons and daughters who attained 18 years on or before the cutoff date are recognized as independent units (Clause 4.2).

### 6.2 Mode 2: RFCTLARR Act 2013 Census Specifics
- **Statutory Mandate (Section 16)**: The Administrator for Rehabilitation and Resettlement conducts a comprehensive demographic survey within the notified acquisition boundary.
- **Cutoff Date**: Strictly the date of publication of the preliminary notification under Section 11 in the Official Gazette. Any person attaining 18 after this date remains a dependent minor.
- **Gram Sabha Appraisal**: The draft census list must be read aloud in a special meeting of the Gram Sabha in PESA (Scheduled) areas.

### 6.3 Mode 6: Direct Purchase Relocation Census
- **Framework**: Where private commercial sale displaces 5 or more households, CIL corporate policy mandates a full socio-economic census to ensure relocation rights are settled prior to execution of the Bikrinama deed.

---

## 7. Field Edge Cases & Statutory Exception Protocols

### Edge Case 6.1: Joint Family Artificial Split / Fake Ration Card Fragmentation
- **Field Scenario**: Prior to the census cutoff date, a father and his 3 adult sons present 4 newly issued ration cards claiming they reside in separate households within a single mud dwelling, demanding 4 separate resettlement colony plots.
- **Statutory Rule**: CIL R&R Policy Clause 4.1 defines a family as individuals sharing a single common mess/hearth and dwelling unit.
- **COALRR Protocol**:
  1. The Surveyor inspects physical cooking hearths and records `Number of Separate Kitchens / Hearths`.
  2. Requires uploading geotagged photographs of the distinct cooking hearths.
  3. Cross-references historical electricity meters (must have distinct consumer numbers prior to notification date).
  4. If unproven: The system consolidates the members into a single primary PAF household under the father, while marking the adult sons as **Dependent Major Units** (eligible for employment nomination pool in Module 09, but barred from multiple colony house plots).

### Edge Case 6.2: Migrant Laborers & Returning Adult Family Members
- **Field Scenario**: An adult son was working in a textile mill during the door-to-door survey. When he returns 4 months later, he is missing from the locked census roster and demands enrollment.
- **Statutory Rule**: Genuine residents temporarily absent for seasonal employment cannot be deprived of statutory rights.
- **COALRR Protocol (DEC-17 Census Amendment Chain)**:
  1. The Area Land Officer opens the locked PAF record and clicks **Unlock for Amendment**.
  2. Enter Member Particulars: Full name, DOB, PAN, Aadhaar.
  3. Upload proof of ancestral residency prior to cutoff date: (a) Voter ID Card issued $\ge 1$ year prior, (b) Village Gram Pradhan Certificate, (c) School Leaving Certificate.
  4. The request is routed to the **Area Land Officer** for endorsement.
  5. The system issues an amended PAF card with version `FULL-V2`, integrating the member without altering previously verified data.

### Edge Case 6.3: Vulnerable Non-Titleholder Homestead Dwellers (Customary Occupants)
- **Field Scenario**: 15 landless tribal families have inhabited mud huts on the margin of a colliery leasehold for 25 years without registered title deeds or khatians.
- **Statutory Mandate**: Under RFCTLARR Second Schedule / CIL Policy Clause 7, non-titleholders residing for at least 3 years prior to notification are entitled to resettlement assistance.
- **COALRR Protocol**:
  1. Set Category: `NON_TITLEHOLDER_CUSTOMARY_OCCUPANT`.
  2. The system bypasses Khatian RoR validation.
  3. Prompts for **3-Year Continuous Possession Proof**: (a) Voter Identity Card, (b) Electricity / BPL Ration Card, or (c) BDO certification.
  4. The family is formally classified as **Displaced PAF (Category C: Non-Titleholder)**, unlocking house construction grants and subsistence allowances while preventing fraudulent title claims on the land.

---

## 8. Common Errors & Troubleshooting Matrix

| Error Code / Message | Root Cause | Practical Resolution Step |
| :--- | :--- | :--- |
| `ERR_HOF_MISSING` | Census record has no member designated as 'Head of Family'. | Open the Family Roster. Check the radio button next to the primary earning member or elder designating them as HoF. |
| `ERR_BR01_JOB_ALREADY_CONSUMED` | An adult member's PAN was flagged with prior coal employment (BR-01). | Check the Central Entitlement Ledger. This specific member cannot be nominated for employment in Module 09. You may remove the member or mark them as disqualified. |
| `ERR_INVALID_PAN_FORMAT` | Entered PAN does not match the 10-character statutory format (`AAAAA9999A`). | Verify the member's physical PAN card. Re-type the exact 10 alphanumeric characters. |
| `PAN already exists in this proposal ({pafId})` | Same PAN entered twice within the same proposal (`DUPLICATE_IN_PROPOS`). | Open the existing PAF record indicated in the error message. Update the existing record rather than creating a duplicate. |
| `CANNOT_LOCK_UNVERIFIED_MEMBERS` | Area GM attempted to lock census while identity checks were pending. | Ensure the Area Land Officer has conducted statutory review and stamped `pan_verified: true` before executing final lock. |
| `FLAGGED assets require officer justification before lock` | Satellite freeze-diff flagged a structure constructed after cutoff date without officer justification. | Open the Assets tab. Click 'Justify Asset' on the flagged row. Record field inspection notes and reasons why structure is admissible. |
| `ERR_CUTOFF_AGE_CALCULATION` | Member's calculated age does not align with matriculation birth certificate. | Re-enter Date of Birth strictly as recorded in school certificate. System recalculates cutoff age dynamically. |

---

*Proceed to [Module 07: R&R Asset Payroll](./M07_RnR_Asset_Payroll.md) to calculate statutory rehabilitation cash packages.*
