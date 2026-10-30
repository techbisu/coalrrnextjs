# COALRR Enterprise Software User Manual

Welcome to the official software user manual for **COALRR** (Coal Land Records & Rehabilitation), the enterprise land acquisition, cadastre management, claim settlement, compensation payroll, and physical possession platform designed for coal mining subsidiaries (including Eastern Coalfields Limited — ECL / Coal India Limited — CIL).

---

## 1. System Overview

### 1.1 Purpose and Mission
COALRR is an integrated, end-to-end digital governance platform that streamlines the complex lifecycle of land acquisition, title verification, compensation disbursement, and rehabilitation & resettlement (R&R) for coal mining projects. 

The platform enforces statutory compliance, eliminates duplicate claims, guarantees mathematical precision across financial calculations, and provides an auditable, cryptographic chain of custody from initial survey demarcation to final land mutation.

### 1.2 Statutory Regimes Supported
COALRR natively supports three distinct legal acquisition mechanisms, each governed by its own statutory workflow state machine, rate catalog, and gazette publication rules:

| Acquisition Regime | Governing Legislation | Key Statutory Stages & Sections | Solatium & Escalation Rules |
|:---|:---|:---|:---|
| **CBA (A&D) Act 1957** | Coal Bearing Areas (Acquisition and Development) Act 1957 | • Section 4 (Intention to prospect)<br>• Section 7 (Intention to acquire)<br>• Section 8 (Objection disposal)<br>• Section 9 (Declaration of acquisition & statutory vesting)<br>• Section 11 (Taking possession) | • 30% Solatium on (Land + Assets)<br>• 12% p.a. statutory escalation on Land Base from Gazette Section 9 date |
| **RFCTLARR Act 2013** | Right to Fair Compensation and Transparency in Land Acquisition, Rehabilitation and Resettlement Act 2013 | • Section 11 (Preliminary Notification)<br>• Section 15 (Hearing of Objections)<br>• Section 19 (Declaration of Acquisition)<br>• Section 21/23 (Enquiry & Award by Collector)<br>• Section 38 (Taking Possession) | • 100% Solatium on (Land + Assets)<br>• 12% p.a. statutory escalation on Land Base under Section 26 from Section 11 notification date |
| **Direct Purchase (DP)** | Bilateral Negotiated Settlement / Registration Act 1908 | • Private negotiation with land losers<br>• Board/Committee Sanction<br>• Execution of Sale Deed (`deed_reg_no`)<br>• Title Mutation | • Mutually agreed commercial consideration<br>• Zero statutory solatium (0%)<br>• Zero escalation (0%) |

---

## 2. End-to-End Workflow Lifecycle

COALRR orchestrates land acquisition and rehabilitation across five integrated modules:

```mermaid
flowchart LR
    M1["<b>Module 1</b><br>Master Data & Project Baseline<br><i>/admin/master-data, /projects</i>"] --> M2["<b>Module 2</b><br>Acquisition Proposals<br><i>/land-acquisition</i>"]
    M2 --> M3["<b>Module 3</b><br>Claims & Share Register<br><i>/claims, Citizen Portal</i>"]
    M3 --> M4["<b>Module 4</b><br>Compensation & R&R Payroll<br><i>/payrolls, /rnr-payrolls</i>"]
    M4 --> M5["<b>Module 5</b><br>Possession & Disbursement<br><i>/possession, /disbursement</i>"]
```

### Module Breakdown
1. **Module 1: Master Data, Cadastral Hierarchy & Project Baseline**
   - Establishes the authoritative spatial, administrative, and organizational hierarchy: States, Districts, Blocks, Police Stations, ECL Areas, Mines/Collieries, Mouzas (LGD codes & JL numbers), Khatians (RoR ledgers), and Land Plots.
   - Configures statutory compensation rate rules (`master.comp_rate_config`).
   - Creates Mining Projects, defines baseline land and financial ceilings, and formally **locks baselines** to enforce strict statutory budget boundaries.
2. **Module 2: Land Acquisition Proposal Management**
   - Drafts acquisition proposals under CBA, RFCTLARR, or Direct Purchase regimes.
   - Defines plot schedules, maps cadastral boundaries using GIS polygon overlays, and calculates required acreage.
   - Runs proposals through dynamic, multi-tier checklist vetting (Unit → Area → HQ).
   - Generates and cryptographically signs statutory forms (e.g., Form-VII, Form-XVI).
   - Executes Apex Board Sanctions and transitions proposals to **PUBLISHED** status, freezing plots to prevent duplicate acquisition.
3. **Module 3: Claim Intake, Scrutiny & Share Register**
   - Publishes acquisition schedules for public claim intake via the Citizen Portal or assisted intake by the Unit Land Clerk.
   - Automatically cross-references claims against pre-seeded RoR (Record of Rights) Khatian shareholdings.
   - Facilitates Joint Field Verification and title scrutiny by Unit Surveyors and Area Land Officers.
   - Publishes the final **Share Register**, locking approved ownership shares for compensation computation.
4. **Module 4: Compensation & R&R Payroll Generation**
   - Automatically computes statutory compensation awards (Base Land Value × Multipliers + Assets + Solatium + Escalation).
   - Evaluates Rehabilitation and Resettlement (R&R) entitlements (cash packages or employment quotas per CIL R&R Policy).
   - Enforces the **Anti-Duplication Ledger** and generates unique statutory award sequence numbers (`allocate_award_no()`).
   - Publishes formal Award Letters and obtains Area Finance Manager vetting.
5. **Module 5: Physical Possession & Financial Disbursement**
   - Issues Section 11 / Section 38 Possession Notices to land occupants.
   - Conducts on-site boundary demarcation with survey pillars and records field hand-over certificates.
   - Manages Revenue Mutation with District Authorities to transfer legal title to the coal company.
   - Disburses compensation via Direct Benefit Transfer (DBT/CMPFO/PFMS) against verified bank accounts.

---

## 3. User Roles & Persona Directory

Access control in COALRR is governed by a strict 4-tier Role-Based Access Control (RBAC) hierarchy:
$$\text{UNIT} \subset \text{AREA} \subset \text{HQ} \subset \text{BOARD}$$

### 3.1 Persona Profiles

```mermaid
classDiagram
    class UNIT_TIER {
        Land Clerk
        Surveyor
        Colliery Manager
        Project Agent
    }
    class AREA_TIER {
        Area Land Officer
        Area Land Cell Member
        Area General Manager
        Area Finance Manager
    }
    class HQ_TIER {
        Land Officer LRE
        GM LRE
        GM Planning
        GM Finance
        GM Safety
    }
    class BOARD_TIER {
        Director / CMD
        Super Administrator
    }
    UNIT_TIER <|-- AREA_TIER : Inherits
    AREA_TIER <|-- HQ_TIER : Inherits
    HQ_TIER <|-- BOARD_TIER : Inherits
```

| Persona / Role | Tier Scope | Primary Responsibilities | Key UI Routes & Tools |
|:---|:---|:---|:---|
| **Super Administrator** | `BOARD` (`*`) | Full system administration, user provisioning, role & permission mapping, organizational scope assignment, master data configuration. | `/admin`, `/admin/users`, `/admin/roles`, `/admin/master-data`, `/admin/audit-logs` |
| **Land Clerk** | `UNIT` | Data entry for cadastral plots, Khatians, and land loser records; assisted claim intake for citizens; uploading initial Jamabandi/RoR documents. | `/claims`, `/claims/new`, `/admin/master-data/mouza`, `/land-acquisition` |
| **Unit Surveyor** | `UNIT` | Cadastral GIS mapping, plot boundary verification, joint measurement surveys, ground truthing, generating and signing Form-XVI survey certificates. | `/land-acquisition/[id]/schedule`, `/land-acquisition/[id]/gis`, `/claims/[id]/survey` |
| **Colliery Manager** | `UNIT` | Unit-level operational endorsement of acquisition proposals; review of surface right requirements; verification of mining obstruction clearings. | `/land-acquisition`, `/land-acquisition/[id]/review`, `/projects/[id]` |
| **Project Agent** | `UNIT` | Unit executive clearance; verifies proposals against colliery production schedules; approves preliminary documentation before Area escalation. | `/land-acquisition`, `/land-acquisition/[id]/review`, `/projects` |
| **Area Land Officer** | `AREA` | Scrutinizes proposal documentation; coordinates with District Land Acquisition Officers (DLAO); conducts title searches; manages Area Land Cell reviews. | `/land-acquisition`, `/claims`, `/payrolls`, `/reports` |
| **Area General Manager (AGM)** | `AREA` | Administrative and financial sanction at Area level; endorses proposals for onward transmission to Subsidiary Headquarters (HQ). | `/land-acquisition/[id]/review`, `/projects`, `/payrolls` |
| **GM (LRE) / Land Officer (LRE)** | `HQ` | Land, Revenue & Estate department review; statutory gazette notification tracking (Section 4, 7, 9); inter-departmental HQ vetting coordination. | `/land-acquisition`, `/land-acquisition/[id]/gazette`, `/projects` |
| **GM Planning / GM Finance / GM Safety** | `HQ` | Concurrent technical, financial, and environmental/mine safety vetting of acquisition proposals prior to Board placement. | `/land-acquisition/[id]/vetting`, `/payrolls` |
| **Director / CMD** | `BOARD` | Apex executive approval; accords formal administrative and expenditure sanction; sanctions project baseline modifications (Form-XXII). | `/land-acquisition/[id]/sanction`, `/projects/[id]/baseline`, `/admin/reports` |
| **Citizen / Landowner** | `PUBLIC` | Submits land compensation claims; uploads Aadhaar, PAN, and RoR documents; tracks claim scrutiny status; files objections. | `/citizen/portal`, `/citizen/claims`, `/citizen/track` |

---

## 4. UI/UX Navigation & Design Language

COALRR utilizes an enterprise design system adhering to strict accessibility, layout stability, and state-transparency standards.

### 4.1 Global Layout Architecture
- **Top Navigation Bar:**
  - Displays current Subsidiary branding (e.g., Eastern Coalfields Limited).
  - Search trigger (`Ctrl + K` / `Cmd + K`) for instant navigation to any Project, Proposal, or Plot.
  - Active Organizational Scope indicator (e.g., `HQ`, `Area: Sitarampur`, or `Colliery: Damagoria`).
  - Language toggle (English / Hindi / Bengali).
  - User profile menu with active roles, permissions, and logout actions.
- **Left Collapsible Navigation Sidebar:**
  - Categorized into functional domains: **Dashboards**, **Projects & Baselines**, **Land Acquisition**, **Claims & Scrutiny**, **Payrolls & Awards**, **Possession & Ledger**, and **Administration**.
  - Automatically filters items based on user permissions (`hasPermission`).
- **Breadcrumb Trail:**
  - Provides hierarchical context on all nested pages (e.g., `Home > Projects > Damagoria OCP > Proposals > PROP-2026-001`).
- **Unified Action Header:**
  - Contains page title, brief operational description, active status badge, and primary action buttons (e.g., `+ New Proposal`, `Lock Baseline`, `Submit Review`).

### 4.2 Status Badge Semantics
All workflow states and entity lifecycle stages use standardized, accessible color tokens:

| Badge Variant | Semantic Meaning | Example Application |
|:---|:---|:---|
| <span style="background-color:#f1f5f9;color:#475569;padding:2px 8px;border-radius:4px;border:1px solid #cbd5e1;font-weight:600;">DRAFT</span> | Mutable, under preliminary preparation | Initial proposal creation, draft payroll |
| <span style="background-color:#fef3c7;color:#92400e;padding:2px 8px;border-radius:4px;border:1px solid #fde68a;font-weight:600;">IN_REVIEW</span> | Pending operational scrutiny or vetting | Under review by Area Land Cell, HQ Vetting |
| <span style="background-color:#dcfce7;color:#166534;padding:2px 8px;border-radius:4px;border:1px solid #bbf7d0;font-weight:600;">APPROVED</span> | Formal administrative approval granted | Board Sanctioned, Apex Clearance |
| <span style="background-color:#e0f2fe;color:#075985;padding:2px 8px;border-radius:4px;border:1px solid #bae6fd;font-weight:600;">PUBLISHED</span> | Legally binding, open to downstream action | Proposal published for claim intake, Award published |
| <span style="background-color:#fee2e2;color:#991b1b;padding:2px 8px;border-radius:4px;border:1px solid #fecaca;font-weight:600;">REJECTED / VOID</span> | Rejected during vetting or revoked | Returned for correction, superseded baseline |

### 4.3 KPI Strips and Threshold Indicators
Across project and proposal overview screens, KPI tiles display vital statistics with automatic color transitions:
- **Acreage Utilization Progress Bar:**
  - Green (< 85%): Acquisition well within sanctioned project baseline.
  - Amber (85% – 99%): Approaching baseline limits; warning displayed.
  - Red (≥ 100%): Baseline exhausted; system blocks further proposal submission without formal Form-XXII Board Deviation Approval.
- **Budget Ceiling KPI:**
  - Formats figures in Indian Rupee denomination (e.g., `₹ 45.20 Cr`) using strict financial precision rules.

### 4.4 Form Validation & Error Display
- **Real-time Field Validation:** Forms utilize `mode: 'onTouched'` and `reValidateMode: 'onChange'`. Field errors appear immediately upon blurring and update dynamically during correction.
- **Error Placement:** Errors render directly beneath the offending input using the standard `<FormMessage>` container with fixed line height to eliminate layout shift.
- **Accessible Attributes:** Fields automatically toggle `aria-invalid="true"` and associate with their error description via `aria-describedby`.

---

## 5. User Manual Directory & Module Guides

For detailed, step-by-step instructions on each functional module, refer to the individual guides:

1. [**Module 1: Master Data, Cadastral Setup & Project Baseline**](M1_master_data_and_setup.md)
   - Configuring Administrative & Revenue Hierarchies (States, Districts, Blocks, Mouzas, Khatians, Plots).
   - Setting up Mining Projects, defining baselines, and locking baseline constraints.
   - Configuring Compensation Rate Catalogs and assigning User Scopes.
2. [**Module 2: Land Acquisition Proposals & Gazette Management**](M2_land_acquisition_proposal_workflow.md)
   - Initiating CBA / RFCTLARR / Direct Purchase proposals.
   - Plot schedule definition, GIS validation, checklist verification, and Form-VII/XVI signing.
   - Multi-tier desk routing (Unit -> Area -> HQ), cryptographic dossier sealing, gazette milestone publishing, and M3 plot hand-off.
3. [**Module 3: Claims Intake, Joint Survey & Share Register**](M3_claims_and_share_register.md) *(Coming Soon)*
   - Citizen claim registration, Assisted Mode entry, cadastral RoR matching, and Share Register publishing.
4. [**Module 4: Compensation & R&R Payroll Processing**](M4_compensation_and_payroll.md) *(Coming Soon)*
   - Award calculation, statutory solatium & escalation, PWD/Forest asset valuation, and award publishing.
5. [**Module 5: Physical Possession, Demarcation & Disbursement**](M5_possession_and_disbursement.md) *(Coming Soon)*
   - Possession notice tracking, field pillar hand-over, title mutation, and bank ledger disbursement.

---

## 6. Technical Support & Helpdesk

If you encounter system issues, validation blocks, or data discrepancies:
- **In-App Issue Reporting:** Click the **Help & Feedback** button on the bottom-right corner of any screen to capture page context and error logs.
- **System Administrator Contact:** Contact your Subsidiary Central IT / Land Department Administrator.
- **Audit Logging:** Every create, update, review, and lock transaction is immutably logged with user identity, timestamp, IP address, and cryptographic record diffs.
