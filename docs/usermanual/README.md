# COALRR Enterprise Platform — Master User Manual

Welcome to the comprehensive, step-by-step user manual for **COALRR (Coal Land Records & Rehabilitation)**.

COALRR is the enterprise digital platform built for Coal India Limited (CIL) subsidiaries (including Eastern Coalfields Limited — ECL) to govern the complete lifecycle of coal mining land acquisition, cadastral land management, citizen claims, compensation computation, physical possession handover, demographic PAF censuses, R&R grants, cryptographic disbursement ledgers, land loser employment, and resettlement colony management.

---

## 1. Manual Structure & Module Roadmap

This user manual is divided into 10 operational modules matching the daily responsibilities of colliery surveyors, revenue clerks, area finance officers, and general managers:

```mermaid
flowchart TD
    M1["M01: Project Master & Baselines\nMine Area, Mouza Mapping, Budget & Acreage Ceilings"] --> M2["M02: Land Acquisition Proposals\nCBA, RFCTLARR, Direct Purchase & Plot Schedules"]
    M2 --> M3["M03: Citizen Claims & Verification\nForm-I Submission, RoR Match, 21-Day Notice"]
    M3 --> M4["M04: Compensation Payroll\nLand & Asset Valuations, Solatium, Award Letter"]
    M2 --> M5["M05: Physical Possession\nDemarcation, GPS Pillars, Satellite Check, Form-IV"]
    M3 --> M6["M06: PAF Census\nDisplaced vs Affected Census, Dwelling RoR, PAN Lock"]
    M6 --> M7["M07: R&R Asset Payroll\nStatutory Grants, Shifting/House Package, Vulnerability"]
    M4 --> M8["M08: Disbursement Ledger\n4-Way Gate, Bank DBT Orders, Form-D Ledger, BR-2 XOR Burn"]
    M7 --> M8
    M5 --> M8
    M3 --> M9["M09: Employment Management\nForm-A Pooling, 10-Stage Workflow, Milestones, GM (L&RE) Appointment"]
    M6 --> M10["M10: Resettlement Colony\nColony Master, Plot Demarcation, PAF Allotment & Handover"]
```

### Table of Contents

| Module Document | Scope & Statutory Purpose | Primary Operating Roles |
|:---|:---|:---|
| [**M01: Project Management**](./M01_Project_Management.md) | Project Master Setup, Area/Unit Mapping, Mouza Tagging, Baseline Ceilings, Project Baseline Lock | Area General Manager, Planning GM, System Admin |
| [**M02: Land Acquisition**](./M02_Land_Acquisition.md) | Proposals (CBA Mode 1, RFCTLARR Mode 2, Direct Purchase Mode 6), Plot Schedules, Golden Invariant ($B + C \equiv T$), Form-XVI, Form-VII, Multi-tier Forward/Return, ZIP Docket | Colliery Surveyor, Area Revenue Officer, HQ L&RE, GM L&RE |
| [**M03: Citizen Claims**](./M03_Citizen_Claims.md) | Citizen Portal Onboarding, Form-I Land Claim Submission, Identity & Bank Account Verification, Share Register Reconciliation, Form-III Public Notice | Land Loser Citizen, Unit Land Clerk, Revenue Officer |
| [**M04: Compensation Payroll**](./M04_Compensation_Payroll.md) | Compensation Batch Creation, Land Base Rate, Asset Valuations (Structures/Trees), 100%/30% Solatium, 12% p.a. Escalation, 4-Eye Anti-Duplication Certificate | Revenue Officer, Area Finance Manager, GM Finance |
| [**M05: Physical Possession**](./M05_Physical_Possession.md) | 5-Year Mining Schedule Chunking, Boundary Demarcation Pillars ($P_1 \dots P_n$), GPS Accuracy & Closure Check, Satellite Freeze Ray-Cast, Form-IV ₹10 Stamp Paper, Collector Sign-off | Surveyor, Colliery Manager, District Collector |
| [**M06: PAF Census**](./M06_PAF_Census.md) | Household Survey, Family Head & Member Rosters, Dwelling & Asset Enumeration, Displaced vs Affected Classification (BR-46), PAN Validation, Census Baseline Lock | Welfare Officer, Revenue Inspector, Project Officer |
| [**M07: R&R Asset Payroll**](./M07_RnR_Asset_Payroll.md) | R&R Package Batch Creation, Materializing Locked PAFs, Statutory Cash Grants (Subsistence, Shifting, Cattle Shed), Vulnerability Assistance, R&R Award Sanction | Area R&R Officer, Area Finance Manager, HQ L&RE / GM L&RE |
| [**M08: Disbursement Ledger**](./M08_Disbursement_Ledger.md) | 4-Way Convergence Gate, Payment Order Generation, Batch CSV Export to SBI/PFMS, Return File UTR Settlement, BR-2 XOR Entitlement Burn, Cryptographic Form-D Ledger | Area Finance Officer, Cashier, General Manager Finance |
| [**M09: Employment Management**](./M09_Employment_Management.md) | End-to-End Nomination to Appointment (10 Workflow Stages): Land Pooling (≥ 2.00 ac), Form-A/V/VI & Document Center, Unit Proposal, Area Scrutiny, HQ (L&RE) Screening & Offline Milestones, 21-Day Notice, Medical Board, 10 Readiness Checks & GM (L&RE) Appointment | Citizen/Nominee, Colliery Manager, Area Land Officer, Area GM, Land Officer (L&RE), GM (L&RE) |
| [**M10: Resettlement Colony**](./M10_Resettlement_Colony.md) | Colony Master Demarcation, Residential Plot Earmarking, Displaced PAF Pairing, Allotment Certificate Generation, Ground Possession Handover | Town Planner, Area Civil Engineer, Project Officer |

---

## 2. Statutory Acquisition Modes: Comparative Architecture

The COALRR platform natively branches its workflow state machines, calculation engines, and possession gates based on three distinct statutory acquisition regimes:

```mermaid
flowchart TD
    REGIME{"Select Statutory Regime"}
    
    REGIME -->|Mode 1| CBA["CBA Act 1957 (Mode 1)\nCoal Bearing Areas Act"]
    REGIME -->|Mode 2| RFCTLARR["RFCTLARR Act 2013 (Mode 2)\nFair Compensation & Transparency"]
    REGIME -->|Mode 6| DP["Direct Purchase (Mode 6)\nBilateral Negotiated Deed"]
    
    CBA --> CBA_FLOW["• Gazette: Sec 4, 7, 9\n• Solatium: 30%\n• Escalation: 12% p.a. from Sec 9\n• Vesting: Automatic Central Govt\n• Possession Gate: Mandatory Form-IV"]
    
    RFCTLARR --> RFCTLARR_FLOW["• Gazette: Sec 11, 15, 19, 21\n• Solatium: 100%\n• Escalation: 12% p.a. from Sec 11\n• Multiplier: 1.0x (Urban) to 2.0x (Rural)\n• Possession Gate: Mandatory Form-IV"]
    
    DP --> DP_FLOW["• No Gazette Notification\n• Solatium: 0% (Commercial Price)\n• Escalation: 0%\n• Sale Deed: Sub-Registrar Office\n• Possession Gate: Bypassed by Deed Reg"]
```

### Detailed Statutory Comparison Matrix

| Statutory Dimension | CBA (A&D) Act 1957 (Mode 1) | RFCTLARR Act 2013 (Mode 2) | Direct Bilateral Purchase (Mode 6) |
|:---|:---|:---|:---|
| **Governing Statute** | Central Act No. 20 of 1957 | Central Act No. 30 of 2013 | Indian Contract Act 1872 & Registration Act 1908 |
| **Primary Statutory Stages** | Section 4 (Prospecting) $\to$ Section 7 (Intention) $\to$ Section 8 (Objections) $\to$ Section 9 (Vesting) $\to$ Section 11 (Possession) | Section 11 (Preliminary) $\to$ Section 15 (Objections) $\to$ Section 19 (Declaration) $\to$ Section 23 (Award) $\to$ Section 38 (Possession) | Bilateral Negotiation $\to$ Purchase Committee Sanction $\to$ Sale Deed Execution $\to$ Land Revenue Mutation |
| **Solatium Multiplier** | Exactly **30%** on Total Market Value (Land + Assets) | Exactly **100%** on Total Market Value (Land + Assets) | **0%** (Commercial package negotiated inclusive of all damages) |
| **Statutory Escalation** | **12% per annum** on Land Base Value from Section 9 Gazette date to Award | **12% per annum** under Section 26 from Section 11 Notification date to Award | **0%** (Not applicable to commercial purchase) |
| **Rural Area Multiplier** | Flat $1.0\times$ (Fixed under CBA Schedule) | Sliding scale from $1.1\times$ to $2.0\times$ based on distance from nearest urban boundary | Fixed agreed unit rate per decimal/bigha |
| **Legal Title Vesting** | Automatic legal vesting in the Central Government / Coal Company upon Section 9 publication | Title vests upon execution of formal Award by District Collector and payment under Section 38 | Title vests strictly upon stamp duty payment and registration of Sale Deed (`deed_reg_no`) |
| **Possession-Before-Payment Sequence (BR-04)** | **MANDATORY**: Form-IV physical handover must be `SIGNED_LOCKED` before disbursement | **MANDATORY**: Form-IV physical handover must be `SIGNED_LOCKED` before disbursement | **BYPASSED**: Payment is released at or immediately prior to Deed Registration |
| **R&R Entitlement Application** | CIL R&R Policy 2012 applies | RFCTLARR Second Schedule + CIL R&R Policy 2012 | Mutually agreed commercial package or CIL R&R Policy benefits |

---

## 3. Universal Field Edge Cases & Exception Protocols

Field land acquisition across coal mining belts encounters frequent administrative, legal, spatial, and genealogical obstacles. The COALRR platform enforces deterministic exception protocols across all modules:

### 3.1 Typology of Field Edge Cases Covered

1. **Title Disputes & Fractional Co-Sharers (M03 / M04 / M08)**:
   - Multiple heirs claiming the same Khatian; undivided joint families where one brother consents to sell and another files a civil court title suit.
   - *Protocol*: System locks the disputed parcel, executes **Tribunal Transformation (BR-13)** routing disputed compensation to the District Court account, while allowing undisputed co-sharers to receive payments independently (**BR-05 Per-Payee Isolation**).
2. **Mortgaged Land & Institutional Bank Liens (M03 / M04)**:
   - Acquired land parcel mortgaged to State Cooperative Banks, SBI, or commercial agricultural lenders.
   - *Protocol*: Tripartite lien deduction line created in Module 04; payment order issues two cheques/DBT transfers (one directly clearing bank outstanding against an official NOC, and balance to the land loser).
3. **Discrepancy Between RoR Khatian Area and Ground DGPS Area (M02 / M05)**:
   - Physical boundary enclosed by survey pillars is smaller or larger than the recorded Khatian area due to river erosion, alluvion/diluvion, or historical paper errors.
   - *Protocol*: Net available area is strictly bounded by the minimum of $(\text{Ground Demarcated Area}, \text{RoR Recorded Area})$; excess area triggers a Form-VII Cadastral Resurvey Docket before possession sign-off.
4. **Direct Purchase Failure & Statutory Conversion (M02 / M06)**:
   - Bilateral negotiation fails due to exorbitant landowner demand or unresolvable co-sharer deadlock.
   - *Protocol*: Area Land Officer triggers **Regime Conversion Workflow**, transitioning the proposal from Mode 6 to Mode 1 (CBA Act) or Mode 2 (RFCTLARR), carrying forward existing cadastral schedules without data loss.
5. **Death of Nominee / Candidate Disqualification (M09)**:
   - Selected family nominee passes away or fails Initial Medical Examination (IME) Category-A after screening committee approval.
   - *Protocol*: Committee records medical/death disqualification; the nominee pool or family retains its $\ge 2.0000$ acre entitlement and is permitted to nominate an alternative eligible legal heir.
6. **Failed Bank Transfers (Bounced DBT / Dormant Account) (M08)**:
   - DBT transfer rejected by the destination bank due to invalid IFSC, account dormant, or name mismatch.
   - *Protocol*: Order line transitions to `FAILED_BOUNCED`; system isolates the line into the Rectification Queue, prompts for fresh bank passbook proof, and allows re-issue without corrupting the Form-D ledger.

---

## 4. User Roles, Organizational Levels & Offline Authorities

Access control in COALRR is strictly organized into **three operational software login levels** (`UNIT`, `AREA`, and `HQ (L&RE)`), plus the separate **Citizen Portal** for landowners and nominees:

```
UNIT (Colliery / Mine Office)  →  AREA (Area GM Office)  →  HQ (L&RE Department Only)
```

> [!IMPORTANT]
> **HQ Login Boundary & Offline Corporate Approvals**:
> At Corporate Headquarters (`HQ`), **only officers of the Land & Revenue / Estate (L&RE) Department and the General Manager (GM L&RE)** operate inside the software. All apex corporate authorities and external statutory bodies — including **Director (Personnel)**, **Director (Technical)**, **Director (Finance)**, **Chairman-cum-Managing Director (CMD)**, **Corporate Board of Directors**, **Ministry of Coal**, **HQ 3-Member Screening Committee**, **Colliery/Apex Medical Board**, and **District Police** — operate **offline** with no interactive software login accounts. Their signed approvals, committee minutes, sanctions, and clearances are recorded into the system by HQ (L&RE) or Area officers on the **Milestones** tab (with letter reference numbers, dates, and scanned PDF copies).

### 4.1 Software Login Levels & Roles

1. **Unit Level (`UNIT` — Colliery / Mine Office)**
   - **Unit Land Clerk / Dealing Clerk**: Assists citizens, verifies revenue records, uploads supporting land documents, and downloads/uploads signed Form-XVI and Form-VII copies from Module 2 when processing employment files.
   - **Unit Surveyor**: Conducts cadastral polygon mapping, boundary pillar demarcation ($P_1 \dots P_n$), GPS survey checks, and Mine Working Plan overlays.
   - **Colliery Manager / Mine Agent**: Endorses operational necessity, accepts and verifies employment intake files, drafts Unit Advisory Proposals, signs Form-B and Form-IV possession hand-over, and forwards files to the Area Office.
2. **Area Level (`AREA` — Area General Manager's Office)**
   - **Area Land Officer (ALDO / Revenue Officer)**: Scrutinizes land titles, Khatian ownership records, Form-I claims, exhaustion/quota sheets, original certificates, and Patta land records; signs Area-stage certificates (including Form-XVI in M02 and Area employment forms in M09).
   - **Area Finance Manager (AFM)**: Vets compensation payroll batches, verifies bank mandates, endorses 4-eye anti-duplication certificates, and sanctions disbursement payment orders.
   - **Area General Manager (Area GM)**: Exercises administrative review over Area proposal forwardings, Area Land Cell recommendations (Form-XIII), conditional female nominee counselling (Form-XXIII) and Patta agreements (Form-XX), and colony plot earmarking.
3. **Corporate Headquarters Level (`HQ` — L&RE Department Only)**
   - **Land Officer (L&RE)**: Conducts HQ-level scrutiny of land proposals and employment dossiers, prepares HQ legal agreements and attestation forms, records offline corporate/committee/police/medical clearances on the **Milestones** tab, and schedules Medical Board examinations.
   - **General Manager (GM L&RE)**: Oversees HQ L&RE operations, approves the **21-Day Public Website Notice**, verifies all statutory readiness checks, and serves as the **sole final authority** who executes the **Appointment Order** and allocates the permanent Job Serial Code.
   - **System / Super Administrator**: Manages system configuration, user role/scope assignments, and audit settings.

### 4.2 Offline Authorities (No Software Login — Recorded via Milestones)

- **Corporate Board of Directors**: Board resolutions sanctioning land acquisition or employment cases.
- **Chairman-cum-Managing Director (CMD)**: Executive sanction orders (recorded after Corporate Board sanction where required).
- **Functional Directors (Director Personnel / Technical / Finance)**: Administrative consents and sanctions recorded via scanned signed orders.
- **HQ 3-Member Screening Committee, Medical Board & District Police**: Committee minutes, Form-O medical fitness certificates, and police character verification reports recorded under the **Milestones** and **Medical Board** tabs.

---

## 5. System Access, Login & Navigation

### 5.1 Accessing the Platform

1. Open your certified modern web browser (Google Chrome v115+, Microsoft Edge v115+, or Mozilla Firefox v115+).
2. Enter the official secure URL: `https://coalrr.ecl.gov.in` (or your internal intranet address).
3. The platform displays the unified **Single Sign-On (SSO) & Secure Authentication Portal**.

> 📸 **Screenshot Placeholder**: Secure Login Screen
> *Visual Description*: Login card featuring Coal India / ECL logo, Employee ID / Username input, Password input, Security Captcha challenge, and 'Sign In' button.
> *File Path*: `usermanual/screenshots/m00_login_screen.png`

### 5.2 Two-Factor Authentication (2FA) & Role Activation

1. Enter your assigned official **User ID** and **Password**.
2. Solve the numerical Captcha challenge.
3. Click **Sign In**.
4. If accessing from outside the secure intranet or performing high-security financial transactions, an OTP (One-Time Password) will be dispatched to your registered official mobile number. Enter the OTP to finalize authentication.
5. Upon successful authentication, your active organizational scope (e.g., *Salanpur Area — Dalmiya Colliery*) is loaded into session memory.

---

## 6. Main Navigation & Interface Anatomy

The COALRR interface is designed according to enterprise clean architecture standards:

> 📸 **Screenshot Placeholder**: Enterprise Application Shell & Navigation
> *Visual Description*: Top header displaying ECL logo, active Project/Area badge, current user profile, and notification bell. Left collapsible sidebar displaying Module 1 through Module 10 navigation links.
> *File Path*: `usermanual/screenshots/m00_dashboard_shell.png`

### 6.1 Interface Zones

1. **Top Application Bar**:
   - **Active Organization Scope Badge**: Displays your active Operating Tier (e.g., `[AREA: SANKARPUR]`).
   - **Notification Bell**: Displays actionable alerts for pending workflow items (e.g., *'Proposal PR-2026-004 awaiting Form-XVI endorsement'*).
   - **User Profile & Switch Scope**: Displays your name, assigned roles, and allows multi-area officers to switch operating jurisdictions.
2. **Left Navigation Sidebar**:
   - Direct links to **Dashboard**, **Projects (M01)**, **Land Proposals (M02)**, **Claims & Share Register (M03)**, **Compensation Payroll (M04)**, **Physical Possession (M05)**, **PAF Census (M06)**, **R&R Asset Payroll (M07)**, **Disbursement Ledger (M08)**, **Employment Management (M09)**, and **Resettlement Colony (M10)**.
3. **Main Content Workspace**:
   - Displays real-time data tables, interactive CAD/GIS cadastral maps, multi-step application wizards, and document generation preview cards.
4. **Action Dock (Sticky Bottom Bar)**:
   - Contains statutory transition action buttons (e.g., **Save Draft**, **Run Checklist**, **Forward to Area**, **Return to Unit**, **Sign & Lock**).

---

## 7. Universal System Conventions & Icons

Across all 10 modules, the following universal visual indicators are used:

| Badge / Icon | Status Meaning | Officer Action Required |
|:---:|:---|:---|
| 🟢 `LOCKED` / `APPROVED` | Entity is finalized, cryptographically stamped, and immutable. | Read-only access. No modifications permitted. |
| 🟡 `UNDER_VETTING` / `PENDING` | Entity is undergoing multi-tier scrutiny or statutory review. | The officer holding active workflow custody must review checklists and take forward/return action. |
| 🔴 `RETURNED` / `DISPUTED` | Deficiencies identified during vetting, or court dispute active. | Must review deficiency remarks, rectify documents/values, and re-submit. |
| 🔒 `BASELINE_LOCKED` | Boundary parameters (acreage/budget) permanently sealed. | Variances require formal supersession amendment. |

---

*Continue to [Module 1: Project Management & Baselines](./M01_Project_Management.md) to begin setting up your mining area.*
