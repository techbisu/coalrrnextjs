# Module 1: Master Data, Cadastral Hierarchy & Project Baseline Setup

This document is the authoritative, step-by-step operational manual for **Module 1 (Master Data, Cadastral Hierarchy & Project Baseline Setup)** of the COALRR platform. 

Module 1 establishes the foundational administrative, spatial, revenue, rate, and project parameters required before any land acquisition proposal can be initiated or submitted under the Coal Bearing Areas (CBA) Act, RFCTLARR Act 2013, or Direct Purchase regimes.

---

## 1. Introduction & Module Prerequisites

### 1.1 Purpose
In COALRR, no land acquisition proposal, compensation claim, or payroll award can exist in isolation. Every transaction references an immutable administrative hierarchy, an authoritative Cadastral Record of Rights (RoR), an active statutory compensation rate catalog, and a board-sanctioned project baseline.

### 1.2 Setup Sequence & Dependency Flow
To ensure data integrity, master data must be created in the exact top-down dependency sequence shown below:

```mermaid
flowchart TD
    subgraph Administrative & Organizational Setup
        S[1. State Master] --> D[2. District Master]
        D --> B[3. Block Master]
        D --> PS[4. Police Station Master]
        S --> AR[5. Area Master]
        AR --> MN[6. Mine / Colliery Master]
    end

    subgraph Revenue Cadastre Setup
        B --> MZ[7. Mouza Master<br>LGD & JL No.]
        MZ --> KT[8. Khatian Master<br>RoR Ledgers]
        KT --> LP[9. Land Plot Master<br>Plot No., Bata, Land Class]
    end

    subgraph Rates & Governance Setup
        AM[Acquisition Modes] --> CR[10. Statutory Comp Rate Config]
        MN --> PM[11. Project Master Wizard]
        MZ --> PM
        PM --> LB[12. Lock Project Baseline]
        PM --> BA[13. Form-XXII Board Deviations]
    end

    subgraph User Scoping
        AR --> US[14. User Scope Assignment]
        MN --> US
    end
```

---

## 2. Administrative & Revenue Hierarchy Setup

All administrative and revenue entities are managed under the **Master Data Administration Workspace** at `/admin/master-data`.

### Required Role & Permissions
- **Permitted Roles:** `Super Administrator`, `ECL Admin`, `Land Officer LRE`
- **Required Permissions:** `*` (Wildcard privilege) or `master.edit`

---

### Step 1: Managing States, Districts, Blocks, and Police Stations

#### 1.1 State Master (`/admin/master-data/state`)
- **Navigation:** Top Navigation Bar > `Admin` > `Master Data` > Click **State Master** card.
- **URL:** `/admin/master-data/state`
- **Actions:**
  1. Click **+ Add State** in the top right corner.
  2. The `MasterFormDialog` modal will appear. Fill in the fields per the dictionary below.
  3. Click **Save State**. A confirmation toast `"State created successfully"` will appear, and the data table will refresh.

##### Field Dictionary — State Master
| Field Label | Form Key | Type | Mandatory? | Description & Validation Rules |
|:---|:---|:---|:---|:---|
| **State LGD Code** | `state_lgd` | Number | **Yes** | Local Government Directory (LGD) code issued by Ministry of Panchayati Raj (e.g., `19` for West Bengal, `20` for Jharkhand). Positive integer. |
| **State Name (English)** | `state_en` | String | **Yes** | Official English state name (e.g., `West Bengal`, `Jharkhand`). Max 100 characters. |
| **Local Vernacular** | `state_loc_vern`| String | Optional | State name in local script (e.g., `পশ্চিমবঙ্গ`, `झारखण्ड`). |
| **Short Code** | `short_code` | String | Optional | 2-letter postal code (e.g., `WB`, `JH`). |
| **Is Active** | `is_active` | Boolean | Optional | Toggle switch. Defaults to `true` (Active). Inactive states cannot be selected in dropdowns. |

---

#### 1.2 District Master (`/admin/master-data/district`)
- **Navigation:** `/admin/master-data/district`
- **Actions:**
  1. Click **+ Add District**.
  2. Select the parent **State** from the searchable autocomplete dropdown.
  3. Enter District LGD Code and District Name.
  4. Click **Save District**.

##### Field Dictionary — District Master
| Field Label | Form Key | Type | Mandatory? | Description & Validation Rules |
|:---|:---|:---|:---|:---|
| **State** | `state_lgd` | Lookup | **Yes** | Searchable autocomplete linked to `master.state`. Select parent state. |
| **District LGD** | `district_lgd` | Number | **Yes** | Unique LGD district code (e.g., `303` for Paschim Bardhaman, `340` for Dhanbad). |
| **District Name** | `district_en` | String | **Yes** | Official district name in English (e.g., `Paschim Bardhaman`). |
| **Is Active** | `is_active` | Boolean | Optional | Toggle switch. Active districts only appear in downstream project cascades. |

---

#### 1.3 Block Master (`/admin/master-data/block`)
- **Navigation:** `/admin/master-data/block`
- **Actions:**
  1. Click **+ Add Block**.
  2. Select **State** (e.g., `West Bengal`).
  3. Select **District** (the district dropdown dynamically filters based on the selected state).
  4. Enter Block LGD Code and Block Name.
  5. Click **Save Block**.

##### Field Dictionary — Block Master
| Field Label | Form Key | Type | Mandatory? | Description & Validation Rules |
|:---|:---|:---|:---|:---|
| **State** | `state_lgd` | Lookup | **Yes** | Cascades to District dropdown (`lookupFrom: 'state'`). |
| **District** | `district_lgd` | Lookup | **Yes** | Filtered by selected State (`dependsOnField: 'state_lgd'`). |
| **Block LGD** | `block_lgd` | Number | **Yes** | Unique LGD block code (e.g., `2754` for Salanpur). Positive integer. |
| **Block Name** | `block_en` | String | **Yes** | Community Development (CD) Block name (e.g., `Salanpur`, `Raniganj`). |
| **Is Active** | `is_active` | Boolean | Optional | Toggle switch. |

---

#### 1.4 Police Station Master (`/admin/master-data/ps`)
- **Navigation:** `/admin/master-data/ps`
- **Actions:**
  1. Click **+ Add Police Station**.
  2. Select **State** and **District**.
  3. Enter PS LGD code and PS Name (e.g., `Kulti PS`, `Barakar PS`).
  4. Click **Save Police Station**.

---

### Step 2: Configuring Operational Areas and Collieries/Mines

Operational mining units must be registered and mapped to their respective administrative state.

#### 2.1 Area Master (`/admin/master-data/area`)
- **Navigation:** `/admin/master-data/area`
- **Actions:**
  1. Click **+ Add Area**.
  2. Select parent **State**.
  3. Enter **Area Code** (unique 2 to 4 uppercase alphanumeric identifier, e.g., `SIT` for Sitarampur, `KND` for Kenda, `SLP` for Salanpur).
  4. Enter **Area Name** (e.g., `Sitarampur Area`).
  5. Enter **Short Name** (used for automatic project and schedule code prefixes).
  6. Click **Save Area**.

##### Field Dictionary — Area Master
| Field Label | Form Key | Type | Mandatory? | Description & Validation Rules |
|:---|:---|:---|:---|:---|
| **State** | `state_lgd` | Lookup | **Yes** | State in which Area headquarters is situated. |
| **Area Code** | `area_cd` | String | **Yes** | Unique primary key (e.g., `SIT`, `MUG`). Case-insensitive unique constraint. |
| **Area Name** | `area_en` | String | **Yes** | Full operational name of the Coal Mining Area. |
| **Short Name** | `short_nm` | String | Optional | 3-to-5 character abbreviation used in document templates and auto-generated codes. |

---

#### 2.2 Mine / Colliery Master (`/admin/master-data/mine`)
- **Navigation:** `/admin/master-data/mine`
- **Actions:**
  1. Click **+ Add Mine**.
  2. Select **State**.
  3. Select **Area** (filtered automatically by the selected State).
  4. Enter **Mine Code** (unique identifier, e.g., `DAM` for Damagoria, `DBC` for Dabur Colliery).
  5. Enter **Mine Name** (e.g., `Damagoria Colliery / OCP`).
  6. Ensure **Is Active** is toggled to `true`.
  7. Click **Save Mine**.

##### Field Dictionary — Mine Master
| Field Label | Form Key | Type | Mandatory? | Description & Validation Rules |
|:---|:---|:---|:---|:---|
| **State** | `state_lgd` | Lookup | **Yes** | Parent state. |
| **Area** | `area_cd` | Lookup | **Yes** | Searchable autocomplete filtered by selected State. |
| **Mine Code** | `mine_cd` | String | **Yes** | Unique colliery code (e.g., `DAM`). Max 20 characters. |
| **Mine Name** | `mine_en` | String | **Yes** | Formal colliery/mine name. Max 100 characters. |
| **Is Active** | `is_active` | Boolean | Optional | Toggle switch. Inactive mines cannot be bound to new projects. |

---

### Step 3: Setting up Mouzas (Revenue Village Units)

Mouzas represent the fundamental revenue cadastral jurisdiction in West Bengal and Jharkhand. Every land plot belongs to exactly one Mouza.

- **Navigation:** `/admin/master-data/mouza`
- **Actions:**
  1. Click **+ Add Mouza**.
  2. Select **State** (e.g., `West Bengal`).
  3. Select **District** (e.g., `Paschim Bardhaman`).
  4. Select **Block** (e.g., `Salanpur`).
  5. Enter **Mouza LGD Code** (e.g., `324501`).
  6. Enter **Mouza Name** (e.g., `Damagoria`).
  7. Enter **JL Number** (Jurisdiction List Number, e.g., `JL No. 14`).
  8. Click **Save Mouza**.

##### Field Dictionary — Mouza Master
| Field Label | Form Key | Type | Mandatory? | Description & Validation Rules |
|:---|:---|:---|:---|:---|
| **State** | `state_lgd` | Lookup | **Yes** | Parent State. |
| **District** | `district_lgd` | Lookup | **Yes** | Filtered by State. |
| **Block** | `block_lgd` | Lookup | **Yes** | Filtered by District. |
| **Mouza LGD** | `mouza_lgd` | Number | **Yes** | Unique Ministry LGD Code for the revenue village. Primary Key. |
| **Mouza Name** | `mouza_en` | String | **Yes** | Name of the Mouza as recorded in District Land Records (e.g., `Damagoria`). |
| **JL Number** | `jl_no` | String | Optional | Statutory Jurisdiction List (JL) number assigned by State Revenue Department. |
| **Is Active** | `is_active` | Boolean | Optional | Toggle switch. Defaults to `true`. |

---

### Step 4: Maintaining Khatians and Land Plots (RoR Cadastre)

To enable automated claim validation in Module 3, the Cadastral Record of Rights (RoR) ledger must be maintained in `master.khatian`, `master.land_plot`, and `master.khatian_share`.

#### 4.1 Land Plot Record Requirements
Each land plot represents a physical cadastral parcel:
- **Table:** `master.land_plot`
- **Composite Unique Invariant:** `(mouza_lgd, plot_ty, plot_number, bata_no)` — prevents duplicate plot registration.
- **Plot Types (`plot_ty`):**
  - `RS`: Revisional Settlement
  - `LR`: Land Reforms Settlement
  - `CS`: Cadastral Survey
- **Bata Number (`bata_no`):** Fractional or sub-plot notation (e.g., `/1`, `/A`). Defaults to empty string `""` if not a bata plot.
- **Total RoR Area (`total_ror_area`):** Recorded area in standard **Acres** with 4 decimal places (e.g., `1.4500` acres).
- **Land Classification (`land_type`):**
  - `TENANCY`: Private agricultural / homestead land (Raiyati).
  - `GOVT`: State or Central Government land (Khas Mahal, Gair Mazarua).
  - `FOREST`: Reserved or Protected Forest land.
  - `PATTA`: Vested land leased to landless families under government patta schemes.

#### 4.2 Khatian Shareholding & Land Loser Mapping
- Every Khatian (`master.khatian`) holds one or more plots linked via `master.khatian_plot`.
- Landowners (`master.land_owner`) are registered with Full Name, Guardian Name, Aadhaar Hash, PAN, and Bank Details.
- Individual ownership shares are recorded in `master.khatian_share` (`share_acres` and `status = 'ACTIVE'`).
- **The Golden Invariant (BR-9):**
  $$\sum \text{share\_acres} \equiv \text{total\_ror\_area}$$
  The sum of individual shares in a Khatian must precisely equal the total plot area. Any discrepancy triggers a validation warning during claim scrutiny.

---

## 3. Project Master Setup & Baseline Governance

Project Master governance is located at `/projects`. It establishes the physical, financial, and employment limits for each coal mining project.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Create Mining Project Wizard
    DRAFT --> DRAFT: Edit details, upload Project Report (PR)
    DRAFT --> LOCKED: Execute Lock Baseline Dialog
    note right of LOCKED
        Baseline is IMMUTABLE.
        - Land Ceiling Enforced
        - Budget Ceiling Enforced
        - Employment Quota Locked
    end note
    LOCKED --> FORM_XXII_DEVIATION: Proposal exceeds baseline
    FORM_XXII_DEVIATION --> LOCKED: Board Approval Recorded
```

### Required Role & Permissions
- **Permitted Roles:** `Project Agent`, `Colliery Manager`, `Area Land Officer`, `Area General Manager`, `Super Administrator`
- **Required Permissions:** 
  - View projects: `project.view`
  - Create/Edit projects: `project.create`, `project.edit`
  - Lock Baselines: `project.lock` (Restricted to Area GM, GM LRE, and Super Administrator)

---

### Step 1: Creating a Mining Project via Wizard

- **Navigation:** Left Sidebar > **Projects & Baselines** (`/projects`).
- **Action:** Click the primary blue button **+ New Project** in the upper right header.
- The 4-step **Project Wizard Form** (`ProjectWizardForm`) will open.

#### Step 1.1: Project Identity & Administrative Jurisdiction
1. **Project Name (`proj_nm`):** Enter the full sanctioned mining project name (e.g., `Damagoria Open Cast Project Expansion`).
2. **ECL Project Code (`ecl_proj_cd`):** Enter the internal corporate project reference (e.g., `ECL/SIT/DAM/2026/01`).
3. **Area (`area_cd`):** Select the operating Area from the dropdown (e.g., `Sitarampur Area`).
   - *Automated Effect:* The system automatically populates the `state_lgd` and generates a preview of the Project Code: `${State}${Area}${Mine}0001`.
4. **Primary Colliery/Mine (`mine_cd`):** Select the parent mine (e.g., `Damagoria Colliery`).
5. **Combo Project Toggle (`is_combo_project`):** Toggle `ON` if the mining lease spans multiple contiguous collieries. When enabled, select additional mines in the **Linked Mines (`linked_mine_codes`)** multi-select box.
6. **Administrative Jurisdiction:**
   - **District (`district_lgd`):** Select district.
   - **Blocks (`block_lgds`):** Multi-select blocks covered by the mining lease.
   - **Mouzas (`mouza_lgds`):** Multi-select all revenue villages (Mouzas) encompassed by the project boundary.
7. Click **Next Step →** to proceed to Land Breakdown.

---

#### Step 1.2: Land Breakdown & Baseline Allocations
This step enforces the dual classification of project land: **Type-Wise Baseline** and **Use-Wise Operational Allocation**.

##### Type-Wise Approved Land (in Acres, Decimal 12,4)
Enter the approved acreage per land category according to the Project Report (PR) / Feasibility Report (FR):
- **Approved Tenancy Area (`approved_tenancy_area`):** Total Raiyati / private land to be acquired.
- **Approved Govt Area (`approved_govt_area`):** Total revenue / government vested land.
- **Approved Patta Area (`approved_patta_area`):** Total land leased under patta.
- **Approved Forest Area (`approved_forest_area`):** Total forest area requiring MoEFCC Stage-I/II forest clearance.
- *Automatic Sum:* The wizard automatically calculates and displays:
  $$\text{Total Land Limit} = \text{Tenancy} + \text{Govt} + \text{Patta} + \text{Forest}$$

##### Use-Wise Operational Allocations (in Acres)
Enter the operational surface usage breakdown:
- **Excavation Area (`approved_excavation_area`):** Main quarry void.
- **Safety Zone Area (`approved_safety_zone_area`):** Blasting safety buffer perimeter.
- **Overburden Dump Area (`approved_ob_dump_area`):** External and internal OB dump yards.
- **Infrastructure Area (`approved_infra_area`):** Coal Handling Plant (CHP), railway siding, workshops, offices.
- **Diversion Area (`approved_diversion_area`):** Public road, river, or nallah diversions.
- **Rehabilitation Area (`approved_rehab_area`):** Resettlement colonies and township.

Click **Next Step →** to proceed to Financial & Employment Ceilings.

---

#### Step 1.3: Financial Budget & Employment Ceilings
1. **Land Compensation Budget (`land_budget`):** Enter the sanctioned land acquisition budget in Indian Rupees (INR) (e.g., `₹ 35,00,00,000` for ₹ 35 Crores).
2. **Rehabilitation & Resettlement Budget (`rr_budget`):** Enter the sanctioned R&R financial allocation in INR (e.g., `₹ 15,00,00,000`).
3. *Auto-calculated Budget Ceiling:* The system automatically computes:
   $$\text{Total Budget Ceiling} = \text{Land Budget} + \text{R\&R Budget}$$
4. **Sanctioned Employment Quota (`sanctioned_employment_count`):** Enter the maximum number of direct employment opportunities sanctioned by CIL/Subsidiary Board under the R&R Policy for land losers (e.g., `120` jobs).
5. Click **Next Step →** to proceed to Review & Document Attachment.

---

#### Step 1.4: Review & Board Sanction Document Attachment
1. **Document Uploader (`pr_doc_id`):** 
   - Drag and drop or browse to upload the approved Project Report (PR), Feasibility Report (FR), or Board Sanction Letter (PDF format, max 50 MB).
   - The file is cryptographically hashed and linked to the project entity.
2. Review the summary of project details, total acreage, budget ceiling, and job quotas.
3. Click **Submit & Create Project**.
4. A success toast `"Project created successfully"` will appear, and you will be redirected to the Project Detail view.

---

### Step 2: Locking Project Baselines (`LockBaselineDialog`)

> **CRITICAL OPERATIONAL NOTICE:**
> Locking a baseline is an **irreversible action**. Once locked, the baseline parameters (Total Land Limit, Budget Ceiling, Employment Quota) become strictly immutable. All downstream Module 2 acquisition proposals and Module 4 compensation payrolls bind to this baseline.

#### When to Lock a Baseline
A baseline should be locked immediately after formal Subsidiary Board approval or CIL sanction of the Project Report.

#### Step-by-Step Procedure to Lock Baseline:
1. Navigate to `/projects` and select the target project from the list.
2. In the Project Header, verify that the status badge indicates `DRAFT` or `UNLOCKED`.
3. Click the **Lock Baseline** button (displaying a padlock icon `🔒`).
4. The **Lock Baseline Modal** (`LockBaselineDialog`) will open with a red warning banner:
   > *"This action is irreversible. Once locked, the project baseline becomes immutable and downstream modules bind to it."*
5. Complete the confirmation inputs:
   - **Approval Reference Number (`approvalRefNo`):** Enter the formal Board Resolution number or Ministry Sanction Order (e.g., `ECL/BOARD/RES/2026/842`).
   - **Approval Date (`approvalDate`):** Select the exact date of Board sanction using the calendar picker.
   - **Verification Confirmation (`confirmName`):** Type the project name **exactly as shown** on screen. The confirm button remains disabled until the typed string matches the project name character-for-character.
6. Click **Confirm & Lock Baseline**.
7. The system updates `master.project.locked_at` to the current UTC timestamp, creates an audit log entry, and updates the UI status badge to a bold green **LOCKED** indicator.

---

### Step 3: Managing Form-XXII Board Deviation Approvals

Under Coal India governance rules, if an acquisition proposal requires land or expenditure exceeding the locked project baseline, it triggers a **Baseline Deviation Warning**. 

To process such proposals, the subsidiary must accord a formal **Form-XXII Board Deviation Approval**.

#### Viewing and Registering Form-XXII Approvals:
- **Location:** Project Detail Page > Section: **Board Deviation Approvals (Form-XXII)** (`ProjectBoardApprovals`).
- When a proposal exceeds limits during Module 2 submission, an alert tile appears in this section displaying:
  - Schedule Code & Proposal Title
  - Excess Acreage / Excess Expenditure
  - Downstream Workflow Instance ID
- **Recording Board Clearance:**
  1. Click **Review & Attach Board Approval** next to the flagged schedule.
  2. Enter the Board Resolution Number and Approval Date.
  3. Upload the signed Board Minute / Form-XXII Sanction PDF.
  4. Click **Sanction Deviation**. The block on the acquisition proposal is lifted, allowing it to progress to Apex Sanction.

---

## 4. Compensation Rate Catalog Configuration

Statutory compensation formulas in Module 4 query `master.comp_rate_config` to compute base values, solatium, and statutory escalation.

- **Route:** `/admin/master-data` (or via database seed/management console)
- **Table:** `master.comp_rate_config`

### 4.1 Statutory Rate Structure

| Rate Code (`rate_code`) | Acquisition Regime (`acq_mode_id`) | Statute Reference (`statute_ref`) | Rate Type | Rate Value (`rate_value`) | Applies To (`applies_to`) |
|:---|:---|:---|:---|:---|:---|
| `SOLATIUM_PCT` | `2` (RFCTLARR 2013) | RFCTLARR 2013 Section 30 | `PERCENT` | `100.0000` (100%) | `LAND_PLUS_ASSETS` |
| `ESCALATION_PCT` | `2` (RFCTLARR 2013) | RFCTLARR 2013 Section 26 | `PERCENT` | `12.0000` (12% p.a.) | `LAND_BASE` |
| `SOLATIUM_PCT` | `1` (CBA Act 1957) | CBA (A&D) Act Section 13/14 | `PERCENT` | `30.0000` (30%) | `LAND_PLUS_ASSETS` |
| `ESCALATION_PCT` | `1` (CBA Act 1957) | CBA Act (Section 9 Gazette date) | `PERCENT` | `12.0000` (12% p.a.) | `LAND_BASE` |
| `SOLATIUM_PCT` | `6` (Direct Purchase) | Direct Purchase Agreement | `PERCENT` | `0.0000` (0%) | `NONE` |
| `ESCALATION_PCT` | `6` (Direct Purchase) | Direct Purchase Agreement | `PERCENT` | `0.0000` (0%) | `NONE` |

### 4.2 Rate Catalog Fields & Rules
- **Effective Dating:** Every rate row specifies `effective_from` (Date) and optional `effective_to`. The payroll engine evaluates rates valid as of the acquisition notification date (`as_of_date`).
- **Composite Key Constraint (`uq_rate`):** `(rate_code, acq_mode_id, effective_from)`. Rate updates must be executed as new effective-dated rows rather than in-place overwrites to preserve historical auditability for older awards.

---

## 5. User Scope Assignment & Data Visibility

COALRR enforces multi-tenant organizational data segregation. While corporate headquarters oversees all subsidiary operations, field officers must only access records within their assigned operational boundaries.

- **Route:** `/admin/users`
- **Component:** `UserScopeDialog` (`src/app/(dashboard)/admin/users/UserScopeDialog.tsx`)
- **API Endpoint:** `POST /api/org/users/${userId}/scope`

### 5.1 Scoping Hierarchy & Levels

```mermaid
flowchart TD
    HQ[Scope: HQ] -->|Unrestricted Visibility| ALL[All Subsidiary Areas, Mines & Projects]
    AREA[Scope: AREA] -->|Restricted Visibility| AR_DATA[Projects & Proposals within assigned Area Code]
    UNIT[Scope: UNIT] -->|Strict Visibility| UN_DATA[Plots, Schedules & Claims within assigned Colliery Code]
```

1. **HQ Scope (`scopeLevel = 'HQ'`):**
   - Intended for: Subsidiary CMD, Directors, GM (LRE), GM (Finance), GM (Planning), GM (Safety), and Central IT Admins.
   - Visibility: Unrestricted access across all operational Areas, Mines, and Projects.
   - `areaCd` and `mineCd` are automatically set to `null`.
2. **AREA Scope (`scopeLevel = 'AREA'`):**
   - Intended for: Area General Managers, Area Land Officers, Area Finance Managers, and Area Land Cell Members.
   - Visibility: Strictly filtered to records, proposals, baselines, and payrolls matching their assigned `area_cd`.
   - `mineCd` is set to `null`.
3. **UNIT Scope (`scopeLevel = 'UNIT'`):**
   - Intended for: Colliery Managers, Project Agents, Unit Surveyors, and Land Clerks.
   - Visibility: Strictly isolated to their specific Colliery/Mine (`mine_cd`) and parent Area (`area_cd`). Cannot view or modify data belonging to neighboring collieries.

### 5.2 Step-by-Step Procedure to Assign User Scope:
1. Log in as an Administrator and navigate to **Admin > Users** (`/admin/users`).
2. Search or filter for the target official in the user directory table.
3. In the user row's **Actions** column, click the **Scope** button (icon: MapPin `📍`).
4. The **Assign Organizational Scope** modal dialog will open.
5. Select the **Scope Level** from the dropdown:
   - If `HQ`: The Area and Colliery fields are automatically cleared and disabled.
   - If `AREA`: Select the target **Area** from the searchable Area dropdown (e.g., `Sitarampur Area`). The Colliery field remains disabled.
   - If `UNIT`: Select the target **Area**, then select the specific **Colliery / Mine** from the cascading Mine dropdown (e.g., `Damagoria Colliery`).
6. Click **Save Scope**.
7. A toast `"Scope assigned successfully"` will confirm the assignment. The user's active session is updated, and subsequent API queries immediately reflect the new organizational scope.

---

## 6. Troubleshooting & Common Validation Errors

| Operational Scenario | Error Message / Symptom | Root Cause | Resolution Action |
|:---|:---|:---|:---|
| **Creating Project** | *"Project Code already exists"* | A project with the same generated or entered `proj_cd` exists in `master.project`. | Ensure the combination of State, Area, Mine, and serial suffix is unique. |
| **Locking Baseline** | *"Confirm button remains disabled"* | The typed string in `confirmName` does not match `project.name` exactly. | Ensure character casing, spaces, and punctuation match the on-screen project name precisely. |
| **Locking Baseline** | *"approvalRefNo is required"* | The user left the Board Resolution / Sanction Reference field blank. | Provide the formal Board resolution number before submitting. |
| **Downstream Proposal** | *"Cannot initiate proposal: Baseline is not locked"* | Downstream Module 2 proposals require an immutable baseline before submission. | Navigate to `/projects`, open the target project, and execute the **Lock Baseline** procedure. |
| **Downstream Proposal** | *"Proposal exceeds total land limit"* | Total proposed schedule acreage exceeds `total_land_limit_acres`. | Either adjust the plot schedule acreage or obtain a **Form-XXII Board Deviation Approval**. |
| **Downstream Payroll** | *"Statutory comp_rate_config missing for acq_mode_id"* | No active rate was found in `master.comp_rate_config` for the proposal's mode and notification date. | Ensure rate catalog entries exist for the acquisition mode with an `effective_from` date on or before the gazette date. |
| **User Data Visibility** | *"User cannot see Colliery proposals"* | The user's scope is set to a different Colliery or Area. | Navigate to `/admin/users`, open **Scope**, and verify or update the user's `areaCd` and `mineCd`. |
