# Module 06: Project Affected Family (PAF) Census & Demographics

Welcome to the operational manual for **Module 06: PAF Census**.

This module manages the statutory demographic survey, household enumeration, family roster composition, and socio-economic categorization of Project Affected Families (PAFs). It ensures every displaced and affected family is accounted for under the **National Rehabilitation & Resettlement Policy (NRRP 2007)**, **RFCTLARR Act 2013**, and **Coal India Limited (CIL) R&R Policy 2012**.

---

## 1. Module Overview & Statutory Invariants

### 1.1 Purpose
Module 06 enables Colliery Welfare Officers, Revenue Inspectors, and Project Officers to:
1. Conduct and record comprehensive door-to-door socio-economic household surveys in acquisition-affected villages.
2. Establish the **Family Head (HoF)** and enumerate all living family members (Spouse, Sons, Daughters, Dependent Parents, Minor Dependents).
3. Record statutory adult entitlements (Major unmarried sons/daughters $\ge 18$ years treated as separate units under CIL R&R Policy).
4. Survey residential dwellings, plinth dimensions, construction materials, and sanitation assets.
5. Strictly classify households into statutory categories under **BR-46**:
   - **Displaced PAF (PDF)**: Families losing their primary dwelling/homestead residence and physically displaced.
   - **Affected PAF (PAF)**: Families losing agricultural/commercial land or livelihood, but whose residential house remains unacquired.
6. Verify Permanent Account Numbers (PAN) and Aadhaar for all adult members under **BR-01 (1-Job-per-PAN Anti-Fraud Check)**.
7. Execute the **PAF Census Lock Protocol (BR-18)**, generating permanent digital PAF Identity Cards (`paf.paf_card`) required for Module 07 (R&R Payroll) and Module 10 (Resettlement Colony).

### 1.2 Key Statutory & System Invariants
- **BR-18 (PAF Census Lock Prerequisite)**: R&R statutory cash packages and colony plots can only be computed or disbursed when the corresponding PAF record in `paf.paf_family` is in **`LOCKED`** status.
- **BR-46 (Displaced vs Affected Distinction)**: Only families verified as **Displaced** (`is_displaced = true` due to homestead loss) are eligible for Resettlement Colony house plot allotment (Module 10) or shifting allowances. Affected families are entitled strictly to land compensation and economic rehabilitation.
- **BR-01 (1-Job-per-PAN Lifetime Check)**: Every adult family member's PAN is checked in real time against the national entitlement ledger. Any PAN already associated with colliery employment is flagged and disqualified from future employment nominations.

---

## 2. Prerequisites & User Permissions

| Operational Step | Authorized Roles | Required Permission | Menu Navigation Path |
|:---|:---|:---|:---|
| View PAF Census Directory | Welfare Officer, Surveyor, Revenue Officer, AGM | `paf.view` | Sidebar > **PAF Census** (`/paf-census`) |
| Register New Household / PAF | Colliery Welfare Officer, Revenue Inspector | `paf.create` | Sidebar > **PAF Census** > **+ New Family** (`/paf-census/new`) |
| Add Members & Demographic Data | Welfare Officer, Land Clerk | `paf.member.manage` | Family Detail > **Family Roster** |
| Record Dwelling & Asset Survey | Certified Surveyor, Valuer | `paf.dwelling.edit` | Family Detail > **Dwelling & Homestead** |
| Run PAN & Identity Gate Check | Revenue Officer, Welfare Officer | `paf.verify.identity` | Family Detail > **Identity Verification** |
| Execute Census Lock & Issue Card | Area Revenue Officer, Area General Manager | `paf.lock` | Family Detail > **Lock Census Record** |

---

## 3. Step-by-Step Operational Instructions

### Step 3.1: Navigating to the PAF Census Directory

1. Log in with your **Welfare Officer** or **Revenue Inspector** credentials.
2. Click **PAF Census** in the left sidebar menu (`/paf-census`).
3. The **PAF Master Register** appears, grouping families by Project and Mouza.

> 📸 **Screenshot Placeholder**: PAF Master Census Directory Screen
> *Visual Description*: Data table showing columns: PAF Reference Code, Family Head Name, Mouza, Displaced/Affected Status badge (Orange for Displaced, Blue for Affected), Adult Members Count, Lock Status (Draft/Locked), and Action buttons.
> *File Path*: `usermanual/screenshots/m06_paf_directory.png`

---

### Step 3.2: Registering a New Household (Family Head Intake)

To register a newly surveyed family in an acquisition zone:

1. Click the top-right button: **+ New Family Record**.
2. The **Household Registration Wizard** opens:

> 📸 **Screenshot Placeholder**: Household Basic Intake Screen
> *Visual Description*: Registration card with inputs for: Parent Proposal, Mouza, House/Door Number, Head of Family (HoF) Full Name, Social Category (SC / ST / OBC / General), Vulnerability Status (BPL / Differently Abled / Widow), and Mobile Number.
> *File Path*: `usermanual/screenshots/m06_create_paf_modal.png`

3. **Fill in Basic Household Details**:
   - **Associated Land Proposal**: Select the published proposal (e.g., `PROP-ECL-SAL-2026-004`).
   - **Mouza / Village**: Select the revenue village.
   - **Door / House Survey Number**: Enter physical census marking (e.g., `HH-ALK-042`).
   - **Head of Family (HoF) Name**: Enter full legal name (e.g., *Shri Ramcharan Mahato*).
   - **Social Category**: Select `Scheduled Caste (SC)`, `Scheduled Tribe (ST)`, `Other Backward Class (OBC)`, or `General`.
   - **Vulnerability Indicators**: Check all that apply:
     - [ ] Below Poverty Line (BPL) Card Holder.
     - [ ] Differently Abled (PwD) Head or Dependent.
     - [ ] Woman-Headed Household (Widow / Single Mother).
     - [ ] Elderly / Senior Citizen ($\ge 65$ years).
4. Click **Create Household Record**.
5. The system generates a unique identifier (e.g., `PAF-2026-SAL-0012`) with status `DRAFTING`.

---

### Step 3.3: Enrolling Family Members & Establishing Major Units

Under statutory R&R policy, every adult son or unmarried daughter above 18 years is treated as an independent adult unit for employment eligibility:

1. Open the created PAF record and select the **Family Roster** tab.
2. The Head of Family is listed as Member #1. Click **+ Add Family Member**.

> 📸 **Screenshot Placeholder**: Family Member Roster Enrollment Dialog
> *Visual Description*: Modal with fields: Member Name, Relationship to HoF (Spouse, Son, Daughter, Father, Mother), Date of Birth, Gender, Marital Status, Educational Qualification, Aadhaar Number, and PAN.
> *File Path*: `usermanual/screenshots/m06_add_member_modal.png`

3. **Enter Member Particulars**:
   - **Full Legal Name**: As per Aadhaar / School Certificate.
   - **Relationship to Head**: e.g., `Son`.
   - **Date of Birth**: Pick from calendar (e.g., `12-Aug-2002`).
   - **Age on Cutoff Date**: Auto-calculated by system (e.g., `23 Years`).
   - **Marital Status**: `Married`, `Unmarried`, `Widowed`, or `Divorced`.
   - **Permanent Account Number (PAN)**: Enter 10-digit PAN.
   - **Aadhaar Number**: Enter 12-digit number (masked on screen for privacy).
4. **Automated Adult Unit Evaluation**:
   - If Age $\ge 18$: System marks: `Major Member — Separate Entitlement Unit (CIL R&R Policy Clause 4.2)`.
5. Click **Save Member**.
6. Repeat for all living residents under the common mess/hearth.

---

### Step 3.4: Recording Dwelling & Homestead Asset Survey

To determine whether the family is legally **Displaced** or merely **Affected**:

1. Click on the **Dwelling & Homestead** tab.
2. Click **Record Dwelling Details**.

> 📸 **Screenshot Placeholder**: Dwelling & Homestead Inspection Screen
> *Visual Description*: Form card with options: 'Is residential dwelling acquired?' (Yes/No toggle), Plinth Area (sq. ft.), Roof/Wall Construction Type, Number of Rooms, Electricity Connection Status, and GPS Geotag coordinate inputs.
> *File Path*: `usermanual/screenshots/m06_dwelling_survey.png`

3. **Answer Statutory Displacement Questions**:
   - **Is the primary residential house located within the acquired boundary?**: Toggle to `YES` or `NO`.
   - *If YES*:
     - Enter Plinth Area: e.g., `650 sq. ft.`.
     - Construction Type: Select `Kutcha`, `Pucca`, or `Semi-Pucca`.
     - Upload geotagged color photograph of the family standing in front of the dwelling.
     - The system classifies the household as: **`DISPLACED PAF (Category A)`**.
   - *If NO (only agricultural/waste land acquired)*:
     - The system classifies the household as: **`AFFECTED PAF (Category B)`**.
4. Click **Save Dwelling Assessment**.

---

### Step 3.5: Mandatory Identity Verification & Anti-Fraud PAN Check (BR-01)

Before a census record can be locked, all adult members must pass the automated cryptographic identity gate:

1. Select the **Identity & Integrity Gates** tab.
2. Click the blue button: **Run Comprehensive Identity & PAN Verification**.

> 📸 **Screenshot Placeholder**: Anti-Fraud Identity Gate Verification Screen
> *Visual Description*: Verification console showing table of all enrolled adult members, PAN status badge, 'Check BR-01 Entitlement Ledger' spinner, and results column showing 'CLEAN (0 Prior Jobs)' or 'FLAGGED (Prior Job Found)'.
> *File Path*: `usermanual/screenshots/m06_identity_check_matrix.png`

3. **What happens behind the scenes**:
   - For every member, the system derives the deterministic hash:
     $$\text{pan\_hash} = \text{SHA256}(\text{'PAN:'} + \text{UPPER}(\text{TRIM}(\text{pan})))$$
   - The system executes a query against `disbursement.entitlement_ledger` across the entire Coal India enterprise database.
   - If a member has already secured employment under a land acquisition scheme in ECL, BCCL, CCL, SECL, etc., the system raises a red flag: `ERR_PAN_ALREADY_CONSUMED_JOB`.
   - If all members are clean, a green banner appears: `All Adult Units Cleared for Entitlement Registration`.

---

### Step 3.6: Executing the Census Lock Protocol & Issuing PAF Cards (BR-18)

Once the household roster, dwelling status, and identity gates are 100% verified:

1. In the Action Dock, click **Lock PAF Census Record**.
2. The **Census Lock Confirmation Dialog** appears:

> 📸 **Screenshot Placeholder**: PAF Census Lock Confirmation Modal
> *Visual Description*: Modal with checklist affirming: 1. Door-to-door survey completed, 2. All adult members enrolled, 3. Displaced status certified by Revenue Inspector, and 'Lock Record & Generate PAF Card' button.
> *File Path*: `usermanual/screenshots/m06_lock_paf_modal.png`

3. Enter your official endorsement remarks (e.g., *'Socio-economic survey verified in presence of Gram Pradhan on 10-Feb-2026'*).
4. Click **Confirm & Seal PAF Record**.
5. *Behind the scenes*:
   - The status updates to **`LOCKED`**.
   - The system generates an official **Digital PAF Identity Card** (`paf.paf_card`) with a secure QR code and unique alphanumeric number (e.g., `PAF-CARD-ECL-2026-9041`).
   - The locked PAF record is now immediately available in **Module 07 (R&R Asset Payroll)** to compute cash grants and in **Module 10 (Resettlement Colony)** to earmark residential plots.

---

## 4. Statutory Acquisition Mode-Wise Demographic Census Protocols

Demographic census requirements and cutoff dates are legally anchored to the acquisition mode:

```mermaid
flowchart TD
    CENSUS["<b>Demographic Census Intake</b>"] --> REGIME{"<b>Acquisition Regime</b>"}
    
    REGIME -->|Mode 1: CBA Act 1957| CBA_CENSUS["<b>CBA Census Protocol (CIL 2012)</b><br>• Cutoff date: Date of physical survey notification<br>• Separate unit: Major unmarried son/daughter $\ge 18$<br>• Direct linkage to CIL employment quota & plot allotment"]
    
    REGIME -->|Mode 2: RFCTLARR Act 2013| RFCTLARR_CENSUS["<b>RFCTLARR Section 16 Census</b><br>• Cutoff date strictly Section 11 preliminary gazette date<br>• Conducted under supervision of State R&R Administrator<br>• Mandatory Gram Sabha public review & objection hearings"]
    
    REGIME -->|Mode 6: Direct Purchase| DP_CENSUS["<b>Direct Purchase Census Protocol</b><br>• Voluntary demographic enumeration<br>• Focus on identifying physically displaced tenant families<br>• Commercial relocation package agreed via Bikrinama"]
```

### 4.1 Mode 1: CBA Act 1957 Census Specifics
- **Policy Framework**: Governed by the Coal India Limited Rehabilitation & Resettlement Policy 2012.
- **Cutoff Date**: Fixed as the date on which the colliery management formally notified the village of the physical socio-economic survey.
- **Separate Unit Definition**: Under Clause 4.2 of CIL Policy, major sons and major unmarried daughters who attained 18 years on or before the cutoff date are recognized as independent entitlement units.

### 4.2 Mode 2: RFCTLARR Act 2013 Census Specifics
- **Statutory Mandate (Section 16)**: The Administrator for Rehabilitation and Resettlement appointed by the State Government conducts a comprehensive demographic survey within the notified area.
- **Cutoff Date**: Strictly the date of publication of the preliminary notification under Section 11. Any child turning 18 after this gazette date is deemed a dependent minor.
- **Gram Sabha Appraisal**: Draft census summary must be read aloud in a special meeting of the Gram Sabha in Scheduled Areas (Panchayats Extension to Scheduled Areas — PESA Act).

### 4.3 Mode 6: Direct Purchase Relocation Census
- **Framework**: While private contract sales do not statutory-mandate an R&R census, CIL enterprise sustainability standards mandate that if commercial acquisition will physically displace 5 or more households, a complete census is conducted to avoid post-purchase eviction litigation.

---

## 5. Field Edge Cases & Statutory Exception Protocols in PAF Census

### Edge Case 6.1: Joint Family Artificial Split / Fake Ration Card Fragmentation
- **Symptom**: Three days prior to the census cutoff date, a father and his 3 sons present 4 freshly issued ration cards claiming they live in separate households within the same mud house, demanding 4 separate resettlement colony plots.
- **Statutory Conflict**: CIL R&R Policy Clause 4.1 defines a family as individuals sharing a single common mess/hearth and dwelling unit.
- **COALRR Protocol**:
  1. The Welfare Officer checks the dwelling survey parameters: `Number of Separate Kitchens / Hearths`.
  2. The system executes the **Common Mess Inspection Rule**:
     - Requires uploading a geotagged photo of the distinct physical cooking hearths.
     - Cross-references historical electricity meters (must have distinct consumer numbers prior to notification date).
  3. If unproven: The system consolidates the members into a single primary PAF household under the father, while marking the adult sons as **Dependent Major Units** (eligible for employment nomination pool in Module 09, but barred from multiple colony house plots).

### Edge Case 6.2: Migrant Laborers & Returning Adult Family Members
- **Symptom**: An adult son was working in a textile mill in Surat during the door-to-door survey. When he returns 4 months later, he is missing from the locked census roster and demands enrollment.
- **Statutory Rule**: Genuine residents temporarily absent for seasonal employment cannot be deprived of statutory rights.
- **COALRR Protocol (DEC-17 Census Amendment Chain)**:
  1. Open the locked PAF record and click **Initiate Census Member Enrollment Amendment**.
  2. Enter Member Particulars: Full name, DOB, PAN, Aadhaar.
  3. Upload proof of ancestral residency prior to cutoff date: (a) Voter ID Card issued $\ge 1$ year prior, (b) Village Gram Pradhan Certificate, (c) School Leaving Certificate.
  4. The request is routed to the **Area Revenue Officer** for endorsement.
  5. The system issues an amended PAF card with version `PAF-CARD-ECL-2026-9041-V2`, integrating the member without altering previously verified data.

### Edge Case 6.3: Vulnerable Non-Titleholder Homestead Dwellers (Encroachers)
- **Symptom**: A settlement of 15 landless tribal families has inhabited mud huts on the margin of a colliery leasehold for 25 years without registered title deeds or khatians.
- **Statutory Mandate**: Under RFCTLARR Second Schedule / CIL Policy Clause 7, non-titleholders residing for at least 3 years prior to notification are entitled to resettlement assistance.
- **COALRR Protocol**:
  1. Set Tenancy Category: `NON_TITLEHOLDER_CUSTOMARY_OCCUPANT`.
  2. The system bypasses Khatian RoR validation.
  3. Prompts for **3-Year Continuous Possession Proof**: (a) Voter Identity Card, (b) Electricity / BPL Ration Card, or (c) BDO certification.
  4. The family is formally classified as **Displaced PAF (Category C: Non-Titleholder)**, unlocking house construction grants and subsistence allowances while preventing fraudulent title claims on the land.

### Edge Case 6.4: Polygamous Family Structures & Multiple Wives Entitlement Partition
- **Symptom**: A deceased tribal land loser had two legally recognized customary wives under Santhal customary law, each living in separate quarters with their respective children.
- **Statutory Conflict**: Standard software assumes one spouse per household; forcing one wife to be a dependent of the other causes intense family violence.
- **COALRR Protocol**:
  1. Select Family Head Structure: `CUSTOMARY_POLYGAMOUS_HOUSEHOLD`.
  2. The system creates two linked household sub-entities:
     - `PAF-2026-SAL-0012-A` (Senior Wife Household).
     - `PAF-2026-SAL-0012-B` (Junior Wife Household).
  3. Land compensation and CIL R&R packages are partitioned in accordance with local customary law or Hindu Succession Act Section 10 rules.

### Edge Case 6.5: Fraudulent Minor Adultation & Sham Adoption Deeds
- **Symptom**: A family presents a non-notarized adoption deed claiming a 19-year-old nephew was adopted as their son in 2024 (just before acquisition), solely to capture a CIL mining job.
- **Statutory Protection**: Under the Hindu Adoptions and Maintenance Act 1956, adoption of a child above 15 years is legally void unless registered customary proof exists.
- **COALRR Protocol**:
  1. If relationship is marked `Adopted Son / Daughter`:
  2. The system requires uploading a **Registered Deed of Adoption** executed before the Sub-Registrar.
  3. If the date of adoption is within 2 years of the land acquisition notification date, the system triggers an automatic audit flag: `SUSPECT_PRE_ACQUISITION_ADOPTION`.
  4. The case is referred to the Area Legal Officer for inquiry before the census record can be locked.

---

## 6. Common Errors & Troubleshooting

| Error Code / Message | Root Cause | Practical Resolution Step |
|:---|:---|:---|
| `ERR_HOF_MISSING` | Census record has no member designated as 'Head of Family'. | Open the Family Roster. Check the radio button next to the primary earning member or elder designating them as HoF. |
| `ERR_BR01_JOB_ALREADY_CONSUMED` | An adult member's PAN was flagged with prior coal employment (BR-01). | Check the Central Entitlement Ledger. This specific member cannot be nominated for employment in Module 09. You may remove the member or mark them as disqualified. |
| `ERR_INVALID_PAN_FORMAT` | Entered PAN does not match the 10-character statutory format (`AAAAA9999A`). | Verify the member's physical PAN card. Re-type the exact 10 alphanumeric characters. |
| `CANNOT_LOCK_UNVERIFIED_MEMBERS` | Officer attempted to lock census while identity checks were pending. | Click the 'Run Comprehensive Identity & PAN Verification' button. Ensure all rows show green checks before locking. |
| `ERR_CUTOFF_AGE_CALCULATION` | Member's calculated age does not align with matriculation birth certificate. | Re-enter Date of Birth strictly as recorded in school certificate. System recalculates cutoff age dynamically. |

---

*Proceed to [Module 07: R&R Asset Payroll](./M07_RnR_Asset_Payroll.md) to calculate statutory rehabilitation cash packages.*
