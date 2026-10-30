# Module 2: Land Acquisition Proposal Workflow & Statutory Publishing Guide

This document is the authoritative, step-by-step software user manual for **Module 2 (Land Acquisition Proposal Workflow & Statutory Publishing)** of the COALRR platform. 

It provides land acquisition officers, surveyors, colliery managers, area executives, headquarters directors, and apex administrators with an exhaustive operational standard for drafting proposals, compiling spatial plot schedules, satisfying statutory checklists, routing dossiers through multi-tier review desks, securing apex approvals, executing gazette/statutory publications, and unlocking published land for claim settlement in Module 3.

---

## 1. Introduction & Workflow Architecture

### 1.1 Purpose and Statutory Mandate
Coal mining operations require statutory acquisition of surface land rights. COALRR Module 2 provides an end-to-end digital pipeline that replaces manual paper files with a cryptographically verifiable, multi-regime workflow. Every proposal tracks surface land parcels, enforces baseline budget and acreage ceilings established in Module 1, verifies cadastral boundaries, and maintains an unbroken chain of custody from initial survey demarcation to final gazette vesting.

### 1.2 Acquisition Regimes & Lifecycle Summary
Module 2 natively supports three statutory acquisition modes. Each regime operates under its own Finite State Machine (FSM), statutory checklist rules, external paper outcome requirements, and milestone pathways:

| Mode ID | Regime Name | Governing Act | Primary Statutory Milestones | Apex Sanction Gateway |
|:---|:---|:---|:---|:---|
| **Mode 1** | **CBA Act 1957** | Coal Bearing Areas (Acquisition and Development) Act 1957 | Section 4 $\rightarrow$ Section 7 $\rightarrow$ Section 9 $\rightarrow$ Section 11 | `AdministrativeApproval` (Direct Board/CMD Sanction) |
| **Mode 2** | **RFCTLARR 2013** | Right to Fair Compensation and Transparency in Land Acquisition, Rehabilitation and Resettlement Act 2013 | State LA Application $\rightarrow$ Cost Deposit $\rightarrow$ Section 19 Declaration $\rightarrow$ Mutation | `CmdSanctionPending` $\rightarrow$ `AdministrativeApproval` |
| **Mode 6** | **Direct Purchase (DP)** | Bilateral Private Treaty / Registration Act 1908 | Docket Issuance $\rightarrow$ Negotiation $\rightarrow$ Rate Finalization $\rightarrow$ Deed Execution $\rightarrow$ Mutation | `CmdSanctionPending` $\rightarrow$ `AdministrativeApproval` |

### 1.3 End-to-End Five-Stage Workflow Overview

```mermaid
flowchart TD
    subgraph Stage 1: Inception & Proposal Drafting
        S1_1["1.1 Project & Mode Selection<br><i>CreateProposalDialog</i>"] --> S1_2["1.2 Auto-Generated Ref No<br><i>ProposalRefGenerator</i>"]
        S1_2 --> S1_3["1.3 8-Section Completion<br><i>SectionRegistry</i>"]
        S1_3 --> S1_4["1.4 Stage Gate Evaluation<br><i>evaluateProposalGate</i>"]
    end

    subgraph Stage 2: Operational Review Desk Routing
        S2_1["2.1 Unit Office Review<br><i>Clerk → Surveyor → Manager → Agent</i>"] --> S2_2["2.2 Cross-Colliery Leg<br><i>Adjacent Mine Concurrence</i>"]
        S2_2 --> S2_3["2.3 Area Office Review<br><i>Land Officer → Land Cell → Area GM</i>"]
        S2_3 --> S2_4["2.4 HQ Office Review<br><i>GM LRE → GM Planning / Finance</i>"]
    end

    subgraph Stage 3: Apex Sanctions & Cryptographic Sealing
        S3_1["3.1 Apex Gateway Entry<br><i>CmdSanctionPending / AdministrativeApproval</i>"] --> S3_2["3.2 Cryptographic Dossier Sealing<br><i>SealDossierUseCase (CR4 / BR-21)</i>"]
        S3_2 --> S3_3["3.3 Apex Paper Recording<br><i>CMD Sanction / Board Approval (EDX)</i>"]
    end

    subgraph Stage 4: Statutory Milestones & Publishing
        S4_1["4.1 CBA: Sec 4 → 7 → 9 → 11 Gazette Staircase<br>4.2 RFCTLARR: State LA App → Cost Deposit → Sec 19<br>4.3 Direct Purchase: Docket → Deed → Mutation"] --> S4_2["4.4 Terminal State Transition<br><i>overall_status = 'Published' / 'APPROVED'</i>"]
    end

    subgraph Stage 5: Module 3 Hand-off
        S5_1["5.1 Plot Schedule Activation<br><i>acq_status = 'PUBLISHED' (Excludes Annexure B)</i>"] --> S5_2["5.2 Automated Share Register Population & Locking<br><i>populateShareRegisterUseCase → lockShareRegisterUseCase</i>"]
        S5_2 --> S5_3["5.3 Citizen & Clerk Claim Availability<br><i>/claims & Citizen Portal Form-I Intake</i>"]
    end

    S1_4 --> S2_1
    S2_4 --> S3_1
    S3_3 --> S4_1
    S4_2 --> S5_1
```

---

## 2. Stage 1: Proposal Inception & Proposal Drafting

### 2.1 Prerequisites: Locked Project Baseline (M1 Gate)
Before any acquisition proposal can be initiated, the parent mining project must exist in `master.project` and have its baseline **formally locked** (`status = 1`, `locked_at IS NOT NULL`). 
- `CreateProposalUseCase` evaluates `project.isLocked() === true`.
- If the project baseline is unlocked (`status = 0`), the proposal creation wizard blocks progression with the error `"Selected Project PR Baseline must be locked prior to initiating a proposal"`.
- If no locked projects exist within the user's organizational scope, `CreateProposalDialog` displays an amber alert: `"No Locked Projects Found: You need at least one locked Project PR Report baseline to initiate a land proposal"`. (See [Module 1 Manual](M1_master_data_and_setup.md §4.2) for instructions on locking project baselines).

---

### 2.2 Initiating a New Proposal
Proposals are created from the **Land Acquisition Proposals Workspace**:
- **Navigation:** Left Navigation Sidebar > **Land Acquisition** > Click **Proposals** (URL: `/land-acquisition` or `/proposals`).
- **Trigger:** Click the primary amber button **+ New Proposal** located in the top-right action header.
- **Permission Check:** User must hold `proposal.create` or `proposal.edit` (typically held by `Land Clerk`, `Unit Surveyor`, or `Super Administrator`).

---

### 2.3 Multi-Step Proposal Creation Wizard (`CreateProposalDialog`)

The creation dialog is an interactive 2-step wizard designed to enforce statutory configuration upfront:

```mermaid
flowchart LR
    Step1["<b>Step 1: Mode & Basic Information</b><br>• Workflow Type (Standard vs Draft PR)<br>• Target Mining Project (Locked Only)<br>• Acquisition Mode (CBA / RFCTLARR / DP)<br>• Proposal Reference No & Notification Date"] --> Step2["<b>Step 2: Techno-Economic Parameters</b><br>• Form-XXII Per-Acre Land Rates<br>• Tenancy with/without Employment<br>• Government & Forest Land Rates<br>• Employment Package System"]
```

#### Step 1: Mode & Basic Information
1. **Proposal Workflow Type:**
   - **Standard Acquisition Proposal (`STANDARD_LAP`):** Standard operational proposal executed against an approved Project Report (PR) baseline.
   - **Draft PR Stage (`DRAFT_PR_CHECKLIST_1_4`):** Early-stage proposal used to incorporate land boundaries into a Draft Project Report prior to formal Board sanction. (Default acquisition mode is preset to Direct Purchase).
2. **Target Mining Project (`project_id`):**
   - Searchable autocomplete dropdown rendered by `<ProjectSelect lockedOnly />`.
   - Displays all locked projects scoped to the user's Area or Mine. Selecting a project automatically populates the associated default Colliery (`mine_cd`) and Area (`area_cd`).
3. **Primary Acquisition Mode (`acq_mode_id`):**
   - Rendered as selectable card tiles showing regime badge and legal description:
     * **Mode 1: CBA Act 1957 (`CL-1`):** Central legislation for coal-bearing tracts. Requires Ministry of Coal gazette notifications.
     * **Mode 2: RFCTLARR Act 2013 (`CL-2`):** State land acquisition through the District Collector.
     * **Mode 6: Direct Purchase (`CL-4`):** Private bilateral negotiation and registered sale deed execution.
4. **Proposal Reference Number (`proposal_no`):**
   - Automatically queried via `POST /api/proposals/generate-ref`.
   - The platform generates a canonical reference string formatted as:
     $$\text{ACQ}/\langle\text{PROJECT\_CD}\rangle/\langle\text{MODE}\rangle/\langle\text{YEAR}\rangle/\langle\text{SEQ}\rangle$$
     *(Example: `ACQ/19410141030001/CBA/2026/001` or `DRAFT/19410141030001/2026/004`)*.
   - Operators may override this field with an official departmental diary number if authorized.
5. **Notification / Proposal Date (`notification_date`):**
   - Defaults to the current date (`YYYY-MM-DD`). Selected via calendar popover. Represents the baseline valuation date for statutory escalation calculations.

#### Step 2: Techno-Economic Parameters (Form-XXII Rates)
Click **Next** to proceed to Step 2. These parameters seed the preliminary land valuation and cost sheet:
1. **Rate of Tenancy Land/Acre (with Employment) [₹]:** Compensation rate per acre for private raiyati land where employment is provided to eligible land losers.
2. **Rate of Tenancy Land/Acre (without Employment) [₹]:** Lump-sum compensation rate per acre where financial package in lieu of employment is awarded.
3. **Rate of Government Land/Acre [₹]:** Transfer rate payable to State Revenue Authorities for non-forest government land.
4. **Rate of Forest Land/Acre [₹]:** Net Present Value (NPV) and compensatory afforestation rate per acre payable to Forest Department.
5. **Proposed Employment Count:** Estimated number of employment quotas required under CIL R&R Policy.
6. **Employment System:** Select between `PACKAGE_DEAL` (standard CIL 2-acre norm) or `DIRECT_AWARD`.
7. **Justification / Purpose:** Brief operational explanation (e.g., *"Urgent surface rights required for Damagoria OCP Quarry 3 overburden dump expansion"*).

Click **Create Proposal**. Upon success, a confirmation toast appears: `"Proposal created successfully"`, and the browser navigates directly to the Proposal Detail Dashboard (`/land-acquisition/[id]`).

---

#### Field Dictionary — Proposal Creation Wizard
| Field Label | Form Key | Type | Mandatory? | Default / Constraints | Description & Validation |
|:---|:---|:---|:---|:---|:---|
| **Workflow Type** | `proposal_type` | Enum | **Yes** | `STANDARD_LAP` | `STANDARD_LAP` or `DRAFT_PR_CHECKLIST_1_4`. |
| **Target Project** | `project_id` | Lookup | **Yes** | None | Must reference a locked `master.project` record. |
| **Acquisition Mode** | `acq_mode_id` | Number | **Yes** | `1` (CBA) | `1` (CBA 1957), `2` (RFCTLARR 2013), or `6` (Direct Purchase). |
| **Proposal Reference No.** | `proposal_no` | String | **Yes** | Auto-generated | Max 50 chars. Format: `ACQ/<PROJ>/<MODE>/<YEAR>/<SEQ>`. |
| **Notification Date** | `proposal_dt` | Date | **Yes** | Current Date | `YYYY-MM-DD`. Date of notification or inception. |
| **Colliery / Mine** | `mine_cd` | Lookup | **Yes** | Auto from Project | 4-digit mine code (e.g., `4103`). |
| **Area Office** | `area_cd` | Lookup | **Yes** | Auto from Project | 4-digit area code (e.g., `4101`). |
| **Tenancy Rate (With Emp)** | `rate_tenancy_land_with_emp` | Decimal | Optional* | `0.00` | Rate in ₹ per acre. Mandatory if tenancy land is acquired. |
| **Tenancy Rate (No Emp)** | `rate_tenancy_land_no_emp` | Decimal | Optional | `0.00` | Rate in ₹ per acre for cash-only package. |
| **Government Land Rate** | `rate_govt_land` | Decimal | Optional* | `0.00` | Rate in ₹ per acre. Mandatory if government land is acquired. |
| **Forest Land Rate** | `rate_forest_land` | Decimal | Optional* | `0.00` | Rate in ₹ per acre. Mandatory if forest land is acquired. |
| **Employment Count** | `employment_proposed_count` | Integer | Optional | `0` | Estimated job quotas required. Positive integer. |
| **Employment System** | `employment_system` | Enum | **Yes** | `PACKAGE_DEAL` | `PACKAGE_DEAL` or `DIRECT_AWARD`. |
| **Purpose & Justification** | `purpose_justification` | Text | Optional | Empty | Detailed description of mining requirement. Max 1000 chars. |

---

### 2.4 Proposal Detail Dashboard Anatomy

The Proposal Detail workspace (`/land-acquisition/[id]`) is organized into dedicated functional zones designed for complete state visibility:

```
+---------------------------------------------------------------------------------------------------+
| [ProposalHeaderSection]  Ref: ACQ/4101/CBA/2026/001 | Status: DRAFTING | Mode: CBA 1957           |
+---------------------------------------------------------------------------------------------------+
| [ProposalKpiStrip]  Total Area: 45.5000 Ac | RoR Gross: 45.5000 Ac | Budget: ₹ 12.40 Cr | Gate: PASS|
+---------------------------------------------------------------------------------------------------+
| [SectionStatusCards]                                                                              |
|  [ Plot Schedule: 12 Plots ] [ Cost Sheet: Finalized ] [ Rates: Configured ] [ Checklist: 4/4 ]  |
+--------------------------------------------------------------------+------------------------------+
| [AcquisitionDetailTabs] (Left Column - 8 Cols)                    | [Sidebar] (Right - 4 Cols)   |
|  - Tab 1: Checklist (Mandatory Statutory Rules)                   |  - PendingActionBanner       |
|  - Tab 2: Plots & Annexures (A/B/C Schedule, Bata, RoR Area)       |  - ProposalMetaBreakdownCard |
|  - Tab 3: Milestones & Gazette Papers (EDX Statutory Records)      |  - LimitsTab (Baseline Ceil) |
+--------------------------------------------------------------------+------------------------------+
| [WorkflowTimelineFeed] (Bottom Section) History of all forward, return, and sealing actions       |
+---------------------------------------------------------------------------------------------------+
```

1. **Proposal Header Section:**
   - Displays official Proposal Title, Reference Code, Acquisition Regime badge (`CBA Act 1957`, `RFCTLARR 2013`, or `Direct Purchase`), Colliery Name, and Notification Date.
   - Prominently features the current FSM state badge (`Drafting`, `UnitSubmitted`, `AreaVetting`, etc.) and editing permission lock (`allows_edit`).
2. **Proposal KPI Strip:**
   - **Total Acquisition Area:** Net acreage to be acquired ($\sum \text{Annexure C}$).
   - **Gross RoR Area:** Total cadastral parcel size ($\sum \text{Gross RoR Area } T$).
   - **Estimated Total Cost:** Grand total land compensation, solatium, and administrative charges.
   - **Baseline Utilization:** Visual progress bar against the parent Project PR ceiling.
3. **Section Status Cards (`SectionStatusCards.tsx`):**
   - Live interactive grid displaying the dynamic completion status of each required section.
   - Listens to Server-Sent Events (SSE) on `/api/workflow/realtime/stream` to update instantly without manual page refreshing.
   - Displays clear green checkmarks (`✓ Completed`) or red error badges (`Incomplete`) with clickable navigation buttons to immediately take the operator to incomplete fields.
4. **Acquisition Detail Tabs:**
   - Three primary operational workspaces: **Checklist Workspace**, **Plots & Annexures Workspace**, and **Milestones Workspace**.
5. **Right Command Column:**
   - **`PendingActionBanner`:** Surfaces the immediate next statutory task assigned to the logged-in user with one-click action triggers (`Forward Proposal`, `Return Proposal`, `Complete Task`).
   - **`ProposalMetaBreakdownCard`:** Breaks down land area by classification (Tenancy, Government, Forest, Debottar) and displays statutory compensation rates.
   - **`LimitsTab`:** Real-time baseline ceiling compliance check, warning operators if acreage or cost approaches the 85% or 100% threshold.

---

## 3. Deep Dive: The 8 Proposal Sections (`SectionRegistry`)

The COALRR platform enforces **Derived Section Completeness (BR-41)**: Section completion status is never stored as a static database flag. Instead, the centralized `SectionRegistry` dynamically inspects live domain tables to determine whether a section is complete.

All 8 sections must evaluate to `isComplete === true` before the proposal stage gate (`evaluateProposalGate`) allows the proposal to be forwarded from `Drafting` to `UnitSubmitted`.

```mermaid
classDiagram
    class SectionRegistry {
        +evaluatePlotSchedule()
        +evaluateCalculationSheet()
        +evaluateRates()
        +evaluateAdjacentMines()
        +evaluateChecklist()
        +evaluateOverview()
        +evaluateBoundary()
        +evaluateDocuments()
        +evaluateProposalGate()
    }
    class SectionEvaluator {
        +key: string
        +label: string
        +isComplete(entity) bool
        +summary(entity) string
        +errors(entity) string[]
    }
    SectionRegistry --> SectionEvaluator : resolves
```

---

### 3.1 Section 1: OVERVIEW (General Attributes)
- **Registry Key:** `OVERVIEW`
- **Purpose:** Establishes the formal legal record, project association, and operational justification for acquisition.
- **Completion Criteria:**
  1. Proposal Reference Number (`proposal_no`) is present and non-empty.
  2. Notification / Proposal Date (`proposal_dt`) is set to a valid timestamp.
  3. Parent Project (`proj_cd`) and Colliery (`mine_cd`) are properly linked.
  4. Operational Justification (`purpose_justification`) contains at least 15 characters explaining mining necessity.
- **UI Action:** Configured during Step 1 of the Creation Wizard; editable in the Overview tab while `allows_edit === true`.

---

### 3.2 Section 2: BOUNDARY (Spatial Demarcation & GIS Coordinates)
- **Registry Key:** `BOUNDARY`
- **Purpose:** Defines the spatial bounding polygon, perimeter closure, and geographic coordinates of the acquisition tract.
- **Completion Criteria:**
  1. Cardinal boundary descriptions entered: North, South, East, and West boundary limits (adjoining collieries, rivers, roads, or villages).
  2. Minimum of 3 bounding GPS polygon coordinates (WGS-84 Latitude / Longitude) recorded.
  3. Perimeter closure tolerance verified ($\le 0.50\text{ m}$ per BR-45).
- **UI Action:** Navigate to **Plots Tab** > **Boundary Demarcation Sub-Panel**. Enter boundary descriptions and bounding GPS points.

---

### 3.3 Section 3: PLOT_SCHEDULE & Annexure Classification

The Plot Schedule is the cadastral backbone of Module 2. Every individual revenue plot within the project boundary must be recorded.

#### Cadastral Identification:
- **Mouza LGD & JL Number:** Every plot is anchored to an official revenue mouza with its Local Government Directory (LGD) code and Jurisdiction List (JL) number.
- **Khatian Number:** Record of Rights (RoR) ledger volume identifying title ownership.
- **Plot Number & Bata Number:** Authoritative survey parcel identifier (e.g., `Plot 452`, or fractional subdivision `Bata 452/12`).

#### Annexure A/B/C Classification & The Golden Invariant (BR-9)
Every land parcel in coal mining acquisition carries a history of prior transactions. COALRR classifies every plot into one of three statutory Annexures based on its gross RoR area ($T$) and previously purchased/vested area ($P$):

```mermaid
flowchart TD
    Plot["Plot in Cadastral Schedule<br>Gross RoR Area = T"] --> Decision{"Prior Purchase Area (P)"}
    Decision -->|"P = 0"| AnnexA["<b>Annexure A</b><br>Fresh Acquisition<br><i>Available Area = T</i>"]
    Decision -->|"P ≥ T"| AnnexB["<b>Annexure B</b><br>Historical Mine Land<br><i>Already Acquired by ECL<br>Available Area = 0</i>"]
    Decision -->|"0 < P < T"| AnnexC["<b>Annexure C</b><br>Partial Acquisition<br><i>Already Owned = P<br>Balance Available = T - P</i>"]
```

| Annexure State | Definition | Mathematical Condition | Available for Claim in M3? |
|:---|:---|:---|:---:|
| **Annexure A** | Fresh Acquisition (Unencumbered) | $P = 0$ | **Yes** (100% of $T$) |
| **Annexure B** | Historical Company Property (Entire Plot) | $P \ge T$ | **No** (Strictly Excluded per BR-9) |
| **Annexure C** | Partial Acquisition (Divided Plot) | $0 < P < T$ | **Yes** (Only Balance $T - P$) |

$$\text{The Golden Invariant (BR-9):} \quad \sum \text{Annexure B Area} + \sum \text{Annexure C Area} \equiv \sum \text{Gross RoR Area } (T) \quad (\pm 0.0000\text{ Acres})$$

#### Adding Plots to the Schedule (`AddPlotDialog.tsx` & `PlotScheduleManager.tsx`)
1. Click **Plots Tab** > Click **+ Add Plot to Schedule**.
2. Search and select available cadastral parcels from `master.land_plot`.
3. Enter **Total RoR Area ($T$)** and **Previously Purchased Area ($P$)** in acres.
4. Select Land Classification: `Tenancy (Raiyati)`, `Government (Khas)`, or `Forest (Jungle)`.
5. The database auto-generates `available_area` ($T - P$) and assigns `annexure_state` via PostgreSQL stored generated columns.
6. The Annexure KPI card displays the live mathematical audit. If discrepancy $> 0.0000$, an alert warns the operator before submission.

---

### 3.4 Section 4: DOCUMENTS (Statutory Document Vault)
- **Registry Key:** `DOCUMENTS`
- **Purpose:** Secure repository for primary survey certificates, revenue records, and authority sanctions.
- **Mandatory Uploads:**
  1. **Combined Survey Note & Field Demarcation Report (PDF):** Signed by the Unit Surveyor.
  2. **Certified Cadastral Trace Map / Shajra Extract:** Showing plot boundary overlays in red ink.
  3. **Certified Jamabandi / RoR Khatian Copies:** Issued by the Block Land & Land Reforms Officer (BL&LRO).
  4. **Forest Clearance Certificate / Form-A:** (Mandatory if forest land is present).
- **Enforcement:** Uploaded via the Document Vault sub-panel. Each document is stored in `file_record` with magic-byte MIME validation and SHA-256 integrity hashing.

---

### 3.5 Section 5: CHECKLIST (Statutory Compliance Gating)
- **Registry Key:** `CL_CHECKLIST:<CODE>` (`CL-1` for CBA, `CL-2` for RFCTLARR, `CL-4` for Direct Purchase)
- **Purpose:** Enforces rigorous statutory checklist completion per acquisition regime before the proposal leaves the unit level.
- **Harmonized Requirement Rules:**
  Rather than checking synthetic codes, the evaluator verifies that mandatory statutory rule IDs are fulfilled:
  * `REVENUE_PLAN`: Certified Revenue Plan approved by Colliery Surveyor.
  * `APPROVED_PR_SCHEME`: Approved Mining Project Scheme extract.
  * `EMP_PLAN`: Employment Package Plan per CIL R&R Policy.
  * `FOREST_CLEARANCE`: Stage-1 Forest Advisory Committee clearance (if applicable).
- **Auto-Completion via Linked Documents:** When an operator uploads a document satisfying a checklist requirement (e.g., uploading the Survey Note), `GeneratedDocumentChecklistAdapter` automatically marks the associated checklist rule as `SUBMITTED`.

---

### 3.6 Section 6: COST_SHEET (Itemized Land Valuation)
- **Registry Key:** `CALCULATION_SHEET`
- **Purpose:** Formal itemized cost calculation establishing the total expenditure required for land acquisition.
- **Valuation Formula:**
  $$\text{Land Base Value} = \sum (\text{Plot Acreage} \times \text{Applicable Land Rate})$$
  $$\text{Solatium} = \text{Land Base Value} \times \text{Regime Solatium \%} \quad (\text{CBA: } 30\%, \text{ RFCTLARR: } 100\%, \text{ DP: } 0\%)$$
  $$\text{Statutory Escalation} = \text{Land Base Value} \times 12\% \text{ p.a.} \times \text{Elapsed Years from Notification}$$
  $$\text{Grand Total} = \text{Land Base Value} + \text{Solatium} + \text{Escalation} + \text{Stamp Duty/Registration (DP)} + \text{Mutation Fees}$$
- **Completion Criteria:** Operator must navigate to **Cost Sheet Section** and click **Finalize & Lock Cost Sheet**. The system validates that `grand_total_cost_est > 0` and records the submission timestamp.

---

### 3.7 Section 7: RATES (Compensation Rate Attestation)
- **Registry Key:** `RATES`
- **Purpose:** Attests per-acre compensation rates applicable across land categories.
- **Partial Land Rate Rules:**
  The rate evaluator dynamically checks which land categories are present in the proposal's plot schedule:
  * **Tenancy Land Rate:** Mandatory if tenancy plots are present (or if plot schedule is empty).
  * **Government Land Rate:** Mandatory only if government land parcels exist in the schedule.
  * **Forest Land Rate:** Mandatory only if forest land parcels exist in the schedule.
- **UI Action:** Click **Enter Rates** button on the `RATES` card or open the Form-XXII Parameters modal to attest the rates.

---

### 3.8 Section 8: ADJACENT_MINES (Contiguous Mine Boundary Tagging)
- **Registry Key:** `ADJACENT_MINES`
- **Purpose:** Prevents overlapping surface rights and boundary disputes between adjoining coal mines.
- **Evaluation Logic:**
  * **Multi-Colliery Acquisitions:** If the proposal boundary touches an adjoining mine, enter the adjacent colliery codes (`cross_colliery_cds = ['4104', '4105']`). This automatically spawns parallel review legs for the neighboring Colliery Surveyors.
  * **Isolated Collieries:** If the mine is isolated or self-contained, check **"Isolated Colliery / No Adjacent Mines"**. The system records `cross_colliery_cds = []` and marks the section complete with `"Isolated Colliery (None Applicable)"`.

---

### 3.9 Proposal Stage Gate Forward Validation (`evaluateProposalGate`)
When an operator clicks **Forward Proposal** to transition from `Drafting` to `UnitSubmitted`, `RoutingActionService` executes `SectionRegistry.evaluateProposalGate(entity)`:
- If all 8 sections evaluate to `isComplete === true`, `gate.canForward` returns `true`, and the routing modal opens.
- If any section is incomplete, the transition is **fail-closed**. A red error alert lists every missing section (e.g., `"Cannot forward proposal: Plot Schedule has no plots, Rates missing for Forest land"`), and the action is blocked.

---

## 4. Stage 2: Operational Review Desk Routing & Actions

Once all 8 proposal sections are validated and certified complete by the unit drafting team, the proposal enters the **Multi-Tier Operational Review Desk Pipeline**.

The review desk architecture follows a strict 4-tier operational hierarchy:
$$\text{UNIT DESK} \longrightarrow \text{AREA DESK} \longrightarrow \text{HEADQUARTERS (HQ) DESK} \longrightarrow \text{APEX / BOARD DESK}$$

```mermaid
flowchart LR
    subgraph Unit Tier
        U1[Land Clerk<br><i>Drafting</i>] --> U2[Unit Surveyor<br><i>Form-XVI Vetting</i>]
        U2 --> U3[Colliery Manager<br><i>Surface Rights Endorsement</i>]
        U3 --> U4[Project Agent<br><i>Executive Clearance</i>]
    end

    subgraph Cross-Colliery
        U4 --> CC{Adjacent Mines?}
        CC -->|Yes| CC1[Adjacent Colliery Surveyors<br><i>No-Objection Concurrence</i>]
        CC1 --> A1
        CC -->|No / Isolated| A1
    end

    subgraph Area Tier
        A1[Area Land Officer<br><i>Title & Boundary Scrutiny</i>] --> A2[Area Land Cell<br><i>Multi-Disciplinary Vetting</i>]
        A2 --> A3[Area General Manager<br><i>Area Sanction</i>]
    end

    subgraph HQ Tier
        A3 --> H1[Land Officer / GM LRE<br><i>Statutory Directorate Scrutiny</i>]
        H1 --> H2[GM Planning / Finance / Safety<br><i>Concurrent Directorate Vetting</i>]
        H2 --> APEX[Apex Board / CMD Gateway]
    end
```

---

### 4.1 Multi-Tier Routing Architecture (`RoutingActionService.ts`)
Workflow movement in COALRR is governed by `RoutingActionService`. Review actions are initiated via the **Pending Action Banner** or by clicking **Actions > Routing Action** on the proposal dashboard:
- **Canonical Action Types (BR-35):**
  1. `FORWARD`: Advances the proposal to the next statutory FSM phase along the approved workflow spine.
  2. `RETURN`: Returns the proposal to a preceding desk for clarification, data correction, or boundary revision.
  3. `REVIEW_REQUEST`: Initiates a consultative, non-blocking advisory review with an external specialist (e.g., Legal Officer, Forest Specialist).
  4. `REVIEW_RESPONSE`: Advisory specialist provides recommendations without altering the statutory workflow state.
  5. `RE_EXECUTE`: Reverts an inadvertent routing error before downstream tasks have begun (BR-37 / BR-39).

---

### 4.2 Mandatory Justification Comment Rule (BR-29 / BR-35)
Every workflow transition (`FORWARD` or `RETURN`) requires a non-empty justification comment containing **at least 20 non-whitespace characters** (`validation.justification_min_length`):
- Whitespace-only or brief comments (such as *"ok"*, *"forwarded"*, or *"approved"*) fail immediately with HTTP 400: `"Comments must contain at least 20 non-whitespace characters"`.
- Reviewers may optionally attach an authoritative reference document (e.g., scrutiny note or revenue search report) by supplying a `supportingFileId`.
- Justification comments and actor identities are permanently recorded in the immutable `public.workflow_routing_action` ledger and displayed on the proposal timeline.

---

### 4.3 Unit Office Review Desk

#### Step 2.1: Land Clerk Submission (`Drafting` $\rightarrow$ `UnitSubmitted`)
- **Actor:** `Land Clerk` (or drafting officer).
- **Required Permission:** `proposal.submit` (or `tier.unit_office`).
- **Prerequisites:** All 8 sections in `SectionRegistry` must evaluate to `isComplete === true`.
- **Action Sequence:**
  1. Navigate to Proposal Detail Dashboard.
  2. In the **Pending Action Banner**, click **Submit to Unit Review**.
  3. Enter formal forwarding remarks (e.g., *"Completed field cadastral enumeration for 45.50 acres. All Khatians and RoR schedules verified against BL&LRO records"*).
  4. Click **Confirm Forward**. The proposal state transitions to `UnitSubmitted`.

#### Step 2.2: Unit Surveyor Vetting & Ground Truthing
- **Actor:** `Unit Surveyor`.
- **Tasks Assigned:** `SURVEYOR_VERIFICATION`, `FORM_XVI_GROUND_TRUTHING`.
- **Operational Verification:**
  - Surveyor reviews the boundary coordinates against the colliery mine leasehold plan.
  - Verifies that zero active mining encroachments or high-tension powerlines conflict with the surface plot schedule.
  - Generates and signs **Form-XVI (Certificate of Joint Measurement & Demarcation)**.
- **Action Sequence:** In the Pending Action Banner, click **Complete Task: Surveyor Verification** > Enter survey remarks > Click **Endorse & Forward**.

#### Step 2.3: Colliery Manager & Project Agent Endorsement
- **Actors:** `Colliery Manager` $\rightarrow$ `Project Agent`.
- **Operational Verification:**
  - Colliery Manager verifies surface right requirements against long-term coal extraction targets.
  - Project Agent accords unit executive clearance, verifying that compensation estimates fall within sanctioned colliery development allowances.
- **Action Sequence:** Click **Forward to Area Office** (or forward to Cross-Colliery Verification if adjacent mines exist).

---

### 4.4 Cross-Colliery Verification Leg (Multi-Target Routing)
If the proposal touches contiguous mine boundaries (`cross_colliery_cds` is populated):
- `TransitionRouter` automatically executes in `MULTI_TARGET` mode, spawning parallel sub-tasks for each adjoining colliery's Surveyor and Manager.
- Adjoining collieries examine the common boundary to certify that no overlapping surface land proposals or prior company purchases are duplicated.
- Once all adjoining colliery tasks are completed (`status = 'COMPLETED'`), the proposal automatically unblocks and converges into `Reconciled` / `AreaVetting`.

---

### 4.5 Area Office Review Desk

#### Step 2.4: Area Land Officer Scrutiny (`AreaVetting`)
- **Actor:** `Area Land Officer`.
- **Tasks Assigned:** `AREA_TITLE_SCRUTINY`, `LEGAL_ENCUMBRANCE_SEARCH`.
- **Operational Verification:**
  - Coordinates with the District Land Acquisition Officer (DLAO) and District Sub-Registrar to verify registered deeds and encumbrance certificates.
  - Scrutinizes Khatian shareholdings against the 100-year revenue jamabandi index.
  - Verifies that proposed rates comply with the current State Gazette and CIL Compensation Norms.

#### Step 2.5: Area Land Cell Multi-Disciplinary Review
- **Actors:** Area Land Cell Committee (Civil, Revenue, Mining, and Finance representatives).
- **Tasks Assigned:** `LAND_CELL_SCRUTINY`.
- **Operational Verification:**
  - Evaluates public infrastructure impact (roads, water bodies, burial grounds).
  - Verifies R&R eligibility lists and homestead displacement counts.

#### Step 2.6: Area General Manager (AGM) Endorsement
- **Actor:** `Area General Manager`.
- **Action:** Executive review of the consolidated area dossier.
- **Forwarding Action:** AGM enters justification (e.g., *"Endorsed for Subsidiary Headquarters approval. Surface rights essential for 2026-27 production targets"*).
- **State Transition:** Advances to `HqVetting` (or `CmdSanctionPending` for Direct Purchase/RFCTLARR).

---

### 4.6 HQ Office Review Desk (`HqVetting`)
At Subsidiary Headquarters (e.g., ECL HQ Sanctoria), the proposal undergoes rigorous corporate vetting:
1. **GM (LRE) / Land Officer (LRE):**
   - Conducts statutory compliance check under CBA Act 1957 or RFCTLARR 2013.
   - Verifies draft Gazette notifications (Section 4, Section 7) for onward transmission to Ministry of Coal.
2. **GM Planning:**
   - Verifies project baseline alignment, production scheduling, and reserve depletion models.
3. **GM Finance:**
   - Verifies financial budget allocation against the parent project's Capital Outlay head.
4. **GM Safety / Director Technical:**
   - Examines mine safety clearances, blast radius setbacks, and stability zones.

---

### 4.7 Consultative Review Requests (BR-40: Non-Advancing State Rule)
Reviewing officers may request consultative advice from internal or external experts without advancing the statutory state:
- **Action:** In the Action Command Center, select **Request Consultative Review**.
- **Select Reviewer:** Pick the specialist user (e.g., Senior Legal Counsel, Forest Officer).
- **Enter Query:** Detail the specific question (e.g., *"Please examine Khatian 104 regarding pending civil court title suit 42/2024"*).
- **State Invariant (BR-40):** The proposal's statutory state **remains unchanged**. The location indicator updates to reflect:
  $$\text{"AreaVetting (Out for Review with Senior Legal Officer)"}$$
- The advisory task is flagged as non-blocking (`is_blocking = false`). When the reviewer replies via `REVIEW_RESPONSE`, their advice is appended to the proposal timeline, and the primary reviewer resumes the statutory workflow.

---

### 4.8 Proposal Return Protocol & Downstream Invalidation

If an error, missing certificate, or boundary overlap is detected, the reviewer returns the proposal backward.

```mermaid
flowchart TD
    Rev[Reviewer clicks 'Return Proposal'] --> Comments[Enter Mandatory Return Justification<br><i>≥ 20 characters detailing defect</i>]
    Comments --> Engine[RoutingActionService / TaskWorkflowEngine]
    Engine --> Reset[WorkflowReturnInvalidationService]
    Reset --> Sub[Invalidate Downstream Checklist Submissions<br><i>status = 'PENDING', document_id = null</i>]
    Reset --> Doc[Invalidate Downstream Generated Documents<br><i>pdf_status = 'STALE', signature = null</i>]
    Reset --> Tasks[Auto-Cancel Active Advisory Tasks<br><i>status = 'CANCELLED'</i>]
    Reset --> Pres[Preserve Domain Plot Schedules & Master Data]
```

#### Step-by-Step Return Sequence:
1. Reviewer clicks **Return Proposal** in the Pending Action Banner.
2. Select target return stage from the dropdown (e.g., return to `Drafting` or `UnitSubmitted`).
3. Enter comprehensive return remarks (minimum 20 characters):
   *(Example: "Discrepancy detected in Mouza Jamurhia JL 12: Plot 104 overlaps with previously acquired quarry boundary. Rectify schedule before resubmission")*.
4. Click **Confirm Return**.

#### Downstream Invalidation Mechanics (`WorkflowReturnInvalidationService.ts`):
To prevent statutory fraud and stale approvals, returning a proposal triggers automated proof invalidation:
- **Checklist Invalidation:** All checklist submissions submitted at or downstream of the returned stage are reset to `PENDING`. Their `document_id` links are cleared, and the submission records `{ invalidated_due_to_return: toPhase }`.
- **Document Reversion:** Any downstream generated documents (e.g., Form-XVI, Area Endorsement Note) have their `pdf_status` set to `'STALE'`, revert to `'DRAFT'`, and signatures are cleared (`signature_data_json = null`).
- **Data Preservation:** Crucially, proposal plot schedules, cadastral coordinates, and financial cost estimates are **preserved intact**. The drafting team only needs to amend the flagged defect and re-certify the checklist.

---

## 5. Stage 3: Apex Sanctions & Cryptographic Dossier Sealing

When a proposal completes departmental review, it reaches the **Apex Executive Gateway**:
- **Direct Purchase / RFCTLARR:** Proposal enters `CmdSanctionPending`.
- **CBA Act 1957:** Proposal enters `AdministrativeApproval`.

---

### 5.1 The Dossier Sealing Invariant (CR4 / DEC-9 / BR-21)
At the exact moment a proposal enters an apex paper-sanction state, the platform triggers `SealDossierUseCase`. This creates an immutable, cryptographically sealed case docket:

```mermaid
flowchart TD
    ApexEntry[Proposal Enters Apex State<br><i>CmdSanctionPending / AdministrativeApproval</i>] --> Compile[Compile Whitelist Artifacts<br><i>Checklist Submissions + Vault Documents + Attachments</i>]
    Compile --> Check{Artifacts Count > 0?}
    Check -->|No| Fail[Fail-Loud Gate<br><i>BR-21 Refuses to seal empty dossier</i>]
    Check -->|Yes| Hash[Compute Canonical JSON Manifest<br><i>Deterministic Artifact SHA-256 Hashes</i>]
    Hash --> Zip[Bundle Artifact Bytes into ZIP Archive<br><i>Store in file_record: dossier-seal-ID.zip</i>]
    Zip --> Timeline[Record DOSSIER_SEALED Event on Timeline]
    Timeline --> Lock[Assert Whitelist Mutation Lock<br><i>Block all uploads, edits, or deletes</i>]
```

1. **Artifact Whitelist Compilation:**
   - Compiles every checklist submission (`checklist_submission`).
   - Bundles all uploaded vault documents (`document_instance`, `file_record`).
   - Gathers all forwarding attachments (`workflow_action_history.file_attachment_id`).
2. **Fail-Loud Empty Dossier Gate (BR-21):**
   - An acquisition proposal cannot be submitted to apex executives with an empty docket. If zero whitelist artifacts exist, `seal()` terminates with:
     $$\text{"SealDossier: zero whitelist artifacts ... refusing to seal an empty dossier (BR-21)"}$$
   - Operators must ensure all mandatory checklist proofs and survey certificates are uploaded before advancing to the apex gate.
3. **Cryptographic Manifest & ZIP Generation:**
   - Computes deterministic SHA-256 hashes for each individual file.
   - Generates a canonical JSON manifest containing proposal metadata, actor ID, timestamp, and the artifact hash table.
   - Compresses all byte streams into a secure archive: `dossier-seal-<proposalId>.zip`.
   - Records the master manifest SHA-256 hash in a `DOSSIER_SEALED` event on the proposal timeline.
4. **Strict Post-Seal Mutation Blocking (`assertMutationAllowed`):**
   - While an active seal exists, any attempt to upload, modify, or delete a proposal document or checklist submission is **hard-blocked**.
   - If an unauthorized database mutation is detected, the verification engine flags the seal as `DOSSIER_SEAL_BROKEN`. Outbound transitions are halted until the broken seal is formally voided (`DOSSIER_SEAL_VOIDED`) and a fresh seal is re-taken.
5. **On-Demand Working Docket Download:**
   - Reviewing officers and directors can download the complete working docket at any time by clicking the **Download Dossier** button (`<DownloadDossierButton />`) in the proposal action bar.

---

### 5.2 External Apex Decision Recording (`EdxOutcomeGuard`)
In enterprise coal mining governance, apex administrative approval (by the Chairman-cum-Managing Director — CMD or the Subsidiary Board of Directors) is an official paper proceeding. 

Nodal officers (`GM LRE` or `Area GM`) record the paper outcome in the platform:
1. Navigate to **Milestones Tab** > Click **Record External Statutory Exchange**.
2. Select Exchange Type: `CMD_SANCTION` (or `DIRECTOR_CONSENT` / `BOARD_APPROVAL`).
3. Enter Statutory Resolution Details:
   - **Order / Sanction Reference Number:** Official Board Minute or CMD diary number (e.g., `CMD/ECL/SANCTION/2026/894`).
   - **Sanction Date:** Date of Board or CMD resolution.
   - **Sanctioned Amount [₹]:** Financial expenditure ceiling approved.
   - **Upload Scanned Sanction Order (PDF):** Signed resolution copy.
4. Click **Record Statutory Sanction**. `EdxOutcomeGuard` validates the record, sets outcome to `APPROVED`, and unblocks the proposal to enter the Gazette / Statutory Milestone Phase.

---

## 6. Stage 4: Statutory Milestones & Gazette Publishing (Mode-by-Mode)

With apex administrative sanction recorded, the proposal advances into its statutory legal publication lifecycle.

---

### 6.1 Regime 1: Coal Bearing Areas (A&D) Act 1957

The CBA Act follows a strict 4-stage statutory gazette staircase published in the **Gazette of India (Extraordinary)**:

```mermaid
flowchart TD
    Admin[Administrative Approval<br><i>CMD Sanction Recorded</i>] --> S4[Section 4 Notification<br><i>MOC_GAZETTE_S4</i><br>Notice of Intention to Prospect]
    S4 --> S7[Section 7 Notification<br><i>MOC_GAZETTE_S7</i><br>Notice of Intention to Acquire]
    S7 --> S9[Section 9 Gazette Declaration<br><i>MOC_GAZETTE_S9</i><br>Declaration of Acquisition & Statutory Vesting]
    S9 --> S11[Section 11 Vesting Order<br><i>MOC_GAZETTE_S11</i><br>Vesting of Rights in Subsidiary / ECL]
    S11 --> Pub[Published / APPROVED<br><i>Terminal Milestone</i>]
```

#### Step 4.1.1: Section 4 Notification (`MOC_GAZETTE_S4`)
- **Statutory Meaning:** Notice of intention to prospect for coal; authorizes surveyors to enter upon and demarcate land.
- **Workflow State:** `GazetteS4Pending` $\rightarrow$ `GazetteS4Published`.
- **Recording Procedure:**
  1. Ministry of Coal issues Section 4 Notification in the Gazette of India.
  2. Nodal Officer opens **Milestones Tab** > Clicks **Record Gazette S4**.
  3. Enters Gazette Notification Number (e.g., `S.O. 1422(E)`), Date of Publication, and uploads the official PDF gazette extract.
  4. System updates state to `GazetteS4Published`.

#### Step 4.1.2: Section 7 Notification (`MOC_GAZETTE_S7`)
- **Statutory Meaning:** Notice of intention to acquire land or surface rights within a defined boundary.
- **Workflow State:** `Sec7Preparation` $\rightarrow$ `GazetteS7Pending` $\rightarrow$ `GazetteS7Published`.
- **Recording Procedure:** Record Gazette S7 Notification number and publication date. This formally initiates the statutory 30-day objection window under Section 8.

#### Step 4.1.3: Section 8 Objection Disposal & Section 9 Declaration (`MOC_GAZETTE_S9`)
- **Statutory Meaning:** The competent authority hears and disposes of landowner objections under Section 8. Central Government publishes the formal Declaration of Acquisition under Section 9.
- **Legal Effect:** Upon publication of Section 9, **legal title to the land vests absolutely in the Central Government**, free from all encumbrances.
- **Workflow State:** `CensusInProgress` $\rightarrow$ `GazetteS9Pending` $\rightarrow$ `GazetteS9Published`.
- **Recording Procedure:** Record `MOC_GAZETTE_S9` with Gazette S.O. number and date.

#### Step 4.1.4: Section 11 Order & Vesting (`MOC_GAZETTE_S11`)
- **Statutory Meaning:** Central Government issues order directing that the land shall vest in the government coal company (ECL).
- **Workflow State:** `GazetteS11Pending` $\rightarrow$ `GazetteS11Published` $\rightarrow$ `MutationPending` $\rightarrow$ `Published`.
- **Recording Procedure:** Record `MOC_GAZETTE_S11`. The proposal advances to `Published` (reflected as macro status `APPROVED`), closing the acquisition workflow instance.

---

### 6.2 Regime 2: RFCTLARR Act 2013

RFCTLARR acquisition operates through the State Revenue Department and District Collectorate:

```mermaid
flowchart TD
    Apex[Administrative Approval] --> App[State LA Application<br><i>STATE_LA_APPLICATION</i><br>Submission to District Collector]
    App --> Deposit[Cost Deposit with Collector<br><i>STATE_COST_DEPOSIT</i><br>Reimbursement of Preliminary Estimate]
    Deposit --> S19[Section 19 Declaration<br><i>STATE_RFCTLARR_19</i><br>Published in State Gazette]
    S19 --> Mut[Revenue Mutation<br><i>MutationPending</i><br>Transfer of Khasra to ECL]
    Mut --> Pub[Published / APPROVED]
```

1. **State LA Application (`StateLaApplicationPending`):**
   - Land Officer records `STATE_LA_APPLICATION` with the Collectorate receipt acknowledgement number.
2. **Cost Deposit (`CostDepositPending`):**
   - The company deposits 100% of the preliminary estimated compensation with the District Collector.
   - Record `STATE_COST_DEPOSIT` with Treasury Challan / Bank Reference number.
3. **Section 19 Declaration (`Sec19Pending` $\rightarrow$ `Sec19Published`):**
   - District Collector publishes the formal Section 19 Acquisition Declaration in the State Official Gazette.
   - Record `STATE_RFCTLARR_19` with State Gazette reference number and date.
4. **Mutation & Final Publishing:**
   - Advances through `MutationPending` to `Published`.

---

### 6.3 Regime 6: Direct Purchase (Private Bilateral Treaty)

Direct Purchase is executed through registered private conveyance deeds:

```mermaid
flowchart TD
    Apex[CMD Sanction Recorded] --> Docket[Docket Issued<br><i>DocketIssued</i>]
    Docket --> Neg[Bilateral Negotiations<br><i>NegotiationInProgress</i>]
    Neg --> Rate[Rate Finalization<br><i>RateFinalized</i>]
    Rate --> Deed[Deed Execution & Registration<br><i>DeedExecutionPending → DeedExecuted</i>]
    Deed --> Comp[Compensation Disbursement<br><i>CompensationPending</i>]
    Comp --> Mut[Revenue Mutation Order<br><i>MutationPending</i>]
    Mut --> Pub[Published / APPROVED]
```

1. **Docket Issuance (`DocketIssued`):**
   - Official purchase docket opened for the targeted land parcels.
2. **Bilateral Negotiation & Rate Finalization (`NegotiationInProgress` $\rightarrow$ `RateFinalized`):**
   - Colliery negotiation committee meets with titleholders. Consideration rates and compensation packages are finalized and signed.
3. **Deed Execution & Sub-Registrar Registration (`DeedExecutionPending` $\rightarrow$ `DeedExecuted`):**
   - Formal Sale Deeds executed with landowners and registered at the District Sub-Registry Office (ADSR / DSR).
   - Operator records `deed_reg_no` (Registered Deed Number) and `deed_reg_dt` (Registration Date).
4. **Compensation & Revenue Mutation (`CompensationPending` $\rightarrow$ `MutationPending` $\rightarrow$ `Published`):**
   - Commercial consideration is disbursed, and revenue mutation is lodged with the BL&LRO, transitioning the proposal to `Published`.

---

## 7. Stage 5: Hand-off to Module 3 (Claim Intake Availability)

The ultimate goal of Module 2 is to unlock acquisition plots so that legitimate landowners can file compensation claims in Module 3.

```mermaid
flowchart TD
    Term[Proposal Transitions to 'Published' / 'APPROVED'<br><i>TaskWorkflowEngine.ts</i>] --> Act[1. Activate Plots in plot_schedule<br><i>acq_status = 'PUBLISHED'</i>]
    Term --> BR9[2. Strict Exclusion of Annexure B Plots<br><i>WHERE NOT: annexure_state = 'B'</i>]
    Act --> Pop[3. Automated Share Register Population<br><i>PopulateShareRegisterUseCase</i>]
    BR9 --> Pop
    Pop --> Lock[4. Automated Share Register Locking<br><i>LockShareRegisterUseCase</i>]
    Lock --> Event[5. Publish EventBus Domain Event<br><i>PROPOSAL_PUBLISHED_FOR_CLAIMS</i>]
    Event --> Intake[6. Unblocked Claim Intake in Module 3<br><i>/claims & Citizen Portal Form-I Claims</i>]
```

---

### 7.1 Automated Terminal Trigger in `TaskWorkflowEngine`
When an acquisition proposal reaches its terminal published state (`overall_status = 'Published'` or `'APPROVED'`), `TaskWorkflowEngine` automatically triggers the downstream claim intake pipeline:
1. **Plot Schedule Activation:**
   Every plot in `acquisition.plot_schedule` linked to the proposal is updated to:
   $$\text{acq\_status} = \text{'PUBLISHED'}$$
2. **Strict Exclusion of Annexure B Plots (BR-9):**
   Plots classified as Annexure B (historical mine property already acquired by the company) are **strictly excluded** from activation:
   ```typescript
   // TaskWorkflowEngine.ts (Line 898) & PopulateShareRegisterUseCase.ts
   NOT: { annexure_state: 'B' }
   ```
   Annexure B plots remain locked as company property and cannot be claimed by citizens, preventing double-compensation fraud.

---

### 7.2 Automated Share Register Population & Locking
1. **Share Register Population (`PopulateShareRegisterUseCase`):**
   - Inspects the certified Record of Rights (RoR) for each activated plot.
   - Ingests all recorded co-sharers, ownership proportions, and calculated acre shares into `claims.share_register`.
2. **Pre-Locking Share Register (`LockShareRegisterUseCase`):**
   - Form-I claim submission in Module 3 mandates that the share register must be locked (`claims.share_register_not_locked` gate).
   - `TaskWorkflowEngine` automatically invokes `lockShareRegisterUseCase`, setting `is_locked = true` and recording `locked_at`.
3. **Title Holder Fallback Scrutiny:**
   - If an unpopulated or partial share register is encountered, `PrismaClaimRepository.findCandidateSharesForSchedule` automatically queries `master.khatian_share` directly, ensuring legitimate titleholders are matched.

---

### 7.3 Domain Event Dispatch & Claim Intake
1. **Event Dispatch:**
   `TaskWorkflowEngine` publishes the domain event:
   $$\text{PROPOSAL\_PUBLISHED\_FOR\_CLAIMS} \longrightarrow \text{EventBus}$$
2. **Downstream Discovery:**
   - **Citizen Portal (`/citizen/portal`):** Landowners entering their Mouza and Plot Number instantly see their plot listed as **Open for Compensation Claims**.
   - **Clerk Assisted Intake (`/claims/new`):** Land Clerks can immediately select the published proposal and search for land losers to file assisted Form-I claims.

---

## 8. Comprehensive Role-Transition Matrix & Statutory Authority Table

The following master matrix defines every workflow state, the authorized desk roles, required permissions, and gating prerequisites across all three acquisition regimes:

| Workflow State | Mode(s) | Authorized Desk Role | Required Permission / Tier | Allowed Forward Next State | Allowed Return Target State | Gating Prerequisites & Mandatory Checks |
|:---|:---|:---|:---|:---|:---|:---|
| **Drafting** | CBA, RF, DP | `Land Clerk`, `Surveyor` | `proposal.submit` / `tier.unit_office` | `UnitSubmitted` | — (Initial State) | All 8 `SectionRegistry` sections complete; Golden Invariant valid ($\le 0.0000$ ac). |
| **UnitSubmitted** | CBA, RF, DP | `Unit Surveyor` | `proposal.review` / `tier.unit_office` | `CrossCollieryVerification` / `AreaVetting` | `Drafting` | Form-XVI signed; ground truthing verified. |
| **CrossCollieryVerification** | CBA, RF, DP | `Adjacent Surveyor / Mgr` | `proposal.review` / `tier.unit_office` | `Reconciled` / `AreaVetting` | `UnitSubmitted` | All adjacent colliery review sub-tasks completed; zero overlaps. |
| **AreaVetting** | CBA, RF, DP | `Area Land Officer`, `AGM` | `proposal.vet` / `tier.area_office` | `HqVetting` (CBA) or `CmdSanctionPending` (RF/DP) | `UnitSubmitted`, `Drafting` | Title search verified; legal encumbrance search attached. |
| **HqVetting** | CBA | `GM LRE`, `GM Planning` | `proposal.vet` / `tier.hq_office` | `AdministrativeApproval` | `AreaVetting` | Directorate vetting completed (Planning, Finance, Safety). |
| **CmdSanctionPending** | RF, DP | `Area GM`, `GM LRE` | `proposal.sanction` / `tier.hq_office` | `AdministrativeApproval` | `AreaVetting`, `HqVetting` | **Apex Entry Gate:** Dossier automatically cryptographically sealed (CR4 / BR-21). |
| **AdministrativeApproval** | CBA, RF, DP | `GM LRE`, `Area GM` | `proposal.sanction` / `tier.board` | `GazetteS4Pending` (CBA), `StateLaApplicationPending` (RF), `DocketIssued` (DP) | `HqVetting`, `AreaVetting` | Official CMD Sanction / Board Resolution recorded via EDX (`CMD_SANCTION` $\rightarrow$ `APPROVED`). |
| **GazetteS4Pending** | CBA | `GM LRE` | `proposal.gazette` / `tier.hq_office` | `GazetteS4Published` | `AdministrativeApproval` | `MOC_GAZETTE_S4` recorded with Gazette S.O. number and PDF. |
| **GazetteS7Pending** | CBA | `GM LRE` | `proposal.gazette` / `tier.hq_office` | `GazetteS7Published` | `GazetteS4Published` | `MOC_GAZETTE_S7` recorded with publication date. |
| **GazetteS9Pending** | CBA | `GM LRE` | `proposal.gazette` / `tier.hq_office` | `GazetteS9Published` | `GazetteS7Published` | Section 8 objections disposed; `MOC_GAZETTE_S9` recorded. |
| **GazetteS11Pending** | CBA | `GM LRE` | `proposal.gazette` / `tier.hq_office` | `GazetteS11Published` | `GazetteS9Published` | `MOC_GAZETTE_S11` recorded; vesting order verified. |
| **StateLaApplicationPending** | RFCTLARR | `Area Land Officer`, `AGM` | `proposal.state_la` / `tier.area_office` | `CostDepositPending` | `AdministrativeApproval` | `STATE_LA_APPLICATION` recorded with Collectorate receipt. |
| **CostDepositPending** | RFCTLARR | `Area Finance Mgr`, `AGM` | `proposal.deposit` / `tier.area_office` | `Sec19Pending` | `StateLaApplicationPending` | `STATE_COST_DEPOSIT` recorded with Treasury Challan receipt. |
| **Sec19Pending** | RFCTLARR | `Area Land Officer`, `AGM` | `proposal.state_la` / `tier.area_office` | `Sec19Published` | `CostDepositPending` | `STATE_RFCTLARR_19` recorded with State Gazette citation. |
| **DocketIssued** | Direct Purchase | `Land Officer LRE` | `proposal.docket` / `tier.area_office` | `NegotiationInProgress` | `AdministrativeApproval` | Purchase docket opened with landloser list. |
| **NegotiationInProgress** | Direct Purchase | `Colliery Committee`, `LO` | `proposal.negotiate` / `tier.unit_office` | `RateFinalized` | `DocketIssued` | Minutes of negotiation meeting uploaded. |
| **RateFinalized** | Direct Purchase | `Area Land Officer`, `AGM` | `proposal.rate` / `tier.area_office` | `DeedExecutionPending` | `NegotiationInProgress` | Consideration rates attested by titleholders. |
| **DeedExecutionPending** | Direct Purchase | `Land Officer LRE` | `proposal.deed` / `tier.area_office` | `DeedExecuted` | `RateFinalized` | Registered sale deed executed; `deed_reg_no` and date recorded. |
| **MutationPending** | CBA, RF, DP | `Area Land Officer` | `proposal.mutation` / `tier.area_office` | `Published` | Previous State | Mutation petition acknowledged by BL&LRO. |
| **Published / APPROVED** | CBA, RF, DP | System Automated | System Authority | — (Terminal Run Closed) | — | Process closed (`COMPLETED`); Plots activated (`PUBLISHED`); Share Register populated and locked. |

---

## 9. Troubleshooting, Error Diagnostics & FAQ

### 9.1 "Cannot forward proposal: Section(s) incomplete"
- **Cause:** One or more sections in `SectionRegistry` failed evaluation.
- **Resolution:**
  1. Inspect the **Section Status Cards** at the top of the dashboard. Look for any card showing a red cross (`✗ Incomplete`).
  2. If **Plot Schedule** is incomplete: Ensure at least one plot is added with acreage $> 0.0000$.
  3. If **Cost Calculation Sheet** is incomplete: Open the Cost Sheet tab and click **Finalize & Lock Cost Sheet**.
  4. If **Land Rates** is incomplete: Ensure compensation rates are attested for all land types present in the plot schedule.
  5. If **Checklist** is incomplete: Complete and submit all mandatory statutory checklist requirements (`REVENUE_PLAN`, `APPROVED_PR_SCHEME`).
  6. If **Adjacent Mines** is incomplete: Tag adjacent colliery codes or toggle **"Isolated Colliery"**.

---

### 9.2 "BR-21 Refusing to seal an empty dossier"
- **Cause:** Attempting to forward into an apex sanction state (`CmdSanctionPending` or `AdministrativeApproval`) when zero checklist submissions or uploaded documents exist.
- **Resolution:**
  1. Return to the proposal workspace.
  2. Upload at least one verified PDF artifact (e.g., the Combined Survey Note or Cadastral Map) via the Document Vault.
  3. Ensure mandatory checklist items are submitted.
  4. Re-attempt the forward transition.

---

### 9.3 "HTTP 403: User cannot act on phase / requires permission"
- **Cause:** The active user does not hold the required RBAC role or geographic organizational scope for the proposal.
- **Resolution:**
  1. Check your active scope in the Top Navigation Bar. An Area Land Officer scoped to `Area 4101` cannot act on a proposal belonging to `Area 4102`.
  2. Verify your assigned role in your user profile. Unit tasks can only be acted on by Unit Surveyors or Colliery Managers.
  3. Super Administrators can execute actions across all tiers using wildcard privilege (`*`).

---

### 9.4 "HTTP 400: Mandatory justification comments must be at least 20 characters"
- **Cause:** The forwarding or return remarks entered in the dialog contained fewer than 20 non-whitespace characters (BR-29 / BR-35).
- **Resolution:** Enter a comprehensive operational justification explaining the review decision (e.g., *"Cadastral plots verified against Jamabandi records; no overlaps detected"*).

---

### 9.5 "claims.share_register_not_locked" (in Module 3)
- **Cause:** A citizen or clerk is attempting to file a Form-I claim on a proposal whose share register has not been locked.
- **Resolution:**
  - If the proposal is in `Published` / `APPROVED`, the automated trigger in `TaskWorkflowEngine` locks the share register automatically.
  - If manual intervention is required for legacy proposals: Navigate to `POST /api/claims/share-register` with `{ action: 'lock', proposal_id: "<ID>" }`.

---

### 9.6 "Baseline Land/Budget Limit Breached" (Form-XXII Escalation)
- **Cause:** The total acreage or estimated cost of the proposal exceeds the parent project's sanctioned baseline ceiling.
- **Resolution:**
  - If the project report has an approved revision: Navigate to the parent project in Module 1 and submit a **Form-XXII Board Deviation** to revise the project ceiling.
  - Once the Form-XXII revision is approved by the Board and locked, the proposal limit check will clear, permitting forward progression.

---

*(End of Module 2 User Manual — Proceed to [Module 3: Claims Intake & Share Register](M3_claims_and_share_register.md))*

