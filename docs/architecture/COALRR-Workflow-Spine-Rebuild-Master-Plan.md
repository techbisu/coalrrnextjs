# COALRR Workflow Spine Rebuild — Master Implementation Plan
## Complete Legacy Workflow Deletion & 10-Module (11-Machine) Unified Spine Integration

> **Document Version**: `2.0.0-PRODUCTION`  
> **Classification**: Platform Architectural Blueprint & GSD Master Execution Plan  
> **Status**: `RATIFIED ARCHITECTURAL MANDATE`  
> **Target Timeline**: 6 Calendar Weeks (35–45 Dev-Days across 2 Developers)  
> **Pre-Condition**: Development Database Active — Zero Production Data (Clean Cutover Protocol)

---

## 1. Executive Summary & Strategic Rationale

The user has issued an executive decision:
> *"Remove the legacy workflow & develop the new plan with all 10 modules 100% integration."*

This document provides the definitive, production-grade GSD Master Implementation Plan to decommission and physically drop the legacy database-driven workflow platform and replace it with the minimal, code-defined **Workflow Spine** across all operational domains of the COALRR enterprise land acquisition platform.

### The Strategic Window
COALRR is currently in its active pre-production development cycle. All database records, proposals, claims, and khatiyans are synthetic test data. This developmental state offers a high-leverage architectural window: **a clean, one-time cutover instead of a multi-quarter strangler migration**. By executing a clean cutover now:
- Zero dual-writing or bi-directional synchronization plumbing is required.
- Zero data backfill or live instance migration scripts are needed.
- Seven (7+) legacy database tables and over 1,500 lines of complex, AST-evaluating workflow code are permanently eliminated.

### Root Cause Elimination: Superseding DEC-4 with DEC-40
The core architectural debt of the existing workflow engine originated from **ADR DEC-4** (*"Database-Seeded Workflow State Machines as SSoT"*). DEC-4 placed state machines, step definitions, and checklist rules in PostgreSQL rows under the assumption that statutory workflows change without code deployments. In statutory coal mining (CBA Act 1957, RFCTLARR Act 2013, CIL R&R Policy 2012), approval chains are non-discretionary legal processes that change once every decade; when they change, formal legal review, TypeScript compile checks, and tested deployments are mandatory.

Storing topology in database tables forced extensive architectural bloat:
1. **Three-Tier Config Caching**: Process RAM (L1), Redis (L2), and PostgreSQL (L3) just to resolve transitions with acceptable latency.
2. **AST Rule Interpreters**: `ConditionEvaluator`, `FactResolver`, and `ConditionContextBuilder` evaluating database rows with silent-false failure modes.
3. **Physical Task Spawning**: Spawning physical rows in `workflow_task` on every phase transition, leading to task synchronization bugs, orphaned tasks, and stale inbox views.
4. **Permanent Drift Police**: A dedicated CI test suite (`workflow-state-drift.test.ts`) constantly policing the divergence between TypeScript enum definitions and PostgreSQL seed rows.

**ADR DEC-40** supersedes DEC-4: workflow topologies become **compile-time checked, typed TypeScript flow files** (`src/core/workflow/flows/*.flow.ts`), runtime state is reduced to **two tables** (`public.process` and `public.workflow_action`), task spawning is completely replaced by **derived live projections**, and guards are **pure, service-owned asynchronous functions**.

---

## 2. Complete Scope & Machine Catalog (11 State Machines across 10 Modules)

The rebuild covers **all 10 functional modules**, encompassing **11 discrete workflow state machines** and **117 total states**. Every statutory regime, approval staircase, financial gate, and survey ritual is preserved with 100% behavioral equivalence.

| # | Machine Code (`flow_code`) | Domain Module | Governing Statute / Policy | Initial State | Terminal States | State Count | Primary Desk Roles Involved | Key Gates & Guard Functions |
|---|---|---|---|---|---|---|---|---|
| **1** | `LAND_SCHEDULE_CBA` | Land Acquisition (Mode 1) | Coal Bearing Areas Act 1957 | `Drafting` | `Published`, `Rejected` | **25** | Colliery Surveyor, Area Land Officer, GM (L&RE), Dir Tech, CMD, Board | Gazette staircase (S4, S7, S9, S11 notifications), `boardEscalationRequired`, `censusConducted`, satellite freeze, apex dossier seal |
| **2** | `LAND_SCHEDULE_RFCTLARR` | Land Acquisition (Mode 2) | RFCTLARR Act 2013 | `Drafting` | `Published`, `Rejected` | **20** | Colliery Surveyor, Area Land Officer, GM (L&RE), Dir Tech, CMD | State LA requisition, `costDeposited(80pct)` statutory escrow gate, Sec 19 publication, SLAO handover, apex dossier seal |
| **3** | `LAND_SCHEDULE_DP` | Land Acquisition (Mode 6 + Modes 3–5) | Direct Purchase / Govt Transfer / Forest Lease | `Drafting` | `Published`, `Rejected` | **20** | Colliery Surveyor, Area Land Officer, Legal Officer, GM (L&RE), Dir Tech, CMD | Price negotiation committee, rate finalization, registered deed execution (`deedRegistered`), physical possession pre-payment bypass |
| **4** | `PROJECT_MASTER` | Project Master & Governance | CIL Project Formulation Guidelines | `Drafting` | `BaselineLocked`, `RevisionApproved` | **6** | Project Officer, Area GM, GM (Corporate Planning), CMD, CIL Board | Form-XXII statutory ceiling verification, baseline acreage/financial budget caps, deviation escalation to Board |
| **5** | `COMPENSATION_PAYROLL` | Compensation Payroll (M4) | Statutory Land Compensation | `Drafting` | `AwardPublished`, `Rejected` | **8** | Colliery Manager, Area Finance Manager, GM (Finance), Dir Tech, CMD | `tallyMatched`, `fundsAvailable`, convergence with title scrutiny, `allChildrenIn(COMP_AWARD)` |
| **6** | `RNR_PAYROLL` | R&R Entitlements (M7) | CIL R&R Policy 2012 / RFCTLARR Sched II | `Drafting` | `RnRAwardApproved`, `Rejected` | **8** | Area R&R Officer, GM (R&R), Finance Manager, Dir Tech, CMD | `entitlementCalculated`, `vulnerabilityGrantsVerified`, convergence with Census locked |
| **7** | `RNR_ALLOTMENT` | Resettlement Housing (M7 Child) | 1-Plot-per-Displaced-PAF Policy (BR-36/46) | `PendingAllotment` | `PlotAllotted`, `CashInLieu` | **4** | Area Land Officer, GM (L&RE) | `onePlotPerPaf` strict invariant, `plotChosen`, `sizeClassMatches`, `supplyAvailable`, cash-in-lieu fork |
| **8** | `PAF_CENSUS` | PAF Census & Survey (M6) | Baseline Socio-Economic Survey | `PAF_INTAKE` | `PAF_LOCKED` | **4** | Field Survey Officer, Village Scrutiny Officer, Area Land Officer | `assetsRecorded`, `membersVerified`, `panVerified`, bi-directional lock reaction promotion |
| **9** | `EMPLOYMENT_APP` | Employment Entitlement (M3) | 1-Job-per-2-Acres Norminee Policy (BR-1/10) | `POOLING` | `APPOINTED`, `REJECTED` | **9** | Employment Nodal Officer, Area Personnel Manager, GM (HR/IR), Dir Pers | `poolThresholdMet(>= 2.0 acres)`, `femaleCounsellingVerified`, `directAppointmentQuotaCheck`, website publication 21-day sweep |
| **10** | `DISBURSEMENT` | Financial Disbursement (M8) | Payment Orders & Banking Settlement | `DRAFT` | `RECONCILED`, `FAILED_EXECUTION` | **6** | Accounts Officer, Finance Manager, General Manager (Finance) | Statutory 4-Way Convergence Gate Join (Pillars 1–4), `scrollReconciled`, `formDIdempotencyEnforced`, RTGS transmission |
| **11** | `POSSESSION` | Physical Demarcation (M5) | Statutory Land Handover / PP Act 1971 | `AWAITING_DISPATCH` | `SIGNED_LOCKED`, `REJECTED` | **7** | Field Surveyor, Colliery Manager, Revenue Inspector, District Collector | `boundaryClosureTolerance(<= 0.50m)`, `gpsPositionalAccuracy(<= 3.0m)`, `zeroActiveEncroachments`, Form-IV statutory stamp generation |

---

## 3. Core Architectural Tenets & Runtime Engine Design

```mermaid
flowchart TD
    subgraph ClientLayer ["Client Presentation Layer"]
        UI["Unified WorkflowActionBar / Timeline / Inbox / Readiness UI"]
    end

    subgraph ApiLayer ["Next.js App Router API Layer"]
        RouteAPI["POST /api/process/:id/route"]
        ReadinessAPI["GET /api/process/:id/readiness (Preview)"]
        InboxAPI["GET /api/inbox (Derived Projection)"]
        HistoryAPI["GET /api/process/:id/history (Ledger Projection)"]
    end

    subgraph SpineEngine ["Spine Engine Core (src/core/workflow/spine/engine.ts)"]
        TX["Single Transactional Writer: route()"]
        AuthCheck["assertPerm() & assertScope() (BR-22 / BR-23)"]
        SchemaRule["Justification >= 20 chars (BR-29)"]
        GuardRunner["Execute edge.guards sequentially"]
        StateAdvancer["Update process.state & syncParentStatus() (BR-31)"]
        LedgerWriter["Append public.workflow_action (Append-Only)"]
        OutboxEmitter["Emit WORKFLOW_ROUTE_CHANGED (DEC-22)"]
    end

    subgraph FlowContracts ["Code-Defined Flow Definitions (In-Memory SSoT)"]
        FLOWS["src/core/workflow/flows/*.flow.ts (11 Typed Flows)"]
        GUARDS["src/core/workflow/spine/guards.ts (Pure Async Functions)"]
    end

    subgraph DatabaseLayer ["PostgreSQL 15 Database (Two Runtime Tables)"]
        ProcessTable[("public.process (State Pointer)")]
        ActionTable[("public.workflow_action (Append-Only Ledger)")]
    end

    UI --> RouteAPI
    UI --> ReadinessAPI
    UI --> InboxAPI
    UI --> HistoryAPI

    RouteAPI --> SpineEngine
    ReadinessAPI --> GuardRunner
    InboxAPI --> ProcessTable
    HistoryAPI --> ActionTable

    SpineEngine --> AuthCheck
    AuthCheck --> SchemaRule
    SchemaRule --> GuardRunner
    GuardRunner --> StateAdvancer
    StateAdvancer --> LedgerWriter
    LedgerWriter --> OutboxEmitter

    FLOWS -.-> SpineEngine
    GUARDS -.-> GuardRunner

    StateAdvancer --> ProcessTable
    LedgerWriter --> ActionTable
```

### 3.1 Two Runtime Database Tables

The new runtime schema drops all legacy configuration and task tracking tables, operating strictly on two tables:

```sql
-- Migration db/migrations/M80_workflow_spine.sql

-- 1. Process State Pointer (Single Source of Live Location)
CREATE TABLE public.process (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entity_type      TEXT NOT NULL,                                       -- e.g. 'acq_land_schedule', 'paf_family', 'project'
    entity_id        BIGINT NOT NULL,                                     -- Polymorphic entity primary key
    flow_code        TEXT NOT NULL,                                       -- e.g. 'LAND_SCHEDULE_CBA', 'PROJECT_MASTER'
    state            TEXT NOT NULL,                                       -- State identifier from typed flow file
    claimed_by       BIGINT REFERENCES public."user"(user_id) ON DELETE SET NULL, -- FK corrected to user_id (DEC-6)
    pending_review   JSONB,                                               -- { desk, requested_by, requested_at } for consults
    state_entered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_process_entity_flow UNIQUE (entity_type, entity_id, flow_code)
);

CREATE INDEX idx_process_inbox ON public.process (flow_code, state);
CREATE INDEX idx_process_entity ON public.process (entity_type, entity_id);
CREATE INDEX idx_process_claimed ON public.process (claimed_by) WHERE claimed_by IS NOT NULL;

-- 2. Append-Only Routing Ledger (Immutable Audit Trail)
CREATE TABLE public.workflow_action (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    process_id     BIGINT NOT NULL REFERENCES public.process(id) ON DELETE RESTRICT,
    action         TEXT NOT NULL,                                         -- FORWARD, RETURN, ESCALATE, REVIEW_REQUEST, REVIEW_RESPONSE, RE_EXECUTE
    from_state     TEXT NOT NULL,
    to_state       TEXT,                                                  -- NULL for consult / review actions
    actor_id       BIGINT NOT NULL REFERENCES public."user"(user_id),     -- FK corrected to user_id (DEC-6)
    justification  TEXT NOT NULL CHECK (length(btrim(justification)) >= 20), -- BR-29 enforced at PostgreSQL schema DDL level
    recommendation TEXT,                                                  -- RECOMMEND_APPROVE, RECOMMEND_RETURN, RECOMMEND_ESCALATE
    in_reply_to    BIGINT REFERENCES public.workflow_action(id),
    meta           JSONB,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_action_process ON public.workflow_action (process_id, created_at);
CREATE INDEX idx_action_actor ON public.workflow_action (actor_id);
REVOKE UPDATE, DELETE ON public.workflow_action FROM PUBLIC;               -- BR-32: Strictly append-only
```

### 3.2 Invariant Preservation Matrix

Every statutory invariant and security rule is preserved or hardened at the engine/schema boundary:

| Rule Code | Invariant Name | Legacy Mechanism | New Spine Mechanism | Verification Method |
|---|---|---|---|---|
| **BR-29** | Mandatory Justification (≥ 20 non-whitespace chars) | Zod validator in API route | PostgreSQL DDL `CHECK (length(btrim(justification)) >= 20)` + engine validation | Database rejection test on whitespace strings; HTTP 400 test |
| **BR-30** | Assignment Pinning & Claim Protocol | Pin to specific `user_id` in `workflow_task` row | **Pin-to-Desk with Optional Claim**: Any officer in desk role + scope may route; `claimed_by` released on every hop | Double-claim 409 test; auto-release assertion on forward |
| **BR-31** | Single-Writer State Authority | `TaskWorkflowEngine` writing `process_instance.current_phase` | `src/core/workflow/spine/engine.ts::route()` is the ONLY code path writing `process.state` | Grep assertion in CI banning direct SQL/Prisma updates to `process.state` |
| **BR-22** | Canonical RBAC Enforcement | Permission strings in DB `workflow_transitions` | Edge `perm` key checked via canonical `assertPerm()` delegating to `AuthorizationService` | Zero inline role string checks; 403 test for unauthorized callers |
| **BR-23** | Scope Isolation Gate | `UserScopeService.scopeToWhere()` | Engine calls `assertScope(actor, process)` on every route; Inbox applies `scopeToWhere` | Cross-colliery routing rejection test; scoped inbox visibility test |
| **BR-21 / CR4** | Cryptographic Dossier Sealing | Ad-hoc service hook on stage change | Service hook triggered on transition to declared apex states (`CmdSanctionPending`, `AdministrativeApproval`) | SHA-256 seal verification; mutation attempt rejection test |
| **BR-33** | Review-Only Consultation (Non-Advancement) | Legacy review task rows | `REVIEW_REQUEST` and `REVIEW_RESPONSE` modify `process.pending_review` JSONB only; `state` remains unchanged | Consult lifecycle test asserting `from_state === to_state` |

---

## 4. GSD Phase & Wave Decomposition

The complete implementation is structured into **8 sequential GSD Waves (Wave 0 through Wave 7)**.

```mermaid
flowchart LR
    W0["Wave 0: Setup & Governance"] --> W1["Wave 1: Spine Core & Schema M80"]
    W1 --> W2["Wave 2: Flow Files & Projections"]
    W2 --> W3["Wave 3: Phase 1 Operational Modules"]
    W3 --> W4["Wave 4: Phase 2 Entitlements & Payrolls"]
    W4 --> W5["Wave 5: Phase 3 Statutory Land Acq"]
    W5 --> W6["Wave 6: UI Harmonization & Cutover"]
    W6 --> W7["Wave 7: Legacy Drop M81 & Verification"]
```

---

### Wave 0: Setup, Governance & Architectural Baseline

**Objective**: Ratify the architectural decision, amend the business rules memory, capture a pre-cutover baseline snapshot, and enforce the development freeze rule.

- **Pre-Conditions**:
  - Development repository branch clean.
  - Development database accessible.
- **Tasks**:
  1. **Ratify ADR DEC-40** in `.agent-memory/decisions.md`:
     - Record formal supersession of DEC-4. Document the code-defined flow paradigm, 2-table schema, and deletion of legacy configuration tables.
  2. **Amend Business Rules** in `.agent-memory/business-rules.md`:
     - Update BR-30: Record the relaxation from rigid user-pinning to pin-to-desk assignment with explicit `claimed_by` working claims.
     - Update BR-29: Record schema-level CHECK constraint enforcement.
  3. **Baseline Snapshot & Freeze Rule**:
     - Document the pre-cutover state inventory (tables, seed counts, CI test status).
     - Announce development freeze: No new tables or columns in the legacy workflow namespace (`workflow_*`, `process_*`).
- **Deliverables**:
  - `.agent-memory/decisions.md` (DEC-40 ratified).
  - `.agent-memory/business-rules.md` (BR-29 & BR-30 updated).
- **Verification**:
  - `git diff .agent-memory/` confirms DEC-40 and rule updates.
  - All existing CI tests pass.

---

### Wave 1: Spine Core Engine & Schema Migration M80

**Objective**: Deploy the 2-table runtime schema via migration M80 (with correct `user_id` FK references), implement the transactional engine core, and build the service guard adapters.

- **Pre-Conditions**:
  - Wave 0 complete.
- **Tasks**:
  1. **Migration M80 (`db/migrations/M80_workflow_spine.sql`)**:
     - Create `public.process` with `claimed_by REFERENCES public."user"(user_id)`.
     - Create `public.workflow_action` with `actor_id REFERENCES public."user"(user_id)` and `CHECK (length(btrim(justification)) >= 20)`.
     - Apply migration manually to the database; update `prisma/schema.prisma` with `process` and `workflow_action` models; regenerate Prisma client.
  2. **Type Contract & Engine Core (`src/core/workflow/spine/`)**:
     - Author `types.ts`: `FlowDef`, `StateDef`, `EdgeDef`, `GuardName`, `ActionCode`, `RouteResult`.
     - Author `engine.ts`: Transactional `route()`, `create()`, `claim()`, `releaseClaim()`.
       - Enforce fail-closed `NO_EDGE` (409).
       - Enforce canonical RBAC via `assertPerm()` (403) and scope via `assertScope()` (403).
       - Enforce justification trim length $\ge 20$ (400).
       - Execute edge guards sequentially, collecting named failures into `GUARDS_FAILED` (409).
       - Advance `state`, update `state_entered_at`, clear `claimed_by` and `pending_review`.
       - Sync parent entity status when `statusSync` is defined.
       - Append `workflow_action` record.
       - Emit `WORKFLOW_ROUTE_CHANGED` via transactional outbox (`DEC-22`).
  3. **Guard Registry & Service Adapters (`src/core/workflow/spine/guards.ts`)**:
     - Implement `GuardContext` and `GuardResult`.
     - Connect existing domain services as pure read-only adapters:
       - `checklistDone`: wraps `ChecklistService.isSatisfied(flow, entityId)`.
       - `docsVerified`: wraps `DocumentInstanceService.verifyRequiredDocs(entityId, codes)`.
       - `gazetteRecorded`: wraps `MilestoneService.isRecorded(entityId, milestoneCode)`.
       - `convergenceVerified`: wraps `ConvergenceGate.evaluate(entityId)`.
     - Implement fail-loud boot validation: Engine fails fast at startup if any flow file references an unregistered guard name.
  4. **Engine Unit Test Suite (`tests/unit/workflow/spine-engine.test.ts`)**:
     - Unit tests verifying: happy path forward, justification $< 20$ characters (400), unauthorized permission (403), out-of-scope actor (403), no matching edge (409), guard failure reporting named errors (409), consult non-advancement, and claim release.
- **Deliverables**:
  - `db/migrations/M80_workflow_spine.sql`.
  - `src/core/workflow/spine/types.ts`.
  - `src/core/workflow/spine/engine.ts`.
  - `src/core/workflow/spine/guards.ts`.
  - `tests/unit/workflow/spine-engine.test.ts`.
- **Verification**:
  - `npx vitest run tests/unit/workflow/spine-engine.test.ts` passes 100%.
  - `npx tsc --noEmit` returns zero errors.

---

### Wave 2: Flow Files & Derived Projections

**Objective**: Author typed flow files for all 11 state machines, register the master flow index, and implement derived live endpoints for inbox, readiness, claims, and history.

- **Pre-Conditions**:
  - Wave 1 complete.
- **Tasks**:
  1. **Flow File Generation & Authoring (`src/core/workflow/flows/`)**:
     - Author typed flow definitions conforming strictly to `FlowDef`:
       1. `land-schedule-cba.flow.ts` (25 states, gazette staircase, board fork, satellite freeze).
       2. `land-schedule-rfctlarr.flow.ts` (20 states, 80% cost deposit gate, Section 19 gate).
       3. `land-schedule-dp.flow.ts` (20 states, negotiation, rate finalization, deed execution bypass).
       4. `project-master.flow.ts` (6 states, Form-XXII baseline verification, Board deviation escalation).
       5. `compensation-payroll.flow.ts` (8 states, tally match, award publication).
       6. `rnr-payroll.flow.ts` (8 states, entitlement calculation, award approval).
       7. `rnr-allotment.flow.ts` (4 states, 1-plot-per-PAF, cash-in-lieu fork).
       8. `paf-census.flow.ts` (4 states, asset/member verification, census lock).
       9. `employment-app.flow.ts` (9 states, pool threshold $\ge 2$ acres, counselling, publication).
       10. `disbursement.flow.ts` (6 states, 4-way convergence join, RTGS execution, settlement).
       11. `possession.flow.ts` (7 states, boundary closure $\le 0.50$m, zero active encroachments, Form-IV).
     - Author master index `src/core/workflow/flows/index.ts` exporting `FLOWS` map.
     - Author boot validation test: Reconciles all 117 states and asserts 100% of referenced guards exist in `GUARDS`.
  2. **Derived API Endpoints**:
     - `POST /api/process`: Idempotent process retrieval or creation (`engine.create()`).
     - `POST /api/process/[id]/route`: Routes an action via `engine.route()`.
     - `GET /api/process/[id]/readiness`: Evaluates all outgoing edges' guards in read-only preview mode. Returns eligible edges and named failing guard requirements.
     - `GET /api/inbox`: Derived desk query. In-memory resolution of states mapped to the actor's desk roles + `pending_review` consults, filtered by `UserScopeService.scopeToWhere()`. Paged with zero task table reads.
     - `POST /api/process/[id]/claim`: Claims a record for working ownership; releases automatically on route.
     - `GET /api/process/[id]/history`: Projects the `workflow_action` ledger into a timeline with `in_reply_to` threads.
  3. **Projection Test Suite (`tests/unit/workflow/spine-projections.test.ts`)**:
     - Verifies readiness preview runs without modifying database state.
     - Verifies derived inbox returns records correctly matching desk roles and organizational scope.
     - Verifies consults appear in the consulted desk's inbox and vanish upon reply.
- **Deliverables**:
  - 11 flow files in `src/core/workflow/flows/*.flow.ts`.
  - `src/core/workflow/flows/index.ts`.
  - `src/app/api/process/route.ts` & sub-routes (`[id]/route`, `[id]/readiness`, `[id]/claim`, `[id]/history`).
  - `src/app/api/inbox/route.ts`.
  - `tests/unit/workflow/spine-projections.test.ts`.
- **Verification**:
  - `npx vitest run tests/unit/workflow/spine-projections.test.ts` passes 100%.
  - `npx tsc --noEmit` returns zero errors.

---

### Wave 3: Module Integration Phase 1 — Operational & Master Modules

**Objective**: Wire the first four operational modules (`PROJECT_MASTER`, `POSSESSION`, `DISBURSEMENT`, `EMPLOYMENT_APP`) to the new workflow spine.

- **Pre-Conditions**:
  - Wave 2 complete.
- **Tasks**:
  1. **Integrate `PROJECT_MASTER`**:
     - Replace ad-hoc lock endpoints (`/api/projects/[id]/lock`, `ApproveFormXXIIUseCase`) with `engine.create` and `engine.route`.
     - Guard: `formXxiiVerified`, `projectBaselineWithinBudget`.
     - Status sync: Stamps `master.project.lockedAt` upon reaching `BaselineLocked`.
  2. **Integrate `POSSESSION` (Pilot Machine)**:
     - Swap `CreatePossessionRecordUseCase` to initialize instance via `engine.create('possession_record', possessionId, 'POSSESSION')`.
     - Wire dispatch, field capture, geotag verification, and signed lock through `engine.route`.
     - Guards: `boundaryDemarcationValid(<= 0.50m)`, `gpsAccuracyValid(<= 3.0m)`, `zeroActiveEncroachments`.
  3. **Integrate `DISBURSEMENT`**:
     - Replace legacy transition calls in disbursement batch release and settlement with `engine.route`.
     - Guards: `convergenceVerified` (4-Way Convergence Gate), `formDIdempotencyEnforced`, `fundsAvailable`.
     - Status sync: Promotes linked claims to `Paid` upon reaching `RECONCILED`.
  4. **Integrate `EMPLOYMENT_APP`**:
     - Connect nominee application submission to `engine.create`.
     - Wire pool threshold check, verification, scrutiny, publication, and appointment.
     - Guards: `nomineePoolThresholdMet(>= 2.0 acres)`, `femaleCounsellingVerified`, `statutoryPublicationElapsed(21 days)`.
  5. **Integration Test Suite**:
     - End-to-end tests for all 4 machines driving forward, return, and named guard failure scenarios.
- **Deliverables**:
  - Refactored repositories, use cases, and routes for Project Master, Possession, Disbursement, and Employment.
  - `tests/integration/workflow/phase1-operational-modules.test.ts`.
- **Verification**:
  - `npx vitest run tests/integration/workflow/phase1-operational-modules.test.ts` passes 100%.
  - Temporary audit trigger confirms zero writes to legacy `workflow_task` or `workflow_states` for these modules.

---

### Wave 4: Module Integration Phase 2 — Entitlements & Payrolls

**Objective**: Wire the population and entitlement modules (`PAF_CENSUS`, `COMPENSATION_PAYROLL`, `RNR_PAYROLL`, `RNR_ALLOTMENT`) to the spine.

- **Pre-Conditions**:
  - Wave 3 complete.
- **Tasks**:
  1. **Integrate `PAF_CENSUS`**:
     - Wire promotion reaction to initialize per-family process (`engine.create('paf_family', pafId, 'PAF_CENSUS')`).
     - Progress through survey and verification to `PAF_LOCKED`.
     - Reaction: `PAF_LOCKED` event triggers downstream population of R&R payroll lines.
  2. **Integrate `COMPENSATION_PAYROLL`**:
     - Wire payroll creation to `engine.create('compensation_payroll', payrollId, 'COMPENSATION_PAYROLL')`.
     - Route through Unit Submission, Area Vetting, HQ Vetting, Director Consent, CMD Sanction, to `AwardPublished`.
     - Guard: `allChildrenIn` (all claimant lines must be `PaymentEligible` or `TribunalDeposited`).
  3. **Integrate `RNR_PAYROLL`**:
     - Wire R&R payroll creation and approval to `engine.create` and `engine.route`.
     - Guard: `allChildrenIn(RNR_ALLOTMENT, [PlotAllotted, CashInLieu])` — parent award approval strictly blocks until every child PAF resolves housing allotment.
  4. **Integrate `RNR_ALLOTMENT`**:
     - Greenfield child machine authored directly on the spine (`rnr-allotment.flow.ts`).
     - Wire per-family allotment: `PendingAllotment` $\to$ `AllotmentReview` $\to$ `PlotAllotted` or `PlotOptedOut`.
     - Guards: `onePlotPerPaf` (BR-36/46), `plotChosen`, `supplyAvailable`.
  5. **Integration Test Suite**:
     - Comprehensive integration tests for census locking, compensation award publishing, and R&R allotment convergence.
- **Deliverables**:
  - Refactored PAF and Payroll services.
  - `tests/integration/workflow/phase2-entitlements-payrolls.test.ts`.
- **Verification**:
  - `npx vitest run tests/integration/workflow/phase2-entitlements-payrolls.test.ts` passes 100%.
  - Banker's rounding and single-plot invariants hold.

---

### Wave 5: Module Integration Phase 3 — Statutory Land Acquisition

**Objective**: Wire the three large statutory land acquisition regimes (`LAND_SCHEDULE_DP`, `LAND_SCHEDULE_RFCTLARR`, `LAND_SCHEDULE_CBA`) with their gazette staircases, board escalation forks, and apex dossier seals.

- **Pre-Conditions**:
  - Wave 4 complete.
- **Tasks**:
  1. **Integrate `LAND_SCHEDULE_DP` (Direct Purchase — Mode 6)**:
     - Wire 20-state negotiation and conveyance machine.
     - Guards: `checklistDone`, `docsVerified`, `deedRegistered`.
     - Invariant: Private registered deed execution permits compensation release and bypasses pre-payment physical possession (BR-4 / DEC-37).
     - Apex seal service hook triggered upon entering `CmdSanctionPending`.
  2. **Integrate `LAND_SCHEDULE_RFCTLARR` (Mode 2)**:
     - Wire 20-state RFCTLARR machine.
     - Guards: `stateLaRequisitionSubmitted`, `costDeposited(80pct)` (fail-closed check on 80% administrative cost escrow deposit), `sec19Published`, `mutationComplete`.
     - Apex seal service hook triggered upon entering `CmdSanctionPending`.
  3. **Integrate `LAND_SCHEDULE_CBA` (Mode 1)**:
     - Wire full 25-state CBA Act 1957 gazette staircase.
     - Guards: `gazetteRecorded(S4)`, `gazetteRecorded(S7)`, `gazetteRecorded(S9)`, `gazetteRecorded(S11)`.
     - Board Escalation Fork: Forward from `AdministrativeApproval` branches based on `boardEscalationRequired` vs `withinBoardLimits`.
     - Satellite Freeze Hook: Triggered automatically upon `GazetteS9Published`.
     - Apex seal service hook triggered upon entering `AdministrativeApproval`.
  4. **Golden-Walk Regression Harness Authoring**:
     - Implement standing end-to-end tests in `tests/e2e/golden-walks/`:
       - `cba-golden-walk.test.ts` (Drafting $\to$ Gazette S4 $\to$ S7 $\to$ S9 $\to$ S11 $\to$ Published).
       - `rfctlarr-golden-walk.test.ts` (Requisition $\to$ 80% Deposit $\to$ Sec 19 $\to$ Handover).
       - `dp-golden-walk.test.ts` (Negotiation $\to$ Rate Finalization $\to$ Deed Execution $\to$ Possession Bypass).
- **Deliverables**:
  - Refactored Land Acquisition module use cases and proposal repository.
  - Standing golden-walk test suites in `tests/e2e/golden-walks/`.
- **Verification**:
  - All 3 golden-walk scripts green in CI.
  - Zero legacy writes logged across all three land acquisition regimes.

---

### Wave 6: UI Harmonization & Frontend Cutover

**Objective**: Refactor frontend workflow action bars, progress banners, section cards, timeline feeds, and desk inboxes to consume the spine's derived projections.

- **Pre-Conditions**:
  - Wave 5 complete.
- **Tasks**:
  1. **Workflow Action Bar & Transition Dialog**:
     - Refactor `src/shared/components/coalrr/workflow/WorkflowActionBar.tsx` and `WorkflowTransitionDialog.tsx`.
     - Consume `GET /api/process/:id/readiness` to dynamically render available action buttons (Forward, Return, Escalate, Review Request).
     - Disable forward actions when edge requirements are unsatisfied, displaying named failing guards in hover tooltips.
     - Post routing actions directly to `POST /api/process/:id/route` with trimmed justification and recommendation.
  2. **Readiness Display & Progress Banners**:
     - Refactor proposal and payroll progress steppers and section cards to consume `/api/process/:id/readiness`.
     - Render realtime checkmarks for satisfied statutory requirements and descriptive alerts for pending items.
  3. **Timeline Feed Refactor**:
     - Refactor `WorkflowTimeline.tsx` and `TimelineFeed.tsx` to read the unified ledger projection from `GET /api/process/:id/history`.
     - Render action type, acting officer, time, threaded consultation replies (`in_reply_to`), and mandatory justification comments.
  4. **Enterprise Desk Inbox**:
     - Refactor `/inbox` and `InboxTable.tsx` to query derived `GET /api/inbox`.
     - Display records parked at the logged-in user's desk roles within their organizational tier scope.
     - Render active consultation requests prominently with a `CONSULTATION REQUEST` badge.
     - Add 1-click "Claim" button invoking `POST /api/process/:id/claim` to lock working ownership.
  5. **Real-Time Outbox & SSE Streaming**:
     - Ensure `WORKFLOW_ROUTE_CHANGED` events emitted by the engine push SSE updates to clients, triggering automatic re-fetch of inbox and readiness queries.
- **Deliverables**:
  - Refactored frontend workflow components in `src/shared/components/coalrr/workflow/` and `src/modules/*/components/`.
  - Updated inbox page at `src/app/(dashboard)/inbox/page.tsx`.
- **Verification**:
  - Manual & automated end-to-end UI walkthrough using the 12 standard test accounts across all colliery tiers (Unit, Area, HQ, Board).
  - UI updates seamlessly via SSE upon routing actions without manual browser refreshes.

---

### Wave 7: Legacy Drop Migration M81 & Zero-Legacy Verification

**Objective**: Permanently drop all legacy workflow database tables, purge obsolete engine and cache code, delete the obsolete drift test, regenerate database documentation, and verify zero regressions.

- **Pre-Conditions**:
  - Waves 0 through 6 complete.
  - All 11 machines running exclusively on the spine.
  - Soak period confirms zero writes to legacy tables.
- **Tasks**:
  1. **Migration M81 (`db/migrations/M81_drop_legacy_workflow_tables.sql`)**:
     - Drop all 7+ legacy configuration, task, and routing tables:
       ```sql
       DROP TABLE IF EXISTS public.workflow_transitions CASCADE;
       DROP TABLE IF EXISTS public.workflow_states CASCADE;
       DROP TABLE IF EXISTS public.process_step_definition CASCADE;
       DROP TABLE IF EXISTS public.process_step_group CASCADE;
       DROP TABLE IF EXISTS public.process_step_tracking CASCADE;
       DROP TABLE IF EXISTS public.process_definition CASCADE;
       DROP TABLE IF EXISTS public.workflow_task CASCADE;
       DROP TABLE IF EXISTS public.workflow_review_task CASCADE;
       DROP TABLE IF EXISTS public.milestone_dependency CASCADE;
       DROP TABLE IF EXISTS public.workflow_routing_action CASCADE;
       DROP TABLE IF EXISTS public.process_instance CASCADE;
       ```
     - Apply migration M81 to PostgreSQL; remove obsolete models from `prisma/schema.prisma`; regenerate Prisma client.
  2. **Purge Obsolete Code**:
     - Delete `TaskWorkflowEngine.ts`, `ConfigCacheService.ts`, `WorkflowStateService.ts`.
     - Delete AST evaluator infrastructure: `ConditionEvaluator.ts`, `FactResolver.ts`, `ConditionContextBuilder.ts` (where only used by legacy workflow).
     - Delete legacy drift CI test (`tests/unit/workflow/workflow-state-drift.test.ts`).
     - Delete legacy seed files (`prisma/seed/workflow_*.seed.ts`, `process_*.seed.ts`).
  3. **Disposition of CI Guard Suite**:
     - Disposition all 55 existing tests per plan: 32 re-ported against the new spine, 10 replaced by guard unit tests, 13 retired with recorded rationale.
  4. **Memory & Documentation Regeneration**:
     - Run `npx tsx scripts/audit/generate-schema-memory.ts` to update `.agent-memory/schema-map.md`.
     - Run `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` to verify 100% schema memory compliance.
     - Regenerate state diagrams and module documentation directly from the flow files.
  5. **Final Hardening & Load Sanity**:
     - Execute the 3 standing golden-walk suites.
     - Execute load benchmark: Assert derived inbox query completes in $< 200$ ms at 10,000 synthetic `public.process` rows.
     - Execute type check: `npx tsc --noEmit` must return 0 errors.
- **Deliverables**:
  - `db/migrations/M81_drop_legacy_workflow_tables.sql`.
  - Updated `prisma/schema.prisma` (zero phantom tables).
  - Updated `.agent-memory/schema-map.md` with new SHA-256 snapshot.
  - Final test and benchmark execution logs.
- **Verification**:
  - `npx tsc --noEmit` returns 0 compilation errors.
  - `npx vitest run` passes 100% across the full test suite.
  - Database schema contains only `public.process` and `public.workflow_action`.

---

## 5. Risk Analysis & Mitigation Matrix

| # | Risk Description | Severity | Likelihood | Mitigation Strategy & Preventive Safeguard |
|---|---|---|---|---|
| **1** | **User ID vs Generic ID Foreign Key Mismatch** | High | Low | In PostgreSQL, `public."user"` uses primary key `user_id`, not `id`. Migration M80 explicitly declares `claimed_by REFERENCES public."user"(user_id)` and `actor_id REFERENCES public."user"(user_id)`. |
| **2** | **BigInt Serialization Failure at API Boundary** | High | Low | In Next.js App Router, unhandled BigInt values crash JSON serialization. All spine endpoints sanitize BigInt identifiers to strings/numbers using the global serializer before responding. |
| **3** | **Whitespace Justification Bypass of BR-29** | High | Low | Enforced in depth: (1) PostgreSQL DDL constraint `CHECK (length(btrim(justification)) >= 20)`, (2) Engine validation `justification.trim().length >= 20` returning HTTP 400. |
| **4** | **Silent Unregistered Guard Omission** | High | Low | Engine performs fail-loud boot validation: If any flow file references a guard name not registered in `GUARDS`, application bootstrap immediately throws an uncaught exception. |
| **5** | **Ghost Consultations in Inboxes** | Medium | Low | Engine unconditionally sets `pending_review = null` on any non-consult routing hop, guaranteeing reviews cannot linger after state advancement. |
| **6** | **Race Condition on `RE_EXECUTE` Correction** | Medium | Low | All precondition checks (no subsequent hop, caller is original actor or supervisor) run inside the same PostgreSQL transaction (`db.$transaction`) holding an exclusive row lock on the process. |
| **7** | **Premature Entry of Production Data** | Critical | Low | Strict project governance rule: Zero real-world claimant or kholiyar data may enter the system during the rebuild window. If real data enters, migration immediately pauses and reverts to strangler protocol. |

---

## 6. Execution Schedule & Developer Allocation (6 Calendar Weeks)

The plan is designed for high-velocity execution by **two developers (Developer A and Developer B)** over **6 calendar weeks plus a 1-week buffer**.

```
┌──────┬───────────────────────────────────────────┬───────────────────────────────────────────┐
│ Week │ Developer A                               │ Developer B                               │
├──────┼───────────────────────────────────────────┼───────────────────────────────────────────┤
│ W1   │ Wave 0: Ratify DEC-40 & Governance        │ Wave 1: Spine Types & Engine Core         │
│      │ Wave 1: Migration M80 & Schema Update     │ Wave 1: Engine Unit Test Suite (400/403)  │
├──────┼───────────────────────────────────────────┼───────────────────────────────────────────┤
│ W2   │ Wave 1: Guard Registry & Service Adapters │ Wave 2: Flow Files Authoring (11 Flows)   │
│      │ Wave 2: Derived API Endpoints             │ Wave 2: Boot Validation & Projection Tests│
├──────┼───────────────────────────────────────────┼───────────────────────────────────────────┤
│ W3   │ Wave 3: Integrate PROJECT_MASTER          │ Wave 3: Integrate DISBURSEMENT            │
│      │ Wave 3: Integrate POSSESSION (Pilot)      │ Wave 3: Integrate EMPLOYMENT_APP          │
├──────┼───────────────────────────────────────────┼───────────────────────────────────────────┤
│ W4   │ Wave 4: Integrate PAF_CENSUS              │ Wave 4: Integrate RNR_PAYROLL             │
│      │ Wave 4: Integrate COMPENSATION_PAYROLL    │ Wave 4: Integrate RNR_ALLOTMENT (Child)   │
├──────┼───────────────────────────────────────────┼───────────────────────────────────────────┤
│ W5   │ Wave 5: Integrate LAND_SCHEDULE_DP        │ Wave 5: Integrate LAND_SCHEDULE_CBA       │
│      │ Wave 5: Integrate LAND_SCHEDULE_RFCTLARR  │ Wave 5: Standing Golden-Walk Test Harness │
├──────┼───────────────────────────────────────────┼───────────────────────────────────────────┤
│ W6   │ Wave 6: UI Action Bar & Readiness Stepper │ Wave 6: Enterprise Inbox & SSE Streaming  │
│      │ Wave 6: Timeline Feed Projection          │ Wave 6: 12-Account UI Walkthrough & Soak  │
├──────┼───────────────────────────────────────────┼───────────────────────────────────────────┤
│ W7   │ Wave 7: Migration M81 (Legacy Drops)      │ Wave 7: Delete Obsolete AST/Engine Code   │
│(Buf) │ Wave 7: Memory & Schema Map Update        │ Wave 7: CI Guard Re-porting & Load Sanity │
└──────┴───────────────────────────────────────────┴───────────────────────────────────────────┘
```

---

## 7. Formal Exit Criteria & Sign-Off Checklist

The rebuild is considered complete and production-certified ONLY when all of the following exit conditions are empirically satisfied:

- [ ] **1. Full Machine Coverage**: All 11 workflow state machines run exclusively on `public.process` and `public.workflow_action`.
- [ ] **2. Zero Legacy Tables**: All 7+ legacy workflow tables dropped via Migration M81; PostgreSQL catalog confirms zero remaining legacy workflow tables.
- [ ] **3. Zero Legacy Code Paths**: `TaskWorkflowEngine`, `ConfigCacheService`, `workflow_states.config.ts`, and AST rule evaluators completely purged.
- [ ] **4. Golden-Walk Regression Green**: CBA, RFCTLARR, and Direct Purchase standing end-to-end regression suites passing in CI.
- [ ] **5. CI Guard Suite 100% Re-Ported**: All 55 simplification tests accounted for (32 re-ported, 10 replaced by guard unit tests, 13 retired with recorded rationale).
- [ ] **6. Invariant Enforcement**:
  - [ ] BR-29 (≥ 20 char justification) verified by DDL CHECK rejection test.
  - [ ] BR-30 (pin-to-desk + claim release) verified by double-claim and hop tests.
  - [ ] BR-31 (single writer) verified by CI grep rule banning non-engine state writes.
  - [ ] BR-22 (canonical RBAC) and BR-23 (scope isolation) verified by route authorization tests.
  - [ ] Dossier seal (CR4 / DEC-9) verified at apex gates.
- [ ] **7. Performance Benchmark**: Paged inbox query executes in $< 200$ ms and readiness evaluation in $< 100$ ms at 10,000 process rows.
- [ ] **8. TypeScript Compilation**: `npx tsc --noEmit` returns zero compilation errors.
- [ ] **9. Schema Memory Certified**: `.agent-memory/schema-map.md` regenerated and validated via `tests/unit/memory/schema-memory-fresh.test.ts`.
