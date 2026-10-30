# Checklist Service UI/UX Comprehensive Design Plan

> **Authoritative Specification**: UI/UX Architecture, Information Architecture, Screen Blueprints, Interaction Flows, Component Specs, Accessibility, and Design System Integration for the Generic Checklist Service in COALRR.  
> **Document Location**: `docs/ui-ux/ChecklistService_UIUX_Plan.md`  
> **Target Version**: v2.4 (Statutory Progressive Unlocking & Real-Time Desk Sync)  
> **Architectural Adherence**: Clean Architecture / DDD, Tailwind v4 Semantic Design System, Zero Inline Hardcoding, Full i18n (en/hi), WCAG 2.1 AA Compliance.

---

## 1. Executive Summary

The **COALRR Checklist Service** is a centralized, enterprise-grade statutory compliance and rule evaluation engine. It orchestrates dynamic pre-conditions, regulatory clearances, physical document verifications, and legal form generation across coal land acquisition lifecycle workflows—specifically covering:
- **CBA Act 1957** (`acq_mode_id = 1` / `MODULE_CODES.LAND_SCHEDULE_CBA`)
- **Direct Purchase** (`acq_mode_id = 6` / `MODULE_CODES.LAND_SCHEDULE_DP`)
- **RFCTLARR 2013** (`acq_mode_id = 2` / `MODULE_CODES.LAND_SCHEDULE_RFCTLARR`)
- **Downstream Lifecycles**: Compensation Payroll (`MODULE_CODES.COMPENSATION_PAYROLL`), Employment Applications (`MODULE_CODES.EMPLOYMENT_APP`), and Form-I Claims (`MODULE_CODES.FORM_I_CLAIM`).

### 1.1 Problem Statement & Strategic Objective
In land acquisition operations across Coal India Limited (CIL) subsidiaries (ECL, BCCL, CCL, etc.), proposals historically suffered from compliance opacity:
1. Missing statutory clearances (Forest Stage-I/II, Debottar consent, Mine Boundary safety certificates) were discovered late at the Board/CMD stage, causing months of administrative recycling.
2. Officers had no single desk view uniting physical file uploads, automated plot computations, and statutory legal templates (Form-IV, Form-XXII).
3. Transitions were executed without verifiable compliance locks.

The **Checklist Service UI** solves this by delivering an **action-oriented, progressive workspace**:
- Dynamic Abstract Syntax Tree (AST) condition evaluation (`show_if`) tailoring requirements in real time to the proposal's land characteristics.
- **Sequential Statutory Stage Unlocking**: Grouping compliance rules into legal stages (`INIT`, `SECTION_4`, `SECTION_7`, `SECTION_9`, `SECTION_11`), locking historical records as immutable audits while focusing active desks on the current stage.
- **Dual-Engine Workspace**: Side-by-side integration of **Docx Generator Engine** (legal templates) and **FileManager Service** (scanned clearances & records).
- **Hard Gatekeeper Integration**: Blocking irreversible workflow routing (`UnifiedRoutingActionDialog`) until 100% of current-stage mandatory rules are satisfied.
- **Zero-Latency Multi-Desk Sync**: Real-time Server-Sent Events (`SSE`) propagating compliance updates across unit, area, and HQ screens instantaneously.

---

## 2. Information Architecture (IA)

The Checklist Service bridges domain entities, rule configuration catalogs, physical document assets, and workflow state machines.

### 2.1 System Conceptual Model

```mermaid
classDiagram
    direction TB
    class CheckableEntity {
        +UUID id
        +String moduleCode
        +String checkableType
        +String currentState
        +Number acqModeId
        +JSON contextSnapshot
    }
    class GenericEntityContextResolver {
        +resolveContext(entityId)
        +mergeFacts(plots, flags)
    }
    class ChecklistRequirementRule {
        +UUID chk_id
        +String chk_code
        +String title
        +String rule_type
        +Boolean is_mandatory
        +JSON show_if_ast
        +JSON input_schema
        +String stage_code
        +Number stage_order
    }
    class ChecklistSubmission {
        +UUID sub_id
        +UUID chk_id
        +String status
        +UUID document_id
        +JSON user_input
        +UUID actor_user_id
        +DateTime updt_ts
    }
    class WorkflowGuard {
        +validateStageClearance()
        +canTransition()
    }
    class DocxGeneratorEngine {
        +compileTemplate(templateCode)
        +signDocument(documentId)
    }

    CheckableEntity --> GenericEntityContextResolver : hydrates context
    GenericEntityContextResolver --> ChecklistRequirementRule : evaluates AST conditions
    ChecklistRequirementRule --> ChecklistSubmission : records compliance
    ChecklistSubmission --> WorkflowGuard : gates state transition
    ChecklistRequirementRule --> DocxGeneratorEngine : projects legal forms
```

### 2.2 Entity Hierarchy & Statutory Progressive Stage Mapping

For Land Acquisition Proposals (`CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE`), requirements are organized hierarchically across 5 statutory tiers:

```mermaid
flowchart TD
    subgraph CBA_Workflow["CBA Act 1957 Statutory Stages (acq_mode_id = 1)"]
        S1["Stage 1: INIT (Initiation & Records)"] --> S2["Stage 2: SECTION_4 (Draft Notification)"]
        S2 --> S3["Stage 3: SECTION_7 (Objection Enquiry)"]
        S3 --> S4["Stage 4: SECTION_9 (Vesting Declaration)"]
        S4 --> S5["Stage 5: SECTION_11 (Possession Notice)"]
    end

    subgraph INIT_Rules["Stage 1 Requirements"]
        R1_1["Form-IV Proposal Initiation Sheet (Docx)"]
        R1_2["Forest Clearance Stage-1 Certificate (Upload)"]
        R1_3["Tenancy Land Schedule Invariant Verification (Auto)"]
        R1_4["Mine Safety & Boundary Certificate (Upload)"]
    end

    subgraph SEC4_Rules["Stage 2 Requirements"]
        R2_1["Form-XXII Board Deviation Clearance (Docx / Board)"]
        R2_2["Gazette Notification Draft (Docx)"]
        R2_3["Surveyor Field Ground Truth Verification (Boolean)"]
    end

    S1 --- INIT_Rules
    S2 --- SEC4_Rules
```

### 2.3 Data Flow & Caching Layer

To guarantee sub-100ms response times on desk navigation, the Checklist UI is backed by a 3-tier caching and reactive pipeline:

```mermaid
sequenceDiagram
    autonumber
    participant Client as Browser (Next.js Client Component)
    participant API as /api/checklists/status
    participant Cache as ConfigCacheService (L1 Memory + L2 Redis)
    participant Engine as GetChecklistStatusUseCase
    participant Fact as FactResolver & AST Evaluator
    participant DB as PostgreSQL (master & public schemas)
    participant SSE as Real-Time EventBus (/api/workflow/realtime/stream)

    Client->>API: GET ?moduleCode=LAND_SCHEDULE&checkableId=UUID
    API->>Engine: execute(moduleCode, checkableType, checkableId)
    Engine->>Cache: getRulesForModule(moduleCode)
    alt Cache Miss
        Cache->>DB: Query master.checklist_requirement_rule
        DB-->>Cache: Return rule catalog
    end
    Cache-->>Engine: Cached rules (5-min TTL)
    Engine->>Fact: resolveContext(proposalId)
    Fact->>DB: Query acq_proposal + plots + entity_flags
    DB-->>Fact: Merged Context Fact Matrix
    Fact-->>Engine: Context JSON
    Engine->>Engine: evaluateConditionNode(show_if, Context)
    Engine->>DB: Query public.checklist_submission for active records
    DB-->>Engine: Existing submissions
    Engine-->>API: ChecklistStageDTO[]
    API-->>Client: 200 OK (Formatted Stages, Items & Progress)
    
    Note over Client,SSE: Real-time synchronization
    Client->>SSE: EventSource connection (entityType, entityId)
    Note over DB,SSE: When another desk updates a rule...
    SSE-->>Client: Event: CHECKLIST_UPDATED
    Client->>Client: queryClient.invalidateQueries(['checklist', ...])
```

---

## 3. Navigation Hierarchy & User Journeys

### 3.1 Global Navigation & Desk Placement

The Checklist Workspace operates as a core operational tab within primary module detail views, anchored to the top-level route structure:

```
EnterpriseShell
├── Topbar (Logo, Language Switcher en/hi, Theme Toggle, Notification Bell, User Profile)
├── Collapsible Sidebar (Single Source of Navigation)
│   ├── [Dashboard] (`/`) ────────── KPI Counters, Pending Approvals, Stage Health
│   ├── [Workflow Inbox] (`/inbox`) ─ Multi-Module Task Desk, SLA Countdown, Fast Forward
│   ├── [Land Acquisition] (`/proposals`)
│   │   ├── List View (`/proposals`) ───────── Filterable proposals, Mode chips, Progress pills
│   │   └── Detail View (`/proposals?schedule_id={id}`)
│   │       ├── Hero Header & KPI Strip
│   │       ├── Unified Workflow Timeline Feed
│   │       ├── Section Status Cards
│   │       └── Workspace Tabs:
│   │           ├── [Checklist Workspace] (Tab 1, Action-First Default)
│   │           ├── [Plot Schedule] (Tab 2, Land Geometry & Annexures)
│   │           └── [Milestones & Clearances] (Tab 3, Statutory Dates)
│   ├── [Compensation Payroll] (`/payrolls`)
│   ├── [Employment Desk] (`/employment`)
│   └── [Administration & Master Data] (`/admin`)
```

### 3.2 Key User Personas & Permission Matrices

All actions are gated strictly via canonical guards (`hasPermission`, `hasRole`, and `<Can>`):

| Persona | Operational Desk | Key Responsibilities | Canonical Permissions |
| :--- | :--- | :--- | :--- |
| **Colliery Surveyor** | Colliery Unit Office | Drafts proposal, enters mouza plots, completes initial field checklist, uploads statutory survey maps. | `acquisition.create`<br>`checklist.edit`<br>`tier.unit_office` |
| **Area Land Officer (ALOE)** | Area Office | Vets plot schedule, verifies Forest & Coal boundary compliance, routes to HQ. | `acquisition.review`<br>`checklist.verify`<br>`workflow.route`<br>`tier.area_office` |
| **HQ Legal Officer** | Legal Cell (HQ) | Generates statutory Form-IV / Form-VII templates, verifies title searches, digital signing. | `acquisition.vet`<br>`document.generate`<br>`document.sign`<br>`tier.hq_office` |
| **GM (Land) / Director** | Director Desk | Executive vetting, approving statutory gazette clearances, authorizing deviations. | `acquisition.approve`<br>`workflow.forward`<br>`tier.hq_office` |
| **CMD / Board of Directors** | Board Secretariat | Approves Form-XXII ceiling deviations, final project sanctions. | `acquisition.board_approve`<br>`workflow.escalate`<br>`tier.board` |

### 3.3 Core User Journeys

#### Journey 1: Colliery Surveyor — Initial Compliance Submission

```mermaid
sequenceDiagram
    autonumber
    actor Surveyor as Unit Surveyor (Colliery)
    participant Workspace as GenericChecklistWorkspace
    participant UploadModal as DocumentUploadField / FileManager
    participant Server as checklist.actions.ts
    participant Guard as ChecklistFullySatisfiedGuard
    participant Routing as UnifiedRoutingActionDialog

    Surveyor->>Workspace: Opens Proposal Detail (Active: Stage 1 INIT)
    Workspace-->>Surveyor: Renders ChecklistHeaderProgress (0% Complete, Mandatory Pending)
    Surveyor->>UploadModal: Clicks "Upload Forest Diversion Stage-1"
    UploadModal->>UploadModal: Scans magic bytes + runs antivirus check
    UploadModal->>Server: updateChecklistSubmission(chk_id, file_id)
    Server-->>Workspace: Item status -> SATISFIED (SSE Broadcast)
    Workspace-->>Surveyor: Progress Bar updates to 50%
    Surveyor->>Workspace: Clicks "Confirm Debottar Land Non-Encumbrance" (Boolean Toggle)
    Workspace->>Server: updateChecklistSubmission(chk_id, userInput={checked: true})
    Server-->>Workspace: Item status -> SATISFIED
    Workspace-->>Surveyor: ChecklistHeaderProgress shows "All Mandatory Met" (Green Badge)
    Surveyor->>Routing: Clicks "Forward to Area Office"
    Routing->>Guard: canTransition('SubmitToArea')
    Guard-->>Routing: Allowed (Mandatory Items = 100%)
    Routing->>Surveyor: Prompts for Justification & Sign-off
    Surveyor->>Routing: Confirms transition
```

#### Journey 2: HQ Legal Cell — Docx Legal Form Projection & Signing

```mermaid
sequenceDiagram
    autonumber
    actor Legal as HQ Legal Cell Officer
    participant Workspace as StageSectionCard (Stage 2: SECTION_4)
    participant Field as GeneratedDocumentField
    participant DocxModal as DocumentWorkspaceModal
    participant DocxEngine as DocxGeneratorEngine
    participant Routing as UnifiedRoutingActionDialog

    Legal->>Workspace: Views Stage 2 Requirements
    Workspace->>Field: Renders "Form-IV Notification Sheet" (Status: DRAFT)
    Field-->>Legal: Action Button: "Continue Draft / Review Template"
    Legal->>Field: Clicks Action Button
    Field->>DocxModal: Opens DocumentWorkspaceModal(templateCode='FORM_IV')
    DocxModal->>DocxEngine: Hydrates data fields from Proposal & Plot Context
    Legal->>DocxModal: Reviews compiled preview, fills legal gazette ref numbers
    Legal->>DocxModal: Clicks "Finalize & Sign Document"
    DocxModal->>DocxEngine: Converts to PDF/A, applies digital certificate
    DocxEngine-->>Workspace: Requirement auto-marked SATISFIED
    Workspace-->>Legal: Badge changes to "Finalized (Signed by HQ Legal)"
    Legal->>Routing: Opens UnifiedRoutingActionDialog to forward to Director
```

---

## 4. Key Screen Specifications

---

### Screen 1: Executive Compliance Dashboard (`/` & `/dashboard`)

The top-level operational cockpit displaying cross-module compliance health, pending statutory blockers, and live workflow tasks.

```
+-------------------------------------------------------------------------------------------------------------+
| COALRR Platform  |  🌐 en/hi  |  🌙 Dark/Light  |  🔔 (3)  |  👤 R. Sharma (HQ Land Officer)                 |
+-------------------------------------------------------------------------------------------------------------+
| Dashboard > Overview                                                        [🔴 Live Updates: Connected]    |
|                                                                                                             |
| +---------------------------------------------------------------------------------------------------------+ |
| | KPI STAT TILES                                                                                          | |
| | [ Proposals Active ]  [ Plots Registered ]  [ Compliance Blockers ]  [ Overdue Clearances ]  [ Inboxes ]| |
| |         42                   1,842                    3                        1                  12    | |
| |    +4 this month         924.50 Acres           Mandatory items         SLA expired > 7d     Assigned to| |
| +---------------------------------------------------------------------------------------------------------+ |
|                                                                                                             |
| +---------------------------------------------------------+ +---------------------------------------------+ |
| | Section A: Statutory Stage Distribution (CBA / DP)      | | Section B: Urgent Compliance Action Desk    | |
| | ─────────────────────────────────────────────────────── | | ─────────────────────────────────────────── | |
| | Stage 1 (INIT)         ■■■■■■■■■■■■■■■■  18 Proposals   | | [!] ECL-RJ-2026-004 · Rajmahal OCP          | |
| | Stage 2 (SECTION_4)    ■■■■■■■■■■        12 Proposals   | |     Missing Form-XXII Board Sanction        | |
| | Stage 3 (SECTION_7)    ■■■■■              6 Proposals   | |     SLA: 2 days overdue · Current: Area Vet | |
| | Stage 4 (SECTION_9)    ■■■                4 Proposals   | |     [Open Checklist Workspace ->]           | |
| | Stage 5 (SECTION_11)   ■■                 2 Proposals   | |                                             | |
| |                                                         | | [!] BCCL-DH-2026-089 · Jharia Colliery      | |
| | [ Filter by Subsidiary / Area: All Dropdown ▼ ]         | |     Forest Stage-II Rejection Notice        | |
| +---------------------------------------------------------+ +---------------------------------------------+ |
+-------------------------------------------------------------------------------------------------------------+
```

#### Key Layout Specifications & Tokens
- **Container**: `max-w-7xl mx-auto p-6 space-y-6`
- **Stat Tile Component**: `StatTile` with semantic tints:
  - Active Proposals: `accent="amber"` (`bg-brand-soft border-brand-soft-ring`)
  - Plots Registered: `accent="emerald"` (`bg-success-soft border-success`)
  - Compliance Blockers: `accent="rose"` (`bg-destructive-soft border-destructive`)
- **Live Indicator**: Pulsing green dot with `Badge variant="outline"` linking to `useDashboardRealtime()`.

---

### Screen 2: Proposal List View (`/proposals`)

Provides a high-density, filterable catalogue of land acquisition proposals with real-time compliance readiness indicators.

```
+-------------------------------------------------------------------------------------------------------------+
| Land Acquisition Proposals                                              [ + New Proposal Action Button ]     |
| Module M2 · Plot schedules · CL-1 mode-specific checklists · CBA / DP / RFCTLARR                            |
+-------------------------------------------------------------------------------------------------------------+
| [ Search Code, Title, Mouza... ]  [ Mode: All ▼ ]  [ State: All ▼ ]  [ Stage: All ▼ ]  [ Compliance: All ▼ ]|
+-------------------------------------------------------------------------------------------------------------+
|                                                                                                             |
| +---------------------------------------------------------------------------------------------------------+ |
| | ECL-P-2026-014                                                          [ StateBadge: Drafting (Amber) ]| |
| | Expansion of Rajmahal Open Cast Project Block II                                                        | |
| | Project: Rajmahal Expansion (ECL-RJ-01)  ·  Area: Eastern Coalfields Ltd                                | |
| |                                                                                                         | |
| | [ CL-1 · CBA Act 1957 ]   [ Stage: SECTION_4 ]   [ Anx. A: 42 ]   [ Anx. B: 18 ]   [ Anx. C: 24 ]       | |
| |                                                                                                         | |
| | Compliance Status:                                                                                      | |
| | [■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■□□□□□□□□□□□□□□□□□] 68% (7/10 Mandatory Satisfied)                 | |
| | [!] Blocked: Form-IV Legal Notification & Debottar Certificate pending                                  | |
| |                                                                                                         | |
| | ─────────────────────────────────────────────────────────────────────────────────────────────────────── | |
| |  Total Area: 142.4500 Ac   ·   Updated: 2 hours ago   ·   Assigned: Area Land Officer                  | |
| +---------------------------------------------------------------------------------------------------------+ |
+-------------------------------------------------------------------------------------------------------------+
```

#### UI Components & Elements
- **Search & Filter Bar**: Input with `search` icon, faceted dropdown selects (`Select` from shadcn/ui), and a quick toggle for `Incomplete Blockers Only`.
- **Card Header**: Proposal Machine Code in `font-mono text-sm font-semibold`, paired with authoritative `StateBadge`.
- **Annexure KPI Chips**: 3-segment pill showing statutory split:
  - `Annexure A` (Tenancy / Private Land)
  - `Annexure B` (Government / Patta Land)
  - `Annexure C` (Forest / Diverted Land)
  - *Invariant Check*: Visual indicator confirming $A + B + C \equiv \text{Gross Acreage}$.
- **Progress Gauge**: Shadcn `<Progress>` with dynamic indicator styling (`bg-destructive` if $< 50\%$, `bg-warning` if $50-99\%$, `bg-success` if $100\%$).

---

### Screen 3: Proposal Detail & Checklist Workspace (`/proposals?schedule_id={id}`)

The primary operational screen. It utilizes a **responsive 8+4 column layout**:
- **Left Column (8 cols)**: Unified Workflow Timeline Feed, Section Status Cards, and Main Workspace Tabs (Checklist, Plots, Milestones).
- **Right Sidebar (4 cols)**: Action Command Center, Pending Action Banner, Proposal Metadata Breakdown, Baseline Limit Panel.

```
+-------------------------------------------------------------------------------------------------------------+
| < Back to Proposals  |  ECL-P-2026-014: Rajmahal Block II Expansion             [ StateBadge: AreaVetting ] |
| CBA Act 1957 · Unit: Colliery No. 3 · Area: Rajmahal Area · 142.4500 Acres · Gross Plots: 84                |
+-------------------------------------------------------------------------------------------------------------+
| Stage Progress Line: [■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■] Stage 2 of 5: Section 4 Gazette   |
+-------------------------------------------------------------------------------------------------------------+
|                                                               |                                             |
| [LEFT COLUMN: 8 COLS]                                         | [RIGHT SIDEBAR: 4 COLS]                     |
|                                                               |                                             |
| 1. WorkflowTimelineFeed (Collapsible Activity History)        | +-----------------------------------------+ |
| 2. SectionStatusCards (Plots: OK | Cost: OK | Checklist: ACT) | | Action Command Center (PendingActionBanner)|
|                                                               | | ─────────────────────────────────────── | |
| 3. Main Workspace Tabs:                                       | | Status: Review & Endorsement Pending    | |
|    [ 📄 Checklist Workspace ]  [ 🗺️ Plot Schedule ]  [ 📅 ... ]| | Assigned To: Area Land Officer          | |
|                                                               | | SLA Remaining: 3 Days (Amber)           | |
| +-----------------------------------------------------------+ | |                                         | |
| | ChecklistHeaderProgress Component                         | | | [ Forward to HQ Legal Desk (Primary)  ] | |
| | Compliance & Clearances Status         [ Mandatory Pending] | | | [ Return to Colliery Desk for Query  ] | |
| | 6 of 8 mandatory items satisfied (14 of 18 total complete) | | +-----------------------------------------+ |
| | [ Progress Bar: ■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■□□□  78% ]   | |                                             |
| | Badges: [ 2 Generated Forms ]   [ 16 Operational Items ]  | | +-----------------------------------------+ |
| +-----------------------------------------------------------+ | | Proposal Breakdown & Metadata           | |
|                                                               | | Gross Land: 142.4500 Acres              | |
| +-----------------------------------------------------------+ | | Total Estimated Cost: ₹ 24,18,50,000    | |
| | Stage 1: Initiation & Title Checklist     [✓ Completed]   | | | Baseline Ceiling:    ₹ 28,00,000,000    | |
| | (Collapsed Accordion · Locked Read-Only Audit View)     ▼ | | | Headroom:            + ₹ 3,81,50,000    | |
| +-----------------------------------------------------------+ | +-----------------------------------------+ |
|                                                               |                                             |
| +-----------------------------------------------------------+ | +-----------------------------------------+ |
| | Stage 2: Section 4 Notification Checklist [● Current Stage] | | Baseline Limit Panel (Form-XXII Check)  | |
| | ───────────────────────────────────────────────────────── | | Status: WITHIN PERMISSIBLE LIMITS         | |
| | [Tab: Docx Legal Forms (1)]  |  [Tab: Clearances (3)]     | +-----------------------------------------+ |
| |                                                           |                                               |
| |  * Form-IV Statutory Notification Template                |                                               |
| |    Status: DRAFT IN PROGRESS  ·  Template: FORM_IV        |                                               |
| |    Signatures: 1 of 2 Complete (Surveyor signed)          |                                               |
| |    [ Continue in Document Workspace Modal -> ]            |                                               |
| |                                                           |                                               |
| |  * Forest Clearance Stage-II Sanction Letter             |                                               |
| |    Status: [ Upload Document / Replace File ]             |                                               |
| |    Format: PDF (Max 15MB) · Virus Check: Clean            |                                               |
| |                                                           |                                               |
| |  * Debottar / Religious Trust Non-Encumbrance Certificate |                                               |
| |    Status: [✓ Satisfied] · Uploaded by Unit Surveyor      |                                               |
| +-----------------------------------------------------------+ |                                             |
|                                                               |                                             |
| +-----------------------------------------------------------+ |                                             |
| | Stage 3: Section 7 Objection Enquiry Checklist  [🔒 Locked]| |                                             |
| | (Unlocks automatically when Proposal enters Sec-7 Stage)  | |                                             |
| +-----------------------------------------------------------+ |                                             |
+-------------------------------------------------------------------------------------------------------------+
```

#### Detailed Anatomy of Typed Field Micro-Components (`src/core/checklist/components/fields/`)

Each requirement row is dynamically dispatched based on `input_schema.type` or `rule_type`:

```
1. GeneratedDocumentField (Docx Engine Legal Form)
+-------------------------------------------------------------------------------------------------------------+
| [📄] Form-IV Statutory Notification Sheet                      [Docx Engine Form]  [FORM_IV]  [MANDATORY]   |
| Official notification sheet projected under CBA Act Section 4(1).                                           |
| Status: DRAFT IN PROGRESS  ·  Required Signatures: (1/2 Satisfied: Next -> HQ Legal Officer)                |
| [ Continue in Docx Workspace Modal ]   [ ⬇️ Download Draft PDF ]                                            |
+-------------------------------------------------------------------------------------------------------------+

2. DocumentUploadField (FileManager Scanned Asset)
+-------------------------------------------------------------------------------------------------------------+
| [📎] Forest Clearance Stage-II MoEFCC Order                                         [REQUIRED]  [SATISFIED] |
| Scanned government sanction order issued by Regional MoEFCC Cell.                                           |
| ✓ Uploaded on 28 Oct 2026 · moefcc_clearance_stage2.pdf (4.2 MB) · Status: Clean (Antivirus Checked)         |
| [ ⬇️ Download File ]   [ 🔄 Replace File ]                                                                  |
+-------------------------------------------------------------------------------------------------------------+

3. BooleanField / Confirmation Check
+-------------------------------------------------------------------------------------------------------------+
| [🛡️] Mine Boundary Safety Clearance (< 60m from active working face)               [REQUIRED]  [SATISFIED] |
| Certified by Safety Officer that no blasting falls within statutory buffer.                                 |
| [✓ Verified & Confirmed by S. Sen (Safety Officer) on 29 Oct 2026 14:32 IST]                                |
+-------------------------------------------------------------------------------------------------------------+

4. NumberInputField / Currency / Metric
+-------------------------------------------------------------------------------------------------------------+
| [🔢] Net Forest Land Diverted Area (Acres)                                                     [REQUIRED]   |
| Enter authoritative area specified in MoEFCC Stage-II approval letter.                                      |
| [ 14.8500 ] Acres   (Min: 0.0001, Max: 150.0000)                                [ Save Value ]              |
+-------------------------------------------------------------------------------------------------------------+
```

---

### Screen 4: Unified Routing Action Dialog (`UnifiedRoutingActionDialog`)

The high-consequence modal guarding workflow state forward, backward return, review request, and escalation.

```
+-------------------------------------------------------------------------------------------------------------+
| Routing Action — Proposal ECL-P-2026-014                                                                [X] |
| Select destination desk, specify routing mode, and supply statutory justification.                         |
+-------------------------------------------------------------------------------------------------------------+
| ACTION TYPE:                                                                                                |
| [  ➡️ Forward (To HQ)  ]  [  ↩️ Return (Query)  ]  [  👥 Request Review  ]  [  ⚠️ Escalate to Board  ]      |
|                                                                                                             |
| +---------------------------------------------------------------------------------------------------------+ |
| | ⚠️ COMPLIANCE GATE ALERT (Checklist Incomplete)                                                         | |
| | Cannot Forward: 2 Mandatory Checklist Rules are unsatisfied in current stage (SECTION_4):               | |
| |   • Form-IV Statutory Notification Sheet must be signed by HQ Legal Cell.                               | |
| |   • Forest Clearance Stage-II MoEFCC Order must be attached.                                            | |
| | Complete these requirements in the checklist workspace before executing this forward transition.        | |
| +---------------------------------------------------------------------------------------------------------+ |
|                                                                                                             |
| ROUTING MODE:                                                                                               |
| (•) AUTO (Workflow Engine calculates desk)  ( ) SUGGEST (Curated options)  ( ) OVERRIDE (Privileged manual) |
|                                                                                                             |
| DESTINATION DESK / STAGE:                                                                                   |
| Target Phase: [ HQ_VETTING · General Manager (Land & Revenue), HQ ▼ ]                                       |
| Target Recipient: [ Er. K. V. Raman (GM Land & Revenue, Sanctoria) ▼ ]                                      |
|                                                                                                             |
| STATUTORY JUSTIFICATION & MINUTES: * (Minimum 20 characters)                                                |
| +---------------------------------------------------------------------------------------------------------+ |
| | Vetting completed for 142.4500 acres of Rajmahal Block II. Tenancy land schedule verified against ROR    | |
| | records. Forest Stage-I diversion conditions reconciled. Recommended for Gazette S-4 publication.       | |
| +---------------------------------------------------------------------------------------------------------+ |
| 164 / 2000 characters                                                                                       |
|                                                                                                             |
| SUPPORTING DOCUMENTS / MINUTES ATTACHMENT: (Optional)                                                       |
| [ 📎 Attach Scanned Minute Sheet / Board Note (PDF) ]                                                        |
|                                                                                                             |
| ─────────────────────────────────────────────────────────────────────────────────────────────────────────── |
| [ Cancel ]                                                  [ Submit Routing Transition (Disabled) ]        |
+-------------------------------------------------------------------------------------------------------------+
```

#### Modal Validation & Gating Behavior
- **Enforcement**: If `canForward === false`, the primary button `Submit Routing Transition` is disabled (`opacity-50 pointer-events-none`) with an explanatory destructive callout.
- **Justification**: Enforced via `ExecuteRoutingActionSchema` (`z.string().trim().min(20, 'validation.justification_min_length')`).
- **Mode Switching**: Mode `OVERRIDE` is visible only if `hasPermission(user, 'workflow.override')` or `isPrivileged(user)`.

---

### Screen 5: Workflow Inbox & Compliance Queue (`/inbox`)

The unified queue where desk officers inspect, filter, and act on pending checklists across all projects.

```
+-------------------------------------------------------------------------------------------------------------+
| Workflow Compliance Inbox                                                     [ 🔄 Refresh ]  [ Filter ▼ ]  |
| Active statutory clearances, document sign-offs, and compliance desk tasks assigned to your role.           |
+-------------------------------------------------------------------------------------------------------------+
| [ Tab: My Tasks (7) ]             [ Tab: Area Desk Pool (18) ]              [ Tab: Completed / History ]    |
+-------------------------------------------------------------------------------------------------------------+
| Search: [ Enter Proposal, Mouza or Task ID... ]  | Task Type: [ All ▼ ]  | Urgency: [ SLA Expiring Soon ▼ ] |
+-------------------------------------------------------------------------------------------------------------+
|                                                                                                             |
| +---------------------------------------------------------------------------------------------------------+ |
| | [!] URGENT · SLA: 18 HOURS REMAINING                                         Task ID: TSK-CBA-90241     | |
| | ECL-P-2026-014 · Rajmahal Block II Expansion (CBA Act 1957)                                              | |
| | Task: Complete Statutory Form-IV Template & Sign Gazette Notification Draft                               | |
| | Stage: SECTION_4 Gazette Vetting  ·  From: Colliery Unit No. 3 (Forwarded by P. K. Mishra)                 | |
| |                                                                                                         | |
| | Checklist Status: 7 of 8 Mandatory Rules Satisfied (87%)                                                 | |
| | [ Action: Open Checklist Workspace -> ]     [ Quick View Details ]     [ Forward to Director ]          | |
| +---------------------------------------------------------------------------------------------------------+ |
|                                                                                                             |
| +---------------------------------------------------------------------------------------------------------+ |
| | [OK] HEALTHY · SLA: 4 DAYS REMAINING                                         Task ID: TSK-DP-44019      | |
| | BCCL-DP-2026-003 · Dhanbad Railway Siding Land (Direct Purchase)                                         | |
| | Task: Verify ROR Title Deed & Land Mutation Encumbrance Certificate                                      | |
| | Stage: NEGOTIATION · From: Dhanbad Area Office                                                          | |
| |                                                                                                         | |
| | Checklist Status: 2 of 4 Mandatory Rules Satisfied (50%)                                                 | |
| | [ Action: Open Checklist Workspace -> ]     [ Quick View Details ]                                       | |
| +---------------------------------------------------------------------------------------------------------+ |
+-------------------------------------------------------------------------------------------------------------+
```

---

## 5. Interaction Flows & State Transitions

### 5.1 Sequential Statutory Stage Progression

Statutory compliance advances through rigid legal gates. Moving backward requires formal `RETURN` minutes with supersession tracking:

```mermaid
stateDiagram-v2
    [*] --> INIT: Proposal Created (Drafting)
    
    state INIT {
        [*] --> Desk_Drafting
        Desk_Drafting --> Boundary_Verified: Plots Entered
        Boundary_Verified --> CL1_Satisfied: All Mandatory Uploads Clean
    }

    INIT --> SECTION_4: Forward Transition (Area/HQ Vetting Completed)
    note right of INIT
        Stage 1 becomes COMPLETED (Locked Read-Only)
    end note

    state SECTION_4 {
        [*] --> Form_IV_Draft
        Form_IV_Draft --> Docx_Generated: Docx Engine Compiled
        Docx_Generated --> Digitally_Signed: HQ Legal Sign-Off
        Digitally_Signed --> Form_XXII_Checked: Limit Headroom Verified
    }

    SECTION_4 --> SECTION_7: Forward Transition (S4 Gazette Published)
    SECTION_4 --> INIT: Return for Boundary Query (RETURN action)

    state SECTION_7 {
        [*] --> Objections_Enquiry
        Objections_Enquiry --> Valuation_Reconciled
    }

    SECTION_7 --> SECTION_9: Forward Transition (S7 Passed)

    state SECTION_9 {
        [*] --> PAF_Census_Active
        PAF_Census_Active --> Vesting_Declaration
    }

    SECTION_9 --> SECTION_11: Forward Transition (Vested in Central Govt)
    SECTION_11 --> [*]: Possession Handover Complete
```

### 5.2 Dynamic AST Rule Evaluation Flow (`GetChecklistStatusUseCase`)

The checklist engine dynamically adjusts rule visibility based on the proposal's live context parameters:

```mermaid
flowchart TD
    Start([Checklist Page Requested]) --> FetchContext[GenericEntityContextResolver: Fetch Proposal Context]
    FetchContext --> MergedFacts[FactResolver: Merge Plot Counts, Forest Acres, Debottar Flags]
    MergedFacts --> LoadRules[ConfigCacheService: Fetch Active Rules for Module & Mode]
    
    LoadRules --> RuleLoop{For Each Rule in Catalog}
    
    RuleLoop --> HasCondition{Rule has show_if AST?}
    HasCondition -- No --> RenderRule[Include Rule in Active Stage]
    HasCondition -- Yes --> EvaluateAST[evaluateConditionNode AST Evaluator]
    
    EvaluateAST --> ConditionMet{Condition Evaluates True?}
    ConditionMet -- Yes --> CheckVirtual{input_schema.context_source?}
    ConditionMet -- No --> SkipRule[Omit Rule: Hidden from UI]
    
    CheckVirtual -- No --> RenderRule
    CheckVirtual -- Yes --> SpawnClones[Spawn Virtual Clones per Item e.g. Form-VII per Adjacent Mine]
    SpawnClones --> RenderRule
    
    RenderRule --> CheckSubmissions[PrismaChecklistRepository: Map Checklist Submissions]
    CheckSubmissions --> AutoCheck{Plot Count > 0 & Rule == ADD_PLOT_SCHEDULE?}
    AutoCheck -- Yes --> MarkAutoSatisfied[Mark Status: AUTO_SATISFIED]
    AutoCheck -- No --> KeepStatus[Keep Submission Status]
    
    MarkAutoSatisfied --> AssembleDTO[Assemble ChecklistStageDTO Array]
    KeepStatus --> AssembleDTO
    AssembleDTO --> ReturnUI[Return JSON to React Query Hook]
```

### 5.3 Real-Time SSE Synchronization Flow

Multi-officer desks maintain instant parity without polling:

```mermaid
sequenceDiagram
    autonumber
    actor OfficerA as Surveyor (Colliery Desk)
    participant ClientA as Browser Desk A
    participant Server as Next.js Server Action
    participant EventBus as Redis EventBus / SSE Dispatcher
    participant ClientB as Browser Desk B (Area HQ)
    actor OfficerB as Area Land Officer

    OfficerA->>ClientA: Completes "Mine Safety Clearance"
    ClientA->>Server: updateChecklistSubmission(...)
    Server->>Server: Persist to public.checklist_submission
    Server->>EventBus: publishEvent('CHECKLIST_UPDATED', { entityId, requirementId })
    EventBus-->>ClientA: SSE: CHECKLIST_UPDATED
    EventBus-->>ClientB: SSE: CHECKLIST_UPDATED
    ClientB->>ClientB: queryClient.invalidateQueries(['checklist', entityId])
    ClientB->>ClientB: Re-renders StageSectionCard with new badge & progress
    OfficerB-->>ClientB: Sees item turn green instantly without refreshing page
```

---

## 6. Component Recommendations & Technical Specifications

The UI utilizes standard, accessible **shadcn/ui** primitives layered under custom domain components in `src/core/checklist/components/`:

### 6.1 Component Architecture Hierarchy

```
src/core/checklist/components/
├── GenericChecklistWorkspace.tsx     # Main container component (RSC + Client)
├── ChecklistHeaderProgress.tsx       # Top KPI strip with Progress bar & badges
├── StageSectionCard.tsx              # Expandable statutory stage accordion card
├── StageTabs.tsx                     # Optional tabbed stage switcher
├── sections/
│   ├── GeneratedFormsSection.tsx     # Docx Engine legal form cards container
│   └── OperationalChecklistSection.tsx # File uploads, boolean checks, text inputs
└── fields/
    ├── GeneratedDocumentField.tsx    # Docx modal trigger, signature status, PDF view
    ├── DocumentUploadField.tsx       # File upload dropzone, virus status, replace modal
    ├── BooleanField.tsx              # Audit sign-off switch with timestamp
    ├── TextInputField.tsx            # Zod-validated input & textarea
    ├── NumberInputField.tsx           # Numeric input with unit labels (Acres, INR)
    ├── DateField.tsx                 # Popover DatePicker with min/max bounds
    └── SelectField.tsx               # Controlled select dropdown
```

### 6.2 Primitives & Micro-Component Mapping

| UI Element | Base shadcn/ui Primitive | COALRR Domain Component | Key Props / Invariants |
| :--- | :--- | :--- | :--- |
| **Workspace Wrapper** | `Card`, `CardContent` | `SectionCard` | `title`, `description`, `icon={FileText}` |
| **Header Progress** | `Progress`, `Badge` | `ChecklistHeaderProgress` | `overallPercentage`, `isAllMandatorySatisfied` |
| **Stage Accordion** | `Collapsible`, `Accordion` | `StageSectionCard` | `stage: ChecklistStageDTO`, `isExpanded`, `readonly` |
| **Docx Form Card** | `Card`, `Button`, `Badge` | `GeneratedDocumentField` | `templateCode`, `generatedDocInfo`, `onOpenWorkspace` |
| **File Uploader** | `Dialog`, `Button`, `Progress`| `DocumentUploadField` + `DocumentUploader` | `accept='.pdf,.png'`, `maxSizeMb=15`, virus check status |
| **Routing Dialog** | `Dialog`, `Tabs`, `Textarea` | `UnifiedRoutingActionDialog` | `entityId`, `defaultAction='FORWARD'`, mode selector |
| **Form Fields** | `Form`, `FormField`, `Input` | `TextInputField`, `NumberInputField` | Bound to shared Zod schema; `mode: 'onTouched'` |

---

## 7. Design Tokens & Styling Architecture (Tailwind v4)

In compliance with `docs/ui-design-system.md` and `src/app/globals.css`, **all raw palette classes (`bg-amber-600`, `text-emerald-700`, `slate-*`) are strictly banned**. The Checklist Service uses semantic CSS tokens:

### 7.1 Semantic Color Token Map

| Semantic Role | Light Token Class | Dark Token Class | Usage in Checklist UI |
| :--- | :--- | :--- | :--- |
| **Primary Brand** | `bg-brand text-brand-foreground` | `bg-brand text-brand-foreground` | Primary CTAs: "Submit Clearance", "Generate Form" |
| **Brand Soft** | `bg-brand-soft text-brand-soft-foreground` | `bg-brand-soft text-brand-soft-foreground` | Active stage tab, brand badges |
| **Success Solid** | `bg-success text-success-foreground` | `bg-success text-success-foreground` | "All Mandatory Met" badge, Satisfied icon |
| **Success Soft** | `bg-success-soft text-success-soft-foreground` | `bg-success-soft/30 text-success-soft-foreground` | Completed stage accordion background, clean virus scan |
| **Warning Soft** | `bg-warning-soft text-warning-soft-foreground` | `bg-warning-soft/20 text-warning-soft-foreground` | "Draft in Progress", SLA expiring within 48h |
| **Destructive Soft**| `bg-destructive-soft text-destructive-soft-foreground` | `bg-destructive-soft/30 text-destructive-soft-foreground` | "Mandatory Requirements Pending", gate failure alert |
| **Info Soft** | `bg-info-soft text-info-soft-foreground` | `bg-info-soft/30 text-info-soft-foreground` | Docx Engine form badges, inherited items |
| **Surface Card** | `bg-card border-border` | `bg-card border-border` | Requirement cards, filter bars |

### 7.2 Strict UI Design Rules
1. **Typography Floor**: Nothing below `text-xs` (12px). Banned: `text-[9px]`, `text-[10px]`, `text-[11px]`.
2. **Control Heights**: Interactive buttons and inputs must be `h-9` minimum (44px touch targets on mobile) or `h-10` for primary modal actions. Banned: `h-7`, `h-8`.
3. **Nested Radii**: Inside `rounded-xl` outer cards, inner child cards use `rounded-lg`; micro buttons/badges use `rounded-md`.
4. **No Emojis as UI Icons**: Lucide SVG icons only (`FileText`, `CheckCircle2`, `AlertTriangle`, `Lock`, `Clock`, `Sparkles`, `UploadCloud`).

---

## 8. Responsive Design & Form-Factor Guidelines

The Checklist UI adapts seamlessly from desktop command stations to rugged field tablets used by colliery surveyors:

### 8.1 Breakpoint Matrix

| Viewport | Layout Mode | Structural Adjustments |
| :--- | :--- | :--- |
| **Mobile (< 640px)** | Single Column Vertical Stack | • Sidebar collapses to hamburger sheet menu.<br>• Header progress stacks vertically.<br>• Action Command Center collapses into a **sticky bottom floating bar** (`fixed inset-x-0 bottom-0 z-40 border-t bg-popover/95 p-3`).<br>• Tabs convert to scrollable touch strips with snap alignment.<br>• Table cells collapse into card layout. |
| **Tablet (640px - 1024px)** | 2-Column Responsive Grid | • Sidebar collapsible via topbar toggle button.<br>• 2-column grid for operational items.<br>• Modals span `w-[90vw]`. |
| **Desktop (≥ 1024px)** | Asymmetric 8+4 Master-Detail | • 8-column main workspace + 4-column sticky action sidebar.<br>• Side-by-side tabs for Generated Forms & Operational Items.<br>• DocumentWorkspaceModal rendered at `max-w-6xl` with live split PDF preview. |

### 8.2 Safe Area & Mobile Ergonomics
- Topbar includes `pt-[env(safe-area-inset-top)]`.
- Mobile bottom floating bar includes `pb-[env(safe-area-inset-bottom)]` to prevent obstruction by iOS/Android home indicators.
- All clickable items have a minimum hit area of $44 \times 44\,\text{px}$.

---

## 9. Accessibility (a11y) & Usability Checklist

Targeting **WCAG 2.1 AA** compliance across all checklist views:

- [x] **Accessible Form Controls**: Every field input is associated with an explicit `<FormLabel>` via `htmlFor` and has `aria-describedby` pointing to its helper text or `<FormMessage>`.
- [x] **Error State Signaling**: Failed fields carry `aria-invalid="true"` and render errors within containers with `role="alert"`.
- [x] **Fixed Error Height**: Form message lines maintain `min-h-[1.25rem]` to eliminate layout shift (CLS) when errors appear.
- [x] **Focus Ring Standard**: All interactive elements render high-contrast focus rings (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring focus-visible:ring-offset-2`).
- [x] **Color Contrast Compliance**: Normal text maintains $\ge 4.5:1$ against backgrounds; large text and status badges maintain $\ge 3:1$.
- [x] **Keyboard Navigation**:
  - `Tab` / `Shift+Tab`: Natural traversal across checklist items.
  - `Space` / `Enter`: Expand/collapse statutory stage accordions; toggle boolean clearances.
  - `Escape`: Closes `DocumentWorkspaceModal` and `UnifiedRoutingActionDialog` with focus restoration.
- [x] **Screen Reader Progress Reporting**: Progress bars define `role="progressbar"`, `aria-valuenow`, `aria-valuemin="0"`, `aria-valuemax="100"`, and `aria-label={t('checklist_ui.status_title')}`.
- [x] **Reduced Motion**: Under `@media (prefers-reduced-motion: reduce)`, transitions are forced to `0.01ms` and pulsing animation on badges is disabled.

---

## 10. Internationalization (i18n) & Localization Plan

Per project rules (`translations.md` & `config-management.md`), **zero hardcoded user-facing strings are permitted**. All UI copy resolves via translation namespaces in `prisma/seed/translations.seed.ts`:

### 10.1 Key Translation Catalogs

#### Shared Checklist Workspace (`common.checklist_ui.*`)

```json
{
  "checklist_ui": {
    "status_title": {
      "en": "Compliance & Clearances Status",
      "hi": "अनुपालन एवं क्लियरेंस स्थिति"
    },
    "all_mandatory_met": {
      "en": "All Mandatory Met",
      "hi": "सभी अनिवार्य पूर्ण"
    },
    "mandatory_pending": {
      "en": "Mandatory Requirements Pending",
      "hi": "अनिवार्य आवश्यकताएँ लंबित"
    },
    "mandatory_progress": {
      "en": "{satisfied} of {mandatory} mandatory items satisfied ({total_satisfied} of {total} total rules completed)",
      "hi": "{satisfied}/{mandatory} अनिवार्य आइटम पूर्ण ({total_satisfied}/{total} कुल नियम पूर्ण)"
    },
    "generated_forms": {
      "en": "{count} Generated Forms",
      "hi": "{count} जनरेटेड फ़ॉर्म"
    },
    "operational_items": {
      "en": "{count} Operational Items",
      "hi": "{count} परिचालन आइटम"
    },
    "overall_completion": {
      "en": "Overall Compliance Completion",
      "hi": "समग्र अनुपालन पूर्णता"
    },
    "stage_completed": {
      "en": "Completed",
      "hi": "पूर्ण"
    },
    "stage_current": {
      "en": "Current Stage",
      "hi": "वर्तमान चरण"
    },
    "loading": {
      "en": "Loading dynamic checklist & resolving compliance rules…",
      "hi": "डायनामिक चेकलिस्ट लोड हो रही है और अनुपालन नियम हल हो रहे हैं…"
    },
    "tab_generated": {
      "en": "Docx Generated Forms ({count})",
      "hi": "Docx जनरेटेड फ़ॉर्म ({count})"
    },
    "tab_operational": {
      "en": "Operational Clearances & Uploads ({count})",
      "hi": "परिचालन क्लियरेंस एवं अपलोड ({count})"
    }
  }
}
```

#### Workflow Routing Dialog (`workflow.*`)

```json
{
  "workflow": {
    "routing": {
      "dialog_title": {
        "en": "Workflow Routing & Compliance Sign-Off",
        "hi": "वर्कफ़्लो रूटिंग एवं अनुपालन हस्ताक्षर"
      },
      "gate_blocked_title": {
        "en": "State Transition Blocked: Incomplete Compliance Items",
        "hi": "स्थिति संक्रमण अवरुद्ध: अपूर्ण अनुपालन आइटम"
      },
      "justification_label": {
        "en": "Statutory Justification & Minutes",
        "hi": "वैधानिक औचित्य एवं कार्यवृत्त"
      },
      "action_forward": {
        "en": "Forward to Next Desk",
        "hi": "अगले डेस्क को अग्रेषित करें"
      },
      "action_return": {
        "en": "Return for Clarification / Correction",
        "hi": "स्पष्टीकरण / सुधार हेतु वापस भेजें"
      }
    }
  }
}
```

---

## 11. Security, Role & Permission Enforcement

All capabilities in the Checklist UI are guarded across both client render trees and server-side execution handlers:

```mermaid
flowchart LR
    subgraph Client_Layer["Client Boundary (UX Only)"]
        UI_Check["usePermission('checklist.edit') / <Can>"]
        UI_Tier["RoleHierarchyResolver.matches()"]
        UI_State["isReadOnly: true on past stages"]
    end

    subgraph Server_Layer["Server Boundary (Security Authority)"]
        API_Auth["authorizeApi(['checklist.edit'])"]
        Guard_Check["ChecklistFullySatisfiedGuard.validate()"]
        Prisma_Audit["AuditLoggerService.logMutation()"]
    end

    UI_Check -.->|Client hiding| Client_Layer
    Client_Layer -->|HTTPS Request| API_Auth
    API_Auth --> Guard_Check
    Guard_Check --> Prisma_Audit
```

### 11.1 Enforcement Implementation Rules
1. **Zero Inline Comparison**: Never use `user.role === 'admin'` or `user.roles?.includes(...)`.
2. **Canonical Server Checks**: Call `hasPermission(user, 'checklist.edit')` and `isPrivileged(user)` from `@/core/authorization/utils/auth-user-guards`.
3. **Declarative Client Components**:
   ```tsx
   <Can permission="checklist.edit">
     <Button onClick={handleUpload}>{t('checklist_ui.upload')}</Button>
   </Can>
   ```
4. **Historical Immutability**: Historical stages (`order < currentStageOrder`) pass `isReadOnly={true}` to micro-components, disabling input fields and upload replacement triggers.

---

## 12. Verification & Usability Test Scenarios

To ensure end-to-end quality and compliance with COALRR PRD standards, the following verification cases govern acceptance:

| Test ID | Objective | Expected Observable Outcome |
| :--- | :--- | :--- |
| **TC-UI-01** | Open proposal in CBA Act mode | Workspace renders 5 grouped statutory stage cards; Stage 1 (`INIT`) is expanded; Stages 2-5 are locked. Header shows correct mandatory counts. |
| **TC-UI-02** | Upload Forest Clearance PDF | FileManager uploads file, displays "Scanning...", then switches to green "Clean" badge; checklist item marks `Satisfied`; progress bar recalculates. |
| **TC-UI-03** | Attempt forward transition with incomplete mandatory items | Click "Forward" button in sidebar; `UnifiedRoutingActionDialog` opens displaying red alert box listing missing rules; submit button is disabled. |
| **TC-UI-04** | Complete all Stage 1 rules and forward | Complete remaining items; alert clears; routing button enables; transition moves proposal to `Section 4 Gazette Pending`; Stage 1 collapses and locks read-only; Stage 2 expands as `CURRENT`. |
| **TC-UI-05** | Real-time multi-desk sync | Open proposal on 2 browser windows simultaneously; submit item on Window A; Window B updates status and progress bar within 1 second via SSE without page refresh. |
| **TC-UI-06** | Screen Reader & Keyboard Navigation | Navigate entire checklist workspace using `Tab`, `Space`, `Enter`; screen reader announces stage labels, completion percentages, and validation messages clearly. |

---

## 13. Summary Matrix of Canonical Constants

All implementations must reference canonical constants imported from `@/core/config/module-codes.config.ts`:

```typescript
import { 
  MODULE_CODES, 
  CHECKABLE_ENTITY_TYPES, 
  ACQ_LAND_SCHEDULE, 
  ACQ_MODE_ID 
} from '@/core/config/module-codes.config'

// Canonical Module Codes
MODULE_CODES.LAND_SCHEDULE          // 'LAND_SCHEDULE'
MODULE_CODES.COMPENSATION_PAYROLL   // 'COMPENSATION_PAYROLL'
MODULE_CODES.EMPLOYMENT_APP         // 'EMPLOYMENT_APP'
MODULE_CODES.DOCUMENT_ENGINE        // 'DOCUMENT_ENGINE'

// Canonical Entity Types
CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE       // 'acq_land_schedule'
CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL    // 'compensation_payroll'
CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION  // 'employment_application'

// Canonical Acquisition Modes
ACQ_MODE_ID.CBA              // 1
ACQ_MODE_ID.RFCTLARR         // 2
ACQ_MODE_ID.DIRECT_PURCHASE  // 6
```

