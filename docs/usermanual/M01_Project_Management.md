# Module 01: Project Master Setup & Baseline Governance

Welcome to the user operational guide for **Module 01: Project Management**. 

This module establishes the core administrative and cadastral bedrock of the COALRR platform. Before any land proposal can be drafted, survey conducted, or compensation disbursed, an approved **Mining Project** must be established with verified geographic boundaries, official mouza associations, and statutory baseline ceilings (both financial budget and land acreage limits).

---

## 1. Module Overview & Statutory Invariants

### 1.1 Purpose
Module 01 allows Area Planning Teams, Colliery Agents, and Headquarters Planning Executives to:
1. Define Coal Mining Projects linked to specific Operational Areas (e.g., Sripur Area, Kajora Area, Salanpur Area).
2. Associate Mining Units (Collieries/Pits) and operational opencast/underground boundaries.
3. Map Cadastral Mouzas (with Local Government Directory — LGD codes and JL Numbers) into the project's command area.
4. Establish **Baseline Land Area Ceilings** (in Acres) and **Baseline Financial Capital Budgets** (in INR Crores) approved by the CIL Board or Competent Sanctioning Authority.
5. Enforce the **Project Baseline Lock Protocol**, sealing initial targets against unauthorized upward creep.

### 1.2 Key Statutory & System Invariants
- **DEC-01 (Develop-On Paradigm)**: Every acquisition proposal and payroll batch must anchor to a valid, active Project Master record.
- **BR-23 (Organizational Scope Isolation)**: An Area Planning Officer can only configure or lock projects located within their designated Area Code (`area_cd`).
- **Baseline Ceiling Guard**: The total land acquired across all subsequent acquisition proposals (Module 02) cannot exceed the project's statutory approved ceiling without a formal Board-level revision docket.

---

## 2. Prerequisites & User Permissions

| Step / Action | Authorized Roles | Required Permission | Menu Navigation Path |
|:---|:---|:---|:---|
| View Project Directory | Surveyor, Land Clerk, Revenue Officer, AFM, AGM | `project.view` | Sidebar > **Projects** (`/projects`) |
| Create New Project Master | Area Planning Officer, Area Land Officer, Admin | `project.create` | Sidebar > **Projects** > **New Project** (`/projects/new`) |
| Edit Project & Map Mouzas | Area Land Officer, GM Planning, Admin | `project.edit` | Project Detail > **Settings & Mouzas** |
| Lock Project Baseline | Area General Manager, GM Planning, Director | `project.lock` | Project Detail > **Baseline Governance** > **Lock Baseline** |

---

## 3. Step-by-Step Operational Instructions

### Step 3.1: Navigating to the Project Master Dashboard

1. Log into COALRR with your Area Planning or Land Officer credentials.
2. In the left navigation sidebar, click on **Projects**.
3. The **Project Master Directory** appears, showing all active, draft, and locked mining projects under your operational jurisdiction.

> 📸 **Screenshot Placeholder**: Project Master Directory Screen
> *Visual Description*: Data table listing mining projects with columns: Project Code, Project Name, Area Name, Sanction Year, Baseline Land (Acres), Baseline Budget (₹ Cr), Baseline Status (Draft/Locked), and Action Buttons ('View', 'Edit').
> *File Path*: `usermanual/screenshots/m01_project_directory.png`

---

### Step 3.2: Creating a New Mining Project Master

To register a newly sanctioned coal mining project:

1. On the top-right corner of the Project Directory screen, click the **+ New Project** button.
2. The **Project Registration Wizard** opens:

> 📸 **Screenshot Placeholder**: New Project Registration Wizard
> *Visual Description*: Form card with tabs: '1. Basic Information', '2. Administrative Hierarchy', '3. Statutory Baselines', and '4. Document Attachments'.
> *File Path*: `usermanual/screenshots/m01_create_project_modal.png`

3. **Fill in Section 1: Basic Information**:
   - **Project Code**: Enter the unique 6-character identifier (e.g., `PRJ-DAL-01`). *Must be alphanumeric without special characters except dashes.*
   - **Project Name**: Enter the full official name (e.g., `Dalmiya Opencast Expansion Project`).
   - **Mine Category**: Select from dropdown: `Opencast (OCP)`, `Underground (UG)`, or `Mixed (OCP + UG)`.
   - **Mine Sub-Type**: Select `Greenfield` (new mine) or `Brownfield Expansion` (existing operational lease).
   - **Target Coal Seam**: Enter target geological seams (e.g., `Dishergarh Seam / Samla Seam`).

4. **Fill in Section 2: Administrative Hierarchy**:
   - **Subsidiary**: Defaults to `Eastern Coalfields Limited (ECL)`.
   - **Mining Area**: Select the administrative area (e.g., `Salanpur Area`).
   - **Operating Unit / Colliery**: Select the primary colliery unit (e.g., `Dalmiya Colliery`).
   - **State & District**: Select State (`West Bengal` or `Jharkhand`) and District (`Paschim Bardhaman`).

5. **Fill in Section 3: Statutory Baselines**:
   - **Sanction Authority**: Select `CIL Board`, `Subsidiary Board (ECL)`, or `Ministry of Coal (MoC)`.
   - **Sanction Reference Number**: Enter the formal Board Resolution reference (e.g., `ECL/BD/2026/RES-142`).
   - **Sanction Date**: Pick the approval date from the calendar.
   - **Total Approved Baseline Land (Acres)**: Enter total sanctioned land ceiling to 4 decimal places (e.g., `450.5000`).
   - **Total Approved Capital Budget (₹ Crores)**: Enter the capital outlay sanctioned for land & R&R (e.g., `125.75`).
   - **Target Mine Life (Years)**: Enter project lifespan (e.g., `25`).

6. **Attach Sanction Document**:
   - In the **Document Upload Box**, drag and drop the certified PDF copy of the Board Approval Note and Mining Plan Approval Letter.
   - Confirm file upload reaches 100% and displays the green checkmark.

7. **Save Project Record**:
   - Click **Save as Draft** at the bottom right.
   - The system validates field shapes via Zod, saves the project with status `DRAFT`, and redirects you to the Project Overview page.

---

### Step 3.3: Cadastral Mouza & Colliery Unit Mapping

Mining projects frequently span across multiple revenue villages (mouzas) and adjacent colliery pits. You must explicitly tag every mouza lying within the mining lease boundary:

1. On the Project Overview page, select the **Mouza Mapping** tab.
2. Click the **+ Map Mouzas** button.

> 📸 **Screenshot Placeholder**: Mouza & Village Association Modal
> *Visual Description*: Dual-list selector box. Left box displays available Mouzas in the District with LGD Code and JL Number; right box displays currently mapped Mouzas.
> *File Path*: `usermanual/screenshots/m01_mouza_mapping_modal.png`

3. In the search box, type the Mouza Name or J.L. (Jurisdiction List) Number (e.g., `Mouza Alkusha, JL No. 42`).
4. Select the checkboxes for all applicable mouzas.
5. Click **Add to Project Command Area**.
6. For each added mouza, specify the **Notification Status**:
   - `Fully Encompassed` (entire mouza within mining lease).
   - `Partially Encompassed` (only specific khasra/dag plots affected).
7. Click **Confirm Mouza Mapping**.
8. *Behind the scenes*: The system registers entries in `master.project_mouza_map`, allowing subsequent acquisition proposals in Module 02 to pull plot schedules from these verified villages.

---

### Step 3.4: Executing the Project Baseline Lock Protocol

Once all administrative details, mouzas, and Board ceilings are verified, the baseline must be formally sealed:

> [!IMPORTANT]
> **What is the Baseline Lock?**
> Sealing the project baseline freezes the approved acreage and budget figures into immutable history. Once locked:
> - Land proposal submissions are strictly checked against the remaining ceiling balance.
> - Any modification to the ceiling requires a formal Administrative Amendment Docket.

1. Only an officer with **Area General Manager (AGM)** or **GM (Planning)** credentials can perform the lock.
2. In the Project Overview page, navigate to the **Baseline Governance** tab.
3. Review the **Summary Card**:
   - Total Approved Land: `450.5000 Acres`
   - Total Approved Budget: `₹ 125.75 Crores`
   - Total Mapped Mouzas: `4 Mouzas`
4. Click the prominent orange button: **Execute Baseline Lock Protocol**.

> 📸 **Screenshot Placeholder**: Baseline Lock Confirmation Dialog
> *Visual Description*: Modal dialog with warning banner explaining immutability, prompt to enter digital signature pin or confirmation text 'LOCK BASELINE', and the green 'Confirm & Lock' button.
> *File Path*: `usermanual/screenshots/m01_baseline_lock_dialog.png`

5. In the confirmation dialog:
   - Type `CONFIRM-LOCK` in the verification input field.
   - Enter your official endorsement remarks (e.g., *'Baseline verified against CIL Board Resolution 142 dated 15-Jan-2026'*).
6. Click **Confirm & Seal Baseline**.
7. *Behind the scenes*:
   - The status updates to `LOCKED`.
   - A cryptographic snapshot is recorded in `audit.project_baseline_history`.
   - The project is now immediately available in **Module 02: Land Acquisition** for drafting acquisition proposals.

---

## 4. Statutory Acquisition Mode-Wise Project Architecture

Depending on the primary statutory mechanism intended for land acquisition, project setup requires specific baseline considerations:

```mermaid
flowchart TD
    SETUP["<b>Project Master Creation</b>"] --> MODE{"<b>Dominant Acquisition Regime</b>"}
    
    MODE -->|Mode 1: CBA Act 1957| CBA_SETUP["<b>CBA Mining Project Master</b><br>• Macro geological command area<br>• Multi-decade mining lease<br>• Central Ministry of Coal sanction link<br>• Automated 30% Solatium budget buffer"]
    
    MODE -->|Mode 2: RFCTLARR Act 2013| RFCTLARR_SETUP["<b>RFCTLARR Project Master</b><br>• Rigid linear or infrastructure boundary<br>• Mandatory Social Impact Assessment (SIA) budget line<br>• 12-month statutory lapsing countdown tracker<br>• 100% Solatium + Rural Multiplier budget provision"]
    
    MODE -->|Mode 6: Direct Purchase| DP_SETUP["<b>Direct Purchase Fast-Track Master</b><br>• Micro-pocket patch (safety evacuation/pit haul road)<br>• Sub-Divisional Purchase Committee ceiling<br>• Zero statutory solatium budget provision<br>• Commercial rate buffer"]
```

### 4.1 Mode 1: CBA Act Project Considerations
- **Scope**: Large opencast pits, coal seam deep extraction blocks.
- **Budgeting**: Requires mandatory pre-allocation for Central Government Gazette publication fees and 30% statutory solatium.
- **Statutory Linkage**: Must link to the formal Central Ministry of Coal approval letter and CMPDI Project Report (PR) code.

### 4.2 Mode 2: RFCTLARR Project Considerations
- **Scope**: Dedicated railway sidings, washeries, surface conveyor corridors, or state-sponsored mining infrastructure.
- **Budgeting**: Budget ceiling must incorporate:
  - 100% Solatium on Land and Immovable Assets.
  - Multiplier factor escalations ($1.1\times \dots 2.0\times$ for rural parcels).
  - Statutory Social Impact Assessment (SIA) execution and expert committee appraisal costs.
- **Lapsing Watchdog**: Projects running under RFCTLARR carry a system trigger alerting the Area Planning Officer if statutory stages exceed 12 months between Section 11 and Section 19.

### 4.3 Mode 6: Direct Purchase Project Considerations
- **Scope**: Urgent pit access roads, danger zone evacuations, or small enclave purchases.
- **Budgeting**: Formulated on commercial negotiated rate ceilings fixed by the Area Purchase Committee; solatium and escalation columns default to ₹0.00.

---

## 5. Field Edge Cases & Exception Handling in Project Setup

Below are real-world field edge cases encountered during mining project setup and their deterministic system resolution:

### Edge Case 1.1: Multi-District / Multi-State Mining Lease (Inter-State Boundary)
- **Symptom**: A large opencast coal seam (e.g., Mugma/Salanpur border) spans across two districts in different states (e.g., Paschim Bardhaman, West Bengal and Dhanbad, Jharkhand).
- **Statutory Conflict**: Different circle rates, stamp duty acts, and revenue administrative hierarchies exist on each side of the state border.
- **COALRR Protocol**:
  1. The officer marks the project checkbox: `[x] Inter-State Multi-Jurisdiction Lease`.
  2. The system prompts to add primary and secondary state/district pairs in `master.project_jurisdiction_map`.
  3. When mouzas are mapped, the system binds each mouza to its respective State Land Records Portal (e.g., Banglarbhumi for West Bengal mouzas; Jharbhoomi for Jharkhand mouzas).
  4. Compensation rates and stamp papers in subsequent modules automatically dynamically branch by the plot's state code.

### Edge Case 1.2: Forest Land Enclave within Project Command Area
- **Symptom**: Out of a 500-acre project area, 80 acres are classified as Reserved/Protected Forest under the Indian Forest Act 1927.
- **Statutory Conflict**: Forest land cannot be acquired under revenue land acquisition laws; it requires statutory diversion under the Forest (Conservation) Act 1980 / Van (Sanrakshan Evam Samvardhan) Adhiniyam.
- **COALRR Protocol**:
  1. Under the **Mouza Mapping** tab, open the **Cadastral Enclave Settings**.
  2. Mark forest dags/plots as `FOREST_DIVERSION_ENCLAVE`.
  3. The system isolates these plots from the civilian compensation payroll engine (Module 04).
  4. Enables a parallel statutory tracking ledger for Net Present Value (NPV), Compensatory Afforestation Fund (CAMPA) payments, and Stage-I/Stage-II Ministry of Environment, Forest & Climate Change (MoEF&CC) clearances.

### Edge Case 1.3: Boundary Collision with Adjacent CIL Subsidiary
- **Symptom**: The eastern boundary of an ECL mining project abuts or overlaps a leasehold belonging to Bharat Coking Coal Limited (BCCL).
- **Statutory Conflict**: Risk of dual acquisition gazette notifications or coal seam extraction collisions between subsidiaries.
- **COALRR Protocol**:
  1. The system executes automated spatial intersection checks across the unified national CIL cadastre graph.
  2. If spatial overlap is detected: Status is blocked with warning: `INTER_SUBSIDIARY_COLLISION_DETECTED: Overlaps BCCL Leasehold Block IV`.
  3. The platform generates an Inter-Subsidiary Boundary Protocol Docket.
  4. A joint demarcation certificate signed by both subsidiary GMs must be uploaded before the baseline lock can be executed.

### Edge Case 1.4: Post-Lock Baseline Ceiling Exhaustion
- **Symptom**: Due to unexpected geological fault lines or pit slope stability requirements, actual land required exceeds the locked baseline ceiling (e.g., 470 acres required against 450 locked acres).
- **Statutory Conflict**: Database triggers strictly block any land proposal that exceeds the locked ceiling.
- **COALRR Protocol (DEC-17 Amendment Chain)**:
  1. The Area Planning Officer navigates to **Baseline Governance** > **Initiate Baseline Revision Docket**.
  2. The officer enters the requested incremental acreage (+20.0000 Acres) and additional capital budget.
  3. Attaches certified Board Resolution or competent sanction amendment.
  4. The revision moves through the approval spine: `Area GM` $\to$ `GM Planning` $\to$ `Director (Technical)`.
  5. Upon Director approval, the system creates an append-only revision record in `audit.project_baseline_history` and updates the active ceiling while preserving the initial baseline audit trail.

### Edge Case 1.5: Statutory Land Relinquishment / De-notification
- **Symptom**: An unmined portion of the project land is no longer required due to exhausted reserves and is de-notified or returned to the State Government.
- **Statutory Conflict**: Active cadastre map must not show abandoned land as operational coal holding.
- **COALRR Protocol**:
  1. Open Project Master > **Land Surrender & De-notification**.
  2. Select specific Mouza and Plot numbers.
  3. Upload the Gazette De-notification Order under Section 17 CBA Act.
  4. The system reduces active operational holding acreage and locks surrendered plots into historical read-only status.

---

## 6. Common Errors & Troubleshooting

| Error Code / Message | Root Cause | Practical Resolution Step |
|:---|:---|:---|
| `ERR_PROJECT_CODE_DUPLICATE` | The entered project code already exists in the central database. | Check the Project Directory. Ensure unique code format like `PRJ-<AREA>-<MINE>-<YEAR>`. |
| `ERR_ACREAGE_ZERO_OR_NEGATIVE` | Baseline land ceiling was left blank or entered as 0. | Statutory rules require a positive decimal number with up to 4 decimal places (e.g., `120.0000`). |
| `ERR_SCOPE_UNAUTHORIZED` | User attempted to create or lock a project outside their assigned Area. | Check top navigation bar for your active Area scope. Switch scope or contact System Admin if transferred. |
| `CANNOT_LOCK_NO_MOUZAS` | Attempting to lock a project without associating at least one Mouza. | Open the **Mouza Mapping** tab and associate at least one valid revenue village before executing lock. |
| `ERR_INTER_STATE_RATE_MISSING` | Inter-state project created but circle rates for secondary district not configured. | Open Master Data Settings > Rates. Configure rate table for both districts before locking baseline. |

---

*Proceed to [Module 02: Land Acquisition Proposals](./M02_Land_Acquisition.md) to draft land acquisition schedules.*
