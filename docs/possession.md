# Physical Possession Module (M5) — Technical & Architectural Documentation

## 1. Overview & What It Does
The Physical Possession Module (Module 5) manages the statutory transition from legal land acquisition award publication to physical on-ground colliery possession. It coordinates pre-dispatch statutory gate checks (award publication, 21-day public objection windows, and zero active grievances), surveyor mobile field dispatch, geofenced boundary trace capture, PAF structure demolition verification, and dual-signoff execution of the statutory **Form-IV** (Handing cum Taking Over Possession Certificate) with immutable cryptographic locking.

---

## 2. Statutory Scope & Mandate
Physical possession is governed by the statutory framework of:
- **Coal Bearing Areas (Acquisition and Development) Act 1957** (Mode 1 — CBA): Section 10/11 vesting and statutory handover to the central government/colliery management.
- **Right to Fair Compensation and Transparency in Land Acquisition, Rehabilitation and Resettlement Act 2013 (RFCTLARR)** (Mode 2 — RFCTLARR): Section 16 & Section 38 statutory possession sequence post-award settlement.
- **ECL Direct Purchase Guidelines** (Mode 6 — DP): Handover following registered sale deed execution, M8 disbursement order paid/reconciled, and seller handover acknowledgment.
- **Government/Revenue Transfer** (Modes 3 & 4 — Govt Transfer / Lease): Conveyance/lease deed executed; Form-II verified if proposal contains patta-holder claims.
- **Forest Diversion** (Mode 5 — Forest): MoEFCC Stage-II Forest Clearance (`FCA_STAGE_II`) approval recorded in `edx.exchange` with `outcome_code = 'APPROVED'` as per the Forest (Conservation) Act 1980.

---

### 2.1 Physical vs. Symbolic Possession Handover

The possession module distinguishes between two distinct legal modalities of land handover:

1. **Physical Possession Handover (Statutory Vesting under CBA Sec 10 & RFCTLARR Sec 16)**:
   - **Legal Mandate**: Under Section 10 of the CBA Act 1957 and Section 16 of the RFCTLARR Act 2013, physical possession requires actual, on-ground taking over of the land free from all encumbrances and structures.
   - **Prerequisites**: Full boundary pillar chaining, WGS84 GPS coordinate capture, verification that all PAF dwelling structures have been demolished or vacated (`STANDING = 0`), and zero active encroachments on the parcel.
   - **Execution**: Formally certified via on-ground joint inspection culminating in the execution of the statutory **Form-IV** certificate signed by the colliery Mine Manager and District Collector/Revenue Authority.

2. **Symbolic Possession Handover (Mode 6 — Direct Purchase)**:
   - **Legal Mandate**: Under private bilateral negotiation (Direct Purchase / Mode 6), statutory transfer of title is legally consummated upon execution and registration of the private sale deed in the sub-registrar office (`deed_reg_no IS NOT NULL`).
   - **Sequence Inversion**: While CBA and RFCTLARR mandate physical possession prior to or at payment convergence, Direct Purchase permits consideration payout upon deed execution. Subsequent physical handover is acknowledged by the seller or executed on-ground without imposing statutory vesting preconditions or requiring revenue magistrate physical eviction proceedings.

---

## 3. Statutory Forms & Ownership Realignment (M3 vs M5)

In compliance with statutory process boundaries, form responsibilities are cleanly partitioned:

| Form | Owner Module | When Generated | M5 Responsibility |
|---|---|---|---|
| **FORM-II** (13-Point Land Use Certificate) | **M3 — Citizen Claims** | `TitleCleared` (post lawyer scrutiny) | **Verify only**: M5 ensures a certified, signed Form-II document instance exists in M3 before allowing surveyor dispatch. M5 **never** generates Form-II. |
| **FORM-III** (Possession Public Notice) | **M3 — Citizen Claims** | `Published` (post AGM approval) | **Verify only**: M5 verifies that the mandatory 21-day public notice window has expired and 0 active grievances/disputes remain. M5 **never** generates Form-III. |
| **FORM-IV** (Handing cum Taking Possession Certificate) | **M5 — Physical Possession** | `SIGNED_LOCKED` (field verification complete) | **Generate & Dual-Sign**: M5's **sole** generated statutory deliverable. Generated on ₹10 stamp paper, digitally signed by the Mine Manager, and physically executed by the District Collector/Revenue Authority with scanned paper return. |

---

### 3.1 Form-IV Joint Inspection Certificate Generation Engine

Statutory Form-IV certificate generation is powered by the document engine integration via `DocxGeneratorEngine` and `FormIVPossessionResolver` (`src/modules/document-engine/application/resolvers/FormIVPossessionResolver.ts`):
1. **Statutory Stamp Paper Standard**: Form-IV certificates are formatted for printing and legal attestation on ₹10 non-judicial stamp paper.
2. **Dual Signatory Authority**: Embeds dual formal signature blocks:
   - **Mine Manager / Project Officer** (CIL/ECL Colliery Authority).
   - **Competent Authority & District Collector / Sub-Divisional Magistrate** (Revenue Authority).
3. **Automated Data Resolution**:
   - Proposal metadata: Gazette notification citations, village/mouza, police station, mine project and area.
   - Plot Schedule Table (`PLOT_SCHEDULE_TABLE`): RoR area, possessed area, classification (Rayati/Govt/Forest).
   - Demarcation Pillars Table (`DEMARCATION_PILLARS_TABLE`): Pillar IDs, sequence, WGS84 latitude/longitude, inter-pillar geodesic distance in meters, and integrity status.
   - Geodesic Verification Summary: Total perimeter traverse distance and perimeter closure error ($le 0.50\text{ m}$).
4. **Use Case Integration**: Orchestrated via `GenerateFormIvCertificateUseCase` (`src/application/use-cases/possession/GenerateFormIvCertificateUseCase.ts`), which validates that boundary coordinates and plot schedules exist before compiling the tamper-evident certificate.

---

### 3.1 Form-IV Joint Inspection Certificate Generation Engine

Statutory Form-IV certificate generation is powered by the document engine integration via `DocxGeneratorEngine` and `FormIVPossessionResolver` (`src/modules/document-engine/application/resolvers/FormIVPossessionResolver.ts`):
1. **Statutory Stamp Paper Standard**: Form-IV certificates are formatted for printing and legal attestation on ₹10 non-judicial stamp paper.
2. **Dual Signatory Authority**: Embeds dual formal signature blocks:
   - **Mine Manager / Project Officer** (CIL/ECL Colliery Authority).
   - **Competent Authority & District Collector / Sub-Divisional Magistrate** (Revenue Authority).
3. **Automated Data Resolution**:
   - Proposal metadata: Gazette notification citations, village/mouza, police station, mine project and area.
   - Plot Schedule Table (`PLOT_SCHEDULE_TABLE`): RoR area, possessed area, classification (Rayati/Govt/Forest).
   - Demarcation Pillars Table (`DEMARCATION_PILLARS_TABLE`): Pillar IDs, sequence, WGS84 latitude/longitude, inter-pillar geodesic distance in meters, and integrity status.
   - Geodesic Verification Summary: Total perimeter traverse distance and perimeter closure error ($le 0.50\text{ m}$).
4. **Use Case Integration**: Orchestrated via `GenerateFormIvCertificateUseCase` (`src/application/use-cases/possession/GenerateFormIvCertificateUseCase.ts`), which validates that boundary coordinates and plot schedules exist before compiling the tamper-evident certificate.

---

## 4. End-to-End Data Flow

```
┌─────────────────────────────────────────────────────────────┐
│                       Domain Entity                         │
│                  PossessionRecordEntity                     │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                     Repository Layer                        │
│   IPossessionRepository ➔ PrismaPossessionRepository        │
│   - Queries `possession.record` & `possession.mobile_device`│
│   - Queries upstream M3 Form-II & Form-III references       │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                    Application Use Cases                    │
│   - CheckUnlockGateUseCase (evaluates mode-aware gates)     │
│   - DispatchPossessionUseCase (M3 verification & dispatch)  │
│   - RecordWebFieldInspectionUseCase (web demarcation)       │
│   - VerifyGeotagUseCase (geofence boundary verification)    │
│   - RecordCollectorPaperSignUseCase (Collector PDF return)  │
│   - LockPossessionUseCase (Form-IV dual-signoff lock)       │
│   - SupersedePossessionRecordUseCase (amendment chain)      │
│   - SyncPossessionOfflineCaptureUseCase (mobile sync)       │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                      API Route Handler                      │
│                  /api/possession/route.ts                   │
│   - 100% Clean Architecture (0 direct Prisma calls, DEC-16) │
│   - Validates input via Zod (possession.schema.ts)          │
│   - Enforces granular RBAC via authorizeApi()               │
│   - Dispatches notifications via JobDispatcherService       │
│   - Audits all mutations via Audit.logCustomAction          │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                          UI Layer                           │
│   - EnterpriseShell.tsx (Module 5 Sidebar, Route: /possession)
│   - PossessionListView.tsx (List & Dispatch Action)         │
│   - DispatchWizardModal.tsx (3-Step Gate & M3 Verification) │
│   - FieldInspectionModal.tsx (Web-First Field Demarcation)  │
│   - RecordCollectorSignModal.tsx (Collector Paper Return)   │
│   - SignLockPossessionModal.tsx (Dual-Signoff Form-IV)      │
│   - PossessionWorkspaceView.tsx (12-Col Workspace + RBAC)   │
│   - PossessionDocumentsTab.tsx (M3 Read-Only + Form-IV Doc) │
└─────────────────────────────────────────────────────────────┘
```

---

## 5. Database Architecture (`possession` Schema)

All tables, functions, and triggers are encapsulated in PostgreSQL schema `possession`:

### 5.1 Tables
1. **`possession.record`**: Core evidence record per proposal.
   - `possession_id` (`UUID`): Primary key.
   - `proposal_id` (`UUID`): FK to `acquisition.acq_proposal`.
   - `status` (`VARCHAR`): 7-state machine (see §5.2).
   - `geofence_valid` (`BOOLEAN`): Result of GPS boundary validation.
   - `structure_check` (`JSONB`): Per-structure demolition/vacation status array.
   - `freeze_diff` (`JSONB`): Satellite baseline comparison result per structure.
   - `gps_trace` (`JSONB`): Array of GPS points `{ lat, lon, accuracy_m, ts }`.
   - `photo_file_ids` (`TEXT[]`): Boundary and demolition photo references.
   - `collector_signed` (`BOOLEAN`): District Collector paper signature recorded.
   - `collector_signed_name`, `collector_signed_designation`, `collector_signed_date`, `collector_proof_file_id`: Collector signature evidence fields.
   - `seller_acknowledged`, `seller_signed_name`, `seller_signed_date`, `seller_proof_file_id`: Seller handover fields for Direct Purchase.
   - `locked_ts` (`BIGINT`): Unix timestamp of SIGNED_LOCKED event.
   - `superseded_by` (`UUID`): Immutability amendment chain pointer.
2. **`possession.mobile_device`**: Registered surveyor device registry.
   - `device_id`, `public_key` (Ed25519 SPKI), `status` (`ACTIVE` / `REVOKED`).
3. **`possession.sync_outbox`**: Offline capture queue with cryptographic payload signatures.

---

### 5.2 7-State Workflow (Seeded in M43)

| State | Order | Terminal | Description |
|---|---|---|---|
| `AWAITING_DISPATCH` | 1 | No | Unlock gate not yet satisfied or dispatch pending |
| `DISPATCHED` | 2 | No | Field officer sent to plot; Form-II verified from M3 |
| `CAPTURED` | 3 | No | Offline GPS + photos synced to server |
| `GEOTAG_VERIFIED` | 4 | No | GPS points validated inside project boundary |
| `SIGNED_LOCKED` | 5 | **Yes** | Form-IV signed, record permanently immutable |
| `INCOMPLETE` | 6 | No | Family not vacated — follow-up required |
| `REJECTED` | 7 | No | Geofence failed or data invalid — re-capture |

**Transitions (8 seeded in M43):**

| From | To | Transition Name | Required Permission |
|---|---|---|---|
| `AWAITING_DISPATCH` | `DISPATCHED` | `dispatch_team` | `possession.dispatch` |
| `DISPATCHED` | `CAPTURED` | `capture_synced` | `mobile.sync.submit` |
| `CAPTURED` | `GEOTAG_VERIFIED` | `geofence_passed` | `possession.verify_geotag` |
| `CAPTURED` | `REJECTED` | `geofence_failed` | `possession.verify_geotag` |
| `CAPTURED` | `INCOMPLETE` | `structures_standing` | `possession.verify_geotag` |
| `INCOMPLETE` | `GEOTAG_VERIFIED` | `follow_up_cleared` | `possession.verify_geotag` |
| `REJECTED` | `DISPATCHED` | `re_dispatch` | `possession.dispatch` |
| `GEOTAG_VERIFIED` | `SIGNED_LOCKED` | `form_iv_signed` | `possession.sign_manager` |

> [!IMPORTANT]
> `INCOMPLETE → GEOTAG_VERIFIED` (`follow_up_cleared`) is a valid return loop, not a dead-end. It unblocks once all PAF families have vacated or demolished their structures.

---

### 5.3 Mode-Aware Unlock Gate (`possession.check_unlock_gate`)

Each acquisition mode has a distinct set of statutory prerequisites before field dispatch:

| Mode | Condition | Blocker Code |
|---|---|---|
| **CBA (1) & RFCTLARR (2)** | M4 Award Published (`state = 'AwardPublished'`) | `AWARD_NOT_PUBLISHED` |
| | Form-III 21-day window cleared (`is_window_clear = true`) | `WINDOW_NOT_CLEAR` |
| | 0 active grievances (`capa_status NOT IN ('OPEN','IN_REVIEW')`) | `ACTIVE_GRIEVANCE_PENDING` |
| **Govt Transfer (3) / Lease (4)** | Conveyance/lease deed executed (`deed_reg_no IS NOT NULL`) | `CONVEYANCE_NOT_EXECUTED` |
| | Form-II verified if patta claims exist | `FORM_II_NOT_VERIFIED` |
| **Forest Diversion (5)** | MoEFCC Stage-II approval in `edx.exchange` (`exchange_type IN ('FCA_STAGE_II','FOREST_STAGE2') AND status='RECORDED' AND outcome_code='APPROVED'`) | `STAGE_II_FOREST_CLEARANCE_PENDING` |
| **Direct Purchase (6)** | Sale deed registered (`deed_reg_no IS NOT NULL`) | `DEED_NOT_EXECUTED` |
| | Disbursement recorded in `disbursement.order` (`status IN ('PAID','EXECUTED','RECONCILED')`) | `DISBURSEMENT_NOT_RECORDED` |

> [!NOTE]
> **Schema Qualification Fix (M78) & Repository Fallback**:
> Stored procedure `possession.check_unlock_gate` was updated in migration `M78_fix_possession_unlock_gate_schema_refs.sql` to explicitly reference `payroll.compensation_payroll`, `claims.form_i_claim`, `claims.grievance`, and `disbursement.order` (resolving legacy `public.*` schema references). Additionally, `PrismaPossessionRepository.checkUnlockGate()` implements `evaluateUnlockGateFallback(proposalId)` to query Prisma models directly if the stored procedure encounters SQLSTATE `42P01` or database routine drift.

---

### 5.4 GPS Geofence Validation (`possession.validate_geofence`)

- Reads `master.project.boundary` via `proj_cd` join (corrected from erroneous `project_id`).
- **Canonical Architecture**: **PostGIS is NOT installed in the PostgreSQL database.** All point-in-polygon spatial calculations are executed canonically via **in-memory TypeScript / Turf.js ray-casting** in `PrismaPossessionRepository.validateGeofence`.
- **Zero Spatial SQL Dependency**: The application does not rely on PostgreSQL spatial extensions (`ST_Contains`, `ST_GeomFromGeoJSON`).
- **Fail-closed**: If the project boundary is `null` or invalid GeoJSON, geofence validation rejects immediately (no default-valid bypass).

---

### 5.5 Satellite Freeze-Diff (`possession.check_freeze_diff`)

Compares PAF census structures against the pre-notification satellite imagery baseline:

| Result | Condition | Description |
|---|---|---|
| `MATCH` ✅ | `entry_ts ≤ captured_ts` | Structure existed in satellite imagery |
| `FLAGGED` 🚩 | `entry_ts > captured_ts` OR outside frozen geometry | Post-notification construction (anti-fraud) |
| `EXEMPT` | Seasonal/crop or no satellite freeze record | Not subject to comparison |

- Uses `COALESCE(built_ts, entry_ts, paf.asset.entry_ts)` to resolve the structure timestamp.
- Evaluates spatial geometry containment canonically using **in-memory TypeScript / Turf.js ray-casting** against `master.satellite_freeze` polygon coordinates (PostGIS is NOT installed in PostgreSQL).
- Flagged structures require officer justification before locking.

---

### 5.6 Database Trigger (`possession.on_possession_locked`) — M45

The trigger fires `BEFORE INSERT OR UPDATE ON possession.record`:

1. **Immutability guard** (M45 addition):
   ```sql
   IF TG_OP = 'UPDATE' AND OLD.status = 'SIGNED_LOCKED' AND NEW.superseded_by IS NULL THEN
     RAISE EXCEPTION 'possession.record % is SIGNED_LOCKED and immutable. ...';
   END IF;
   ```
2. **On first SIGNED_LOCKED**: Updates `acquisition.plot_schedule`:
   ```sql
   UPDATE acquisition.plot_schedule SET poss_status = 'TAKEN', poss_proposal_id = NEW.proposal_id WHERE ...
   ```
3. **Downstream events**: Emits `pg_notify` (`possession_verified`) consumed by:
   - **M8** (Payment Disbursement): Unlocks compensation payment gate.
   - **M2** (S-11 Vesting): Satisfies CBA statutory vesting gate.
   - **M9/M10** (Employment/Resettlement): Activates nomination eligibility.

---

### 5.7 Web-First Field Inspection Architecture & Forward-Compatible Mobile Sync

The Module 5 overhaul introduces a **Web-First Field Inspection Architecture** while maintaining 100% backward compatibility and forward-readiness for mobile devices:

1. **Flexible Coordinates Demarcation Entry**:
   - Field demarcation coordinates are captured through an interactive, multi-point coordinate table supporting pillar/mark identifiers, latitude, longitude, precision (±m), and boundary remarks.
   - **Multi-Source Inputs**: Surveyors can manually key in boundary coordinates from total stations/DGPS, upload standard spatial vector boundary files (**KML** or **GeoJSON**), or capture live points via the standard **W3C Geolocation API** in modern mobile/desktop web browsers.
2. **Real Photo Attachments via Entity File Manager**:
   - Boundary demarcations and structure demolitions attach real photographic evidence via the platform's central `EntityFileManagerTrigger` / `Container.uploadFileUseCase`.
   - **No Hardware Camera / EXIF Lockouts**: Eliminates fragile hardware device locks or simulated EXIF headers, allowing real site photographs (JPEG, PNG, WebP) uploaded from field cameras, drones, or desktop folders.
3. **Real PAF Census Structures Verification**:
   - Directly cross-references verified structures from `paf.paf_family` / `paf.paf_asset` for the given proposal.
   - Ground status of each family structure is inspected and categorized: `DEMOLISHED`, `VACATED`, `STANDING`, or `NOT_FOUND`.
   - Structures marked `STANDING` trigger the statutory guard transitioning the record to `INCOMPLETE`, blocking Form-IV execution until families vacate.
4. **Preserved Forward-Compatible Mobile Offline Sync Contracts**:
   - Schema tables `possession.mobile_device` and `possession.sync_outbox` remain authoritative.
   - Offline batch capture sync via `SyncPossessionOfflineCaptureUseCase` continues to enforce Ed25519 cryptographic SPKI payload verification (`crypto.verify`) with replay prevention and timestamp monotonicity.
   - Field operations can seamlessly transition between web-based desk entry and rugged mobile field units without database schema changes.

---

### 5.8 Boundary Demarcation Pillar Chaining & WGS84 Geodesic Verification Engine (`BoundaryDemarcationService`)

Boundary demarcations are validated using high-precision geodesy implemented in `BoundaryDemarcationService` (`src/domain/services/possession/BoundaryDemarcationService.ts`):
1. **WGS84 Spherical Geodesic Standard**: Uses Earth mean radius $R = 6,371,000\text{ m}$ for great-circle Haversine calculations:
   $a = \sin^2\left(\frac{\Delta \phi}{2}\right) + \cos(\phi_1) \cos(\phi_2) \sin^2\left(\frac{\Delta \lambda}{2}\right)$
   $d = 2 R \cdot \text{atan2}(\sqrt{a}, \sqrt{1 - a})$
2. **Positional Accuracy Threshold**: Every demarcation GPS coordinate must satisfy an accuracy threshold of $\le 3.0\text{ m}$ (`MAX_ACCURACY_THRESHOLD_METERS = 3.0`). Points exceeding $3.0\text{ m}$ positional uncertainty fail verification.
3. **Traverse Sequence & Perimeter Closure Tolerance**:
   - Boundary demarcations require a minimum of 3 non-collinear pillars ($P_1, P_2, \dots, P_n$) enclosing a 2D boundary polygon.
   - Pillar traverse sequence: $P_1 \to P_2 \to \dots \to P_n \to P_1$.
   - **Perimeter Closure Error**: The great-circle distance between the final traverse pillar $P_n$ and the initial origin pillar $P_1$ must satisfy:
     $\Delta_{\text{closure}} = d(P_n, P_1) \le 0.50\text{ m} \quad (\text{`MAX_CLOSURE_ERROR_METERS = 0.5`})$
   - Demarcations with $\Delta_{\text{closure}} > 0.50\text{ m}$ are rejected fail-closed with `CLOSURE_ERROR_EXCEEDS_TOLERANCE`.
4. **Pillar Structural Integrity**: Each pillar records physical integrity status (`INSTALLED_INTACT`, `DAMAGED`, `DISPLACED`, `MISSING`). Any compromised pillar halts certification.

---

### 5.9 Domain Use Cases Architecture

Module 5 business logic is encapsulated in Clean Architecture Use Cases residing in `src/application/use-cases/possession/`:

#### 1. `RecordWebFieldInspectionUseCase` (`DISPATCHED → CAPTURED / INCOMPLETE / REJECTED`)
- **Purpose**: Records on-ground field boundary coordinates, photo file attachments, and PAF structure clearance from the web desk.
- **Workflow**:
  - Validates `RecordWebFieldInspectionSchema` (strict Zod parsing).
  - Asserts existing record is not in `SIGNED_LOCKED` status (immutability check).
  - Validates GPS points against project boundary GeoJSON using in-memory Turf.js ray-casting.
  - Executes satellite freeze-diff comparison against `master.satellite_freeze`.
  - Determines transition state:
    - If geofence fails $\rightarrow$ `REJECTED`.
    - If standing structures remain $\rightarrow$ `INCOMPLETE`.
    - If boundary valid and structures cleared $\rightarrow$ `CAPTURED`.
  - Emits structured audit log via `Audit.logCustomAction`.

#### 2. `VerifyGeotagUseCase` (`CAPTURED / INCOMPLETE → GEOTAG_VERIFIED`)
- **Purpose**: Field engineer / Mining Surveyor validates georeferenced coordinates and boundary enclosure.
- **Workflow**:
  - Validates that the record is in `CAPTURED`, `INCOMPLETE`, or `DISPATCHED` status.
  - Asserts that all PAF structures are demolished/vacated unless explicit administrative override is supplied with justification.
  - Re-evaluates geofence ray-casting against project polygon boundary.
  - Advances state to `GEOTAG_VERIFIED`.
  - Writes audit event `POSSESSION_GEOTAG_VERIFIED`.

#### 3. `RecordCollectorPaperSignUseCase` (`GEOTAG_VERIFIED → COLLECTOR_SIGNED`)
- **Purpose**: Records physical execution of Form-IV by the District Collector / Competent Authority on statutory ₹10 stamp paper.
- **Workflow**:
  - Validates `RecordCollectorPaperSignSchema` (requires `collector_name`, `collector_designation`, `collector_memo_date`, and scanned proof `collector_proof_file_id`).
  - Asserts record is in `GEOTAG_VERIFIED` or `CAPTURED` status and not `SIGNED_LOCKED`.
  - Records external offline signing metadata and stores attached proof document.
  - Writes audit event `COLLECTOR_SIGN_RECORDED`.

#### 4. `SupersedePossessionRecordUseCase` (`SIGNED_LOCKED → Superseded Amendment Chain`)
- **Purpose**: Handles statutory boundary corrections, court-ordered resurveys, or administrative amendments on immutably locked records.
- **Workflow**:
  - Validates `SupersedePossessionRecordSchema` requiring prior `possession_id` and mandatory justification remarks (BR-29).
  - Executes inside an ambient database transaction (`ITransactionManager.runInTransaction`, DEC-17).
  - Creates a new active amendment record in `AWAITING_DISPATCH` status carrying forward plot schedules, GPS trace, and structure inventory.
  - Updates the prior locked record's `superseded_by` pointer to reference the new amendment record (satisfying M45 immutability trigger condition `NEW.superseded_by IS NOT NULL`).
  - Writes audit event `POSSESSION_SUPERSEDED`.

#### 5. Supporting Core Use Cases:
- **`CheckUnlockGateUseCase`**: Mode-aware prerequisite checks across CBA (Mode 1), RFCTLARR (Mode 2), Govt/Lease (Modes 3 & 4), Forest (Mode 5), and Direct Purchase (Mode 6).
- **`DispatchPossessionUseCase`**: Verifies upstream M3 Form-II and Form-III clearances and dispatches survey team.
- **`LockPossessionUseCase`**: Mine Manager digital sign-off and final immutable transition to `SIGNED_LOCKED`.
- **`SyncPossessionOfflineCaptureUseCase`**: Ed25519 cryptographic verification of mobile surveyor offline capture packets.

---

## 6. UI/UX Architecture & Reusable Component Composition

All screens in the module are composed exclusively from the platform's standard component library (`src/shared/components/` and `src/core/`):

### Screen Inventory:
1. **Possession List Screen (`/possession`)**:
   - Path: `src/app/(dashboard)/possession/page.tsx` ➔ `PossessionListView.tsx`.
   - Layout: Standard master view with header, filter pills, search, and `<DataTable>`.
   - Features: Progress indicator (`plots_possessed / total_plots`), status badges, and `[+ Dispatch Field Team]` action button guarded by `<Can permission="possession.dispatch" />`.
2. **Dispatch Wizard Modal (`DispatchWizardModal.tsx`)**:
   - 3-step modal workflow:
     - **Step 1: Statutory Gate Check**: Evaluates award publication, 21-day public notice window, and dispute clearances via `possession.check_unlock_gate()`.
     - **Step 2: Plot Selection & M3 Prerequisites Verification**:
       - Multi-plot selector with acreage counter.
       - Read-only M3 Form-II Verification card (displays signatories: Land Clerk, Surveyor, Mine Manager, Project Officer).
       - Read-only M3 Form-III Clearance card (displays 21-day notice expiry and 0 disputes).
       - Surveyor assignment and device selection.
     - **Step 3: Confirm & Dispatch**: Final statutory summary and dispatch execution.
3. **Possession Workspace Screen (`/possession/[proposalId]`)**:
   - Path: `src/app/(dashboard)/possession/[proposalId]/page.tsx` ➔ `PossessionWorkspaceView.tsx`.
   - Layout: 12-column responsive layout (8 cols main workspace, 4 cols command sidebar).
   - **Command Center Sidebar**:
     - `<ProcessActionCenter />` with state transition buttons and permission guards.
     - `<ApprovalPanel />` for Mine Manager digital signature and Collector paper recording.
     - `<UnifiedWorkflowTimeline />` showing the 7-stage lifecycle stepper and audit trail.
   - **Tabbed Main Workspace**:
     - `Overview & Gates`: Statutory readiness breakdown, plot schedule inventory table.
     - `GPS & Evidence`: Surveyor coordinates table (accuracy ±m, timestamps) and `<EntityFileManagerTrigger />` for geotagged boundary photos.
     - `PAF Structures`: Census structures cross-reference table with statuses (`DEMOLISHED`, `VACATED`, `STANDING`, `NOT_FOUND`) and satellite freeze comparison.
     - `Documents Tab` (`PossessionDocumentsTab.tsx`):
       - Card 1: Form-II (M3 Land Use Certificate — Read-Only Verified Preview).
       - Card 2: Form-III (M3 21-Day Public Notice Clearance — Read-Only Status).
       - Card 3: Form-IV (Physical Possession Certificate — M5 Sole Generated Document, opens `<DocumentWorkspaceModal />`).
4. **Web Field Inspection Modal (`FieldInspectionModal.tsx`)**:
   - Replaces hardware-locked mobile simulators with full web demarcation capability.
   - Features dynamic boundary coordinate tables (pillar name, lat, lon, precision, remarks), optional KML/GeoJSON upload, browser HTML5 geolocation API point capture, real File Manager photo attachment, and PAF census structure clearance verification.
5. **District Collector Sign-off Modal (`RecordCollectorSignModal.tsx`)**:
   - Captures physical offline execution details: Collector name, designation, memo number, date, and mandatory scanned ₹10 stamp paper return document (`collector_proof_file_id`).
6. **Mobile Field Capture Simulator (`MobileFieldCaptureModal.tsx`)**:
   - Preserved for offline surveyor device simulation and forward-compatible Ed25519 sync testing.
7. **SIGNED_LOCKED Terminal State**:
   - Immutably locked view with certificate downloads, confirmation of `acquisition.plot_schedule.poss_status = 'TAKEN'`, and downstream convergence pointers (M8 Payment Ledger, M2 CBA S-11 vesting, M9 Employment track).

---

## 7. Navigation & Sidebar Integration

The Physical Possession module is registered as **Module 5** in the primary application shell:
- **File**: [`src/shared/components/layout/EnterpriseShell.tsx`](file:///d:/coalrrnextjs/src/shared/components/layout/EnterpriseShell.tsx)
- **Menu Registration**:
  ```ts
  { key: 'possession', icon: 'MapPin', portals: ['ecl'], module: 'Module 5' }
  ```
- **Route Mapping**:
  ```ts
  ROUTE_MAP['possession'] = '/possession'
  ```
- **Icon**: `MapPin` from `lucide-react`.
- **Localization**: Seeded in `translation` database table:
  | Key | English (`en`) | Hindi (`hi`) | Bengali (`bn`) |
  |---|---|---|---|
  | `nav.possession.label` | Physical Possession | भौतिक कब्जा | ভৌত দখল |
  | `nav.possession.desc` | Land possession certificates and survey handovers | भूमि कब्जा प्रमाण पत्र एवं सर्वेक्षण हस्तांतरण | জমি দখল শংসাপত্র ও জরিপ হস্তান্তর |

---

## 8. Security, RBAC & Permissions

Access control is strictly enforced at the **action level** on both server (API / Use Cases) and client (UI components). The `POST /api/possession` route enforces **granular per-action authorization** via canonical `authorizeApi` (not a blanket OR-permission check):

| Action | Required Permission | Description |
|---|---|---|
| `dispatch` | `possession.dispatch` | Execute statutory dispatch; creates possession record |
| `web_field_capture` / `capture` | `possession.dispatch` or `possession.view` | Record manual GPS points, boundary files, and PAF structures |
| `sync` | `mobile.sync.submit` | Submit offline GPS + structure capture from registered device |
| `verify_geotag` | `possession.dispatch` (or `possession.verify_geotag`) | Validate GPS tracks and advance record to `GEOTAG_VERIFIED` |
| `collector_sign` | `possession.dispatch` (or `possession.record_collector`) | Record District Collector physical paper signature and memo |
| `lock` | `possession.sign_manager` | Execute Mine Manager digital signature and lock Form-IV |
| `supersede` | `possession.admin` or `possession.dispatch` | Amend and supersede an existing locked possession record |

| Permission | Description | Assigned Roles |
|---|---|---|
| `possession.view` | View possession list, workspace, and documents | All ECL roles, Area Officers, HQ Observers |
| `possession.dispatch` | Execute dispatch wizard, field capture, and verify geotag | Project Officer, Mining Surveyor, General Manager |
| `possession.verify_geotag` | Validate GPS tracks and mark PAF structures | Mining Surveyor, Field Engineer |
| `possession.sign_manager` | Digitally sign statutory Form-IV | Colliery Mine Manager |
| `possession.record_collector` | Record physical signature of District Collector | Land Revenue Officer, Nodal Officer |
| `mobile.sync.submit` | Submit offline device capture payload | Registered mobile surveyor device |
| `possession.supersede` | Amend and supersede a locked possession record | General Manager (Special Sanction), Project Officer |

### Clean Architecture Layering & Route Decoupling (DEC-16)
In strict compliance with **DEC-16**:
- **100% Elimination of Direct Prisma Calls**: The API route handler `src/app/api/possession/route.ts` is strictly an HTTP transport adapter. Zero Prisma queries (`db.*`) exist within the route.
- **Repository Abstraction**: All database reads/writes route through `IPossessionRepository` (`PrismaPossessionRepository`) or domain use cases resolved via `Container.ts`.
- **Result Pattern**: Domain use cases return typed `Result<T, E>`, decoupling domain errors from HTTP status codes.

### Canonical Client-Side RBAC
- **Demo Role Switcher Elimination**: The historical development role-switcher select menu has been completely eliminated from `PossessionWorkspaceView.tsx`.
- **Declarative Guards**: UI action buttons, modals, and transition triggers are guarded natively using platform `<Can permission="...">` and `usePermission()` hooks:
  - `[Dispatch Field Team]` $\rightarrow$ `<Can permission="possession.dispatch">`
  - `[Record Web Field Inspection]` $\rightarrow$ `<Can permission="possession.dispatch">`
  - `[Verify Geotag]` $\rightarrow$ `<Can permission="possession.dispatch">`
  - `[Record Collector Sign-off]` $\rightarrow$ `<Can permission="possession.dispatch">`
  - `[Sign & Lock Form-IV]` $\rightarrow$ `<Can permission="possession.sign_manager">`
  - `[Supersede Record]` $\rightarrow$ `<Can permission={['possession.admin', 'possession.dispatch']}>`

### Cryptographic Device Attestation
Mobile offline sync payloads are verified using **Ed25519 public key signatures** via Node.js built-in `node:crypto` (`crypto.verify(null, dataBuffer, keyObject, sigBuffer)`) with **zero external dependencies**. The device `public_key` is stored in `possession.mobile_device` in SPKI/PEM or raw 32-byte hex format.

### Zod Input Validation
All schemas in `src/shared/schemas/possession.schema.ts` enforce `.strict()` to reject unknown extra fields per OWASP mass assignment prevention guidelines:
- `RecordWebFieldInspectionSchema`
- `VerifyGeotagSchema`
- `RecordCollectorPaperSignSchema`
- `SupersedePossessionRecordSchema`
- `DispatchPossessionSchema`
- `SyncPossessionOfflineCaptureSchema`
- `LockPossessionSchema`

### Audit Logging & Traceability
Every state change, document upload, and signature event writes structured audit logs to `master.audit_log` via `Audit.logCustomAction`:
- `POSSESSION_FIELD_INSPECTION_RECORDED`
- `POSSESSION_GEOTAG_VERIFIED`
- `COLLECTOR_SIGN_RECORDED`
- `POSSESSION_SUPERSEDED`
- `POSSESSION_DISPATCHED`
- `POSSESSION_LOCKED`

### Internationalization (i18n)
Full bilingual localization (English `en` and Hindi `hi`) is supported across all Module 5 screens and dialogs via namespaced `possession.*` translation keys seeded in `prisma/seed/translations.seed.ts`:
- Stage and status labels (`stages.*`, `status.*`)
- Gate card diagnostics (`gate.*`)
- Action buttons and modal triggers (`actions.*`)
- Demarcation tables and coordinate entries (`table.*`)
- Zod schema validation errors (`validation.*`)
- Feedback notifications (`toasts.*`)

---

## 9. Background Jobs & Auditing

- **Background Tasks**: All asynchronous notifications are dispatched through `Container.jobDispatcher.dispatch('dispatchNotification', payload)` via `JobDispatcherService` (in-process in dev, BullMQ/Redis in production). The corrected job name is `dispatchNotification` (not `sendNotification`).
- **Audit Logging**: Every mutation (`dispatch`, `sync`, `sign-manager`, `record-collector-paper`, `supersede`) writes structured audit events to `master.audit_log` via `Container.auditService`.

---

## 10. Key Files & Repository Structure

```
d:\coalrrnextjs\
├── db/migrations/
│   ├── M35_physical_possession.sql                        # Base schema, tables, functions, triggers
│   ├── M35_1_possession_form_traceability.sql              # Form-II and Form-III FK traceability columns
│   ├── M43_possession_workflow_transitions.sql             # 8 workflow transitions + DISPATCHED state description fix
│   └── M45_possession_immutability_and_gate_remediation.sql # Immutability trigger, freeze-diff, DP & Forest unlock gates
├── src/
│   ├── app/
│   │   ├── (dashboard)/possession/
│   │   │   ├── page.tsx                                    # /possession route (List view)
│   │   │   └── [proposalId]/page.tsx                       # /possession/[proposalId] (Workspace view)
│   │   └── api/possession/route.ts                         # 100% Clean Architecture API route (0 direct Prisma calls)
│   ├── application/use-cases/possession/
│   │   ├── CheckUnlockGateUseCase.ts                       # Evaluates mode-aware statutory gates
│   │   ├── DispatchPossessionUseCase.ts                    # Verifies M3 Form-II/III; modes 1/2 strict, 3/4 patta-aware
│   │   ├── RecordWebFieldInspectionUseCase.ts              # Web-first demarcation, coordinates, real photos, PAF structures
│   │   ├── VerifyGeotagUseCase.ts                          # Geofence polygon validation & advancement to GEOTAG_VERIFIED
│   │   ├── RecordCollectorPaperSignUseCase.ts              # Records District Collector offline Form-IV paper signature return
│   │   ├── LockPossessionUseCase.ts                        # Standing structure gate + mode-aware signature enforcement
│   │   ├── SupersedePossessionRecordUseCase.ts             # Atomic amendment chain for locked records (DEC-17)
│   │   └── SyncPossessionOfflineCaptureUseCase.ts          # Ed25519 verification + immutability + fail-closed geofence
│   ├── core/flags/adapters/
│   │   └── PossessionFactAdapter.ts                        # Rules engine facts (collector_signature_recorded, is_window_clear, active_grievances_count)
│   ├── infrastructure/persistence/repositories/
│   │   └── PrismaPossessionRepository.ts                   # Ray-casting geofence, DB queries, freeze-diff, structures
│   ├── modules/possession/
│   │   ├── components/
│   │   │   ├── DispatchWizardModal.tsx                     # 3-step statutory dispatch wizard
│   │   │   ├── FieldInspectionModal.tsx                    # Web-first field demarcation modal (manual table, KML, GPS, photos)
│   │   │   ├── RecordCollectorSignModal.tsx                # Collector offline paper sign-off recording modal
│   │   │   ├── SignLockPossessionModal.tsx                 # Mode-aware signing modal (Manager + Collector/Seller)
│   │   │   ├── MobileFieldCaptureModal.tsx                 # Mobile GPS/photo capture simulator
│   │   │   ├── PossessionListView.tsx                      # Module 5 list view
│   │   │   └── tabs/
│   │   │       ├── PossessionOverviewTab.tsx               # KPIs, plot schedule table
│   │   │       ├── PossessionEvidenceTab.tsx               # GPS trace, geofence badge, photos
│   │   │       ├── PossessionStructuresTab.tsx             # PAF structures + freeze-diff (empty state, no fake data)
│   │   │       └── PossessionDocumentsTab.tsx              # Form-II (CLAIM_FORM_II), Form-III (window), Form-IV (FORM_IV_POSSESSION)
│   │   └── interfaces/
│   │       └── IPossessionRepository.ts                    # Domain repository contract
│   ├── shared/
│   │   ├── components/coalrr/views/
│   │   │   └── PossessionWorkspaceView.tsx                 # 12-col workspace; canonical RBAC (<Can>, usePermission)
│   │   └── schemas/
│   │       └── possession.schema.ts                        # Strict Zod schemas; seller_acknowledged; StructureCheckItemSchema
└── tests/unit/possession/
    ├── m5-usecases.test.ts                                 # 12 tests: web inspection, verify geotag, collector sign, supersede
    ├── lock-possession.test.ts                              # 6 tests: standing structures, collector/seller enforcement, immutability
    ├── sync-capture.test.ts                                 # 3 tests: Ed25519, SIGNED_LOCKED rejection, boundary fail-closed
    └── possession-gate.test.ts                             # 14 tests: CBA/DP/Forest/Govt gate checks, patta claims, freeze-diff
```

---

## 11. Verification & Testing

- **Unit Test Suite (35 tests, 100% pass rate)**:
  - [`tests/unit/possession/m5-usecases.test.ts`](file:///d:/coalrrnextjs/tests/unit/possession/m5-usecases.test.ts) — 12 tests
  - [`tests/unit/possession/possession-gate.test.ts`](file:///d:/coalrrnextjs/tests/unit/possession/possession-gate.test.ts) — 14 tests
  - [`tests/unit/possession/lock-possession.test.ts`](file:///d:/coalrrnextjs/tests/unit/possession/lock-possession.test.ts) — 6 tests
  - [`tests/unit/possession/sync-capture.test.ts`](file:///d:/coalrrnextjs/tests/unit/possession/sync-capture.test.ts) — 3 tests
  - **Overall Result**: **35/35 unit tests passing (100% pass rate)**
- **Type Safety**: `npx tsc --noEmit` exits with **0 errors**.
- **Migration Execution**: Run `db/migrations/M43_possession_workflow_transitions.sql` then `db/migrations/M45_possession_immutability_and_gate_remediation.sql` against PostgreSQL, then sync with `npx prisma db pull && npx prisma generate`.


---

## 12. Wave 3: Encroachment Management & Convergence Hardening

### 12.1 Statutory Encroachment Lifecycle under Public Premises Act 1971 / CBA Sec 10
Encroachments detected on acquired colliery plots undergo formal administrative and legal proceedings governed under the Public Premises (Eviction of Unauthorised Occupants) Act 1971 and CBA Act Section 10:
$\text{DETECTED} \longrightarrow \text{PP_ACT_NOTICE_1_SERVED} \longrightarrow \text{EVICTION_ORDERED} \longrightarrow \text{POLICE_REQUISITIONED} \longrightarrow \text{DEMOLISHED_VACATED} \longrightarrow \text{CLOSED}$

1. **`DETECTED`**: Surveyor or field inspection identifies unauthorized occupant. Records occupant name, encroached acreage (4-decimal precision), structure type (`COMMERCIAL`, `RESIDENTIAL`, `AGRICULTURAL`, `INDUSTRIAL`, `OTHER`), GPS coordinates, and photographic evidence.
2. **`PP_ACT_NOTICE_1_SERVED`**: Estate Officer serves statutory show-cause notice under Section 4(1) of the Public Premises Act 1971 with formal notice reference number, hearing date, and served timestamp.
3. **`EVICTION_ORDERED`**: Following quasi-judicial hearing, Estate Officer issues formal eviction order under Section 5(1) specifying compliance deadline.
4. **`POLICE_REQUISITIONED`**: Requisition sent to District Superintendent of Police / local police station for law-enforcement assistance and security cover during eviction.
5. **`DEMOLISHED_VACATED`**: Demolition squad executes clearance, unauthorized structures demolished or premises voluntarily vacated. Real site photographs recorded.
6. **`CLOSED`**: Competent authority signs off on full plot restoration to unencumbered colliery possession.

- **Active vs Resolved Classifications**:
  - **Active Statuses** (Blockers): `DETECTED`, `PP_ACT_NOTICE_1_SERVED`, `EVICTION_ORDERED`, `POLICE_REQUISITIONED`.
  - **Resolved Statuses**: `DEMOLISHED_VACATED`, `CLOSED`.

### 12.2 Pillar 3 Convergence Gate Hardening
The statutory 4-Way Convergence Gate (`ConvergenceGate` / `ConvergenceService`) checks whether candidate plots have active encroachments (`DETECTED`, `PP_ACT_NOTICE_1_SERVED`, `EVICTION_ORDERED`, `POLICE_REQUISITIONED`).
- If physical possession is recorded (`TAKEN` or `SIGNED_LOCKED`) but active encroachments exist on the plot:
  - **Pillar 3 fails closed**.
  - `missing_pillars` includes `ENCROACHMENT_ACTIVE_BLOCKER`.
  - Payout / batch release is strictly blocked.
- Direct Purchase (Mode 6) bypasses physical possession and encroachment blockers per statutory private sale deed rules.

### 12.3 Unit Testing & Verification
- [`tests/unit/possession/encroachment-management.test.ts`](file:///d:/coalrrnextjs/tests/unit/possession/encroachment-management.test.ts) — 7 tests (100% pass)
- [`tests/unit/possession/convergence-encroachment-gate.test.ts`](file:///d:/coalrrnextjs/tests/unit/possession/convergence-encroachment-gate.test.ts) — 5 tests (100% pass)
- Raw SQL migration script: [`scripts/migrations/create_possession_encroachment.sql`](file:///d:/coalrrnextjs/scripts/migrations/create_possession_encroachment.sql)

---

## 13. Production-Ready Dual-Mode Possession Architecture & SOP Alignment

### 13.1 Statutory Dual-Mode Framework
Statutory physical possession differs substantially between private negotiation/award-driven acquisitions and statutory public vesting:

1. **Direct Purchase (DP / Mode 6) & RFCTLARR (Mode 2)**:
   - **No Extra Proposal Required**: In DP and RFCTLARR modes, plots are already acquired, surveyed, and compensated under the primary acquisition proposal/deed. They do **not** require creating an extra possession proposal for verification.
   - **Direct Physical Possession Workflow (5-Step Wizard)**:
     - **Step 1: Plot Selection**: Select acquired plots directly from the project schedule. Shows plot number, mouza, area, and current status (`PENDING` vs `TAKEN`).
     - **Step 2: Statutory Pre-Possession Verification**:
       - *DP*: Verification of Registered Sale Deed number & date (`deed_reg_no`), payment disbursement settlement (`status = 'PAID'`), and zero active title grievances.
       - *RFCTLARR*: Verification of Award publication, compensation deposit/payment under Section 77, 21-day public notice window, and zero active court stay / grievances.
       - *Edge Cases Handled*: Warns if deed or payment is pending, allows excluding unready plots or attaching justification remarks.
     - **Step 3: Ground Demarcation & Encroachment / Structure Clearance**:
       - Boundary demarcation: Landmark descriptions (Four Bounds / Chauhaddi: North, South, East, West) or GPS coordinates.
       - Encroachment check: Explicit toggle / check: "Is the parcel free from active encroachments?" If encroachments exist, captures encroacher name, encroached area, and mitigation remarks.
       - PAF structures check: Cross-references PAF census structures. If standing dwellings exist (`STANDING`), warns and blocks handover until vacated.
     - **Step 4: Statutory Handover & Dual Sign-off**:
       - *DP*: Seller Handover Acknowledgment (Seller Name, Date, Attachment proof) + Colliery Mine Manager digital signature.
       - *RFCTLARR*: District Collector / Competent Authority Handover Order (Collector Name, Designation, Memo No, Date, Attached scanned order) + Colliery Mine Manager digital signature.
     - **Step 5: Review & Form-IV Execution**:
       - Executes direct possession via `POST /api/possession` with `action: 'direct_possession'`.
       - Creates locked possession record (`SIGNED_LOCKED`), generates Form-IV certificate, and marks `acquisition.plot_schedule.poss_status = 'TAKEN'`.

2. **CBA Mode (Coal Bearing Areas Act 1957 — Mode 1)**:
   - **Possession Proposal with Schedule of Plots Required**: Under CBA Sections 9, 10, 11, and 12, physical takeover of coal-bearing land requires creating a formal **Possession Proposal** (`proposal_type = 'POSSESSION'`) with a selected **Schedule of Plots** attached to the proposal.
   - **Statutory CBA Verification Checklist (9 Invariants)**:
     1. `CBA_SEC_9_GAZETTE`: Section 9 Gazette Publication Notification.
     2. `CBA_SEC_10_VESTING`: Section 10 Statutory Vesting in Central Govt free from encumbrances.
     3. `CBA_SEC_11_DIRECTIVE`: Section 11 Central Govt Directive Order vesting land/rights in Coal India / Subsidiary (ECL).
     4. `CBA_SEC_12_NOTICE`: Section 12 Statutory 30-Day Notice to occupants served & expired.
     5. `CBA_REVENUE_DEMARCATION`: Revenue Demarcation & Joint Inspection with District Revenue Officials / SDM / Kanungo.
     6. `CBA_COLLIERY_PILLARS`: Colliery Mining Boundary Demarcation Pillars erected with WGS84 GPS coordinates.
     7. `CBA_PAF_RES_DEMOLITION`: PAF Structure Demolition & Vacation (0 standing dwellings).
     8. `CBA_FOREST_CLEARANCE`: Forest & MoEFCC Stage-II Clearance (if forest parcels included).
     9. `CBA_LEGAL_CLEARANCE`: Legal & Dispute Clearance (0 active High Court / Civil Court injunctions).
   - Once the statutory checklist is verified, it proceeds to on-ground joint inspection and Form-IV dual-signoff lock.

### 13.2 Testing & Verification Suite
- [`tests/unit/possession/direct-and-cba-possession.test.ts`](file:///d:/coalrrnextjs/tests/unit/possession/direct-and-cba-possession.test.ts) — 8 tests (100% pass)
- [`tests/unit/possession/generate-form-iv.test.ts`](file:///d:/coalrrnextjs/tests/unit/possession/generate-form-iv.test.ts) — 9 tests (real DOCX generation + DP symbolic bypass)
- [`tests/unit/possession/lock-possession.test.ts`](file:///d:/coalrrnextjs/tests/unit/possession/lock-possession.test.ts) — 10 tests (CBA/RFCTLARR/DP locking + `POSSESSION_VERIFIED` outbox & milestone sync)

---

## 14. Real Form-IV Certificate Generation, DP Symbolic Bypass & Milestone Sync (Plan 14.04)

1. **`GenerateFormIvCertificateUseCase` (`src/application/use-cases/possession/GenerateFormIvCertificateUseCase.ts`)**:
   - **CBA (Mode 1) & RFCTLARR (Mode 2)**: Loads the active `FORM_IV_POSSESSION` template from `IDocumentTemplateRepository` (failing closed if missing/inactive; zero `DOC-FORM-IV-*` stub IDs), resolves plot schedule and WGS84 pillar tables via `FormIVPossessionResolver`, renders a real DOCX buffer via `DocxGeneratorEngine`, uploads via `UploadFileUseCase` (DEC-18 partitioned storage under `MODULE_CODES.POSSESSION` / `CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD`), optionally generates a baked PDF when an `IPdfConversionAdapter` is available, persists `public.document_instance` (`status: 'SIGNED_AND_LOCKED'`), and stamps `possession.record.form_iv_instance_id`.
   - **Direct Purchase (Mode 6) & `SYMBOLIC` Handover**: Validates `deed_reference` / `acq_proposal.deed_reg_no` exists and explicitly skips `FORM_IV_POSSESSION` generation (`skipped: true, handoverType: 'SYMBOLIC', instanceId: null, fileId: null`).
2. **`LockPossessionUseCase` (`src/application/use-cases/possession/LockPossessionUseCase.ts`)**:
   - Resolves acquisition mode via `IPossessionRepository.findProposalById` (failing closed if missing).
   - Enforces Collector proof (plus `collector_memo_no` for RFCTLARR) and invokes `GenerateFormIvCertificateUseCase` before sealing `SIGNED_LOCKED` via `lockRecord`.
   - For Direct Purchase (Mode 6), bypasses Form-IV (`form_iv_instance_id: null`, `handover_type: 'SYMBOLIC'`), verifies `deed_reference`, and accepts either seller acknowledgment (`seller_acknowledged`, `seller_signed_name`) or documented seller refusal/unavailability (`remarks`/`justification` `>= 20` chars per BR-29 + `witness_note`).
   - Leaves `acquisition.plot_schedule.poss_status = 'TAKEN'` strictly to the `possession.on_possession_locked()` PostgreSQL trigger (BR-33).
   - Publishes `POSSESSION_VERIFIED` to `EventBus` carrying `{ proposal_id, possession_id, acq_mode_id, schedule_ids, locked_ts, actor, handover_type, form_iv_instance_id, deed_reference, collector_memo_no }`.
3. **`processDomainEvent.job.ts` (`POSSESSION_VERIFIED`)**:
   - Extracts `proposal_id` across both nested `payload.data` and EventBus-flattened payloads, returns `handled: false` with warning/audit entry if `proposal_id` is absent or `ManualMilestoneService.recordMilestone` fails (zero silent `catch {}`), and synchronizes the `POSSESSION_TAKEN` milestone on `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE`.



---

## Production-readiness status (verified 2026-12-02 @ 6e39f7f)

Read-only verification against the live database and source:

| Area | Status |
|---|---|
| DP Form-IV bypass (deed as possession instrument) | DONE — `LockPossessionUseCase` seals DP as `SYMBOLIC` with `form_iv_instance_id = null`, requires `deed_reference`. |
| Mode-aware lock signature gate | DONE — DP = seller + manager; CBA/RFCTLARR = Collector + name + proof (+ memo for RFCTLARR). |
| RFCTLARR §38 payment-before-possession | DONE in DB (`SECTION_38_DEPOSIT_PENDING`) and at dispatch (`assertRfctlarrPaymentPrerequisite`). |
| CBA §11 hard blocker | DONE in DB (`S11_GAZETTE_NOT_PUBLISHED`) and at dispatch. |
| 8-item CBA verification checklist gate | DONE — rules `POSSESSION_CBA_CHK_01..08` active; dispatch refuses below 8 with `POSSESSION_CHECKLIST_NOT_CONFIGURED`. |
| `POSSESSION_VERIFIED` event | DONE — published from `LockPossessionUseCase` through the outbox; `processDomainEvent` records `POSSESSION_TAKEN`. |
| Real Form-IV generation | DONE — `GenerateFormIvCertificateUseCase` renders and stores the docx. |
| 7-state record machine | DONE — `possession.flow.ts` is 7-state; `StageProgressLine` reads live `record.status`. |
| Pending-task surfacing (snapshot) | DONE — `WorkflowFallbackSnapshotService` assembles POSSESSION transitions/pending actions. |

### Migration numbering note
`M80_rfctlarr_s38_convergence_enhancement.sql` duplicates the M80 number and old gate
definitions. It is superseded by M101 and must not be re-executed. `possession.check_unlock_gate`
has exactly one authoritative definition: M101 §2.
