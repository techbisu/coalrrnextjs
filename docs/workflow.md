# Workflow Engine & Inbox Architecture Documentation

## 1. Overview & System Purpose

The **COALRR Workflow Engine & Unified Inbox** orchestrates all multi-tier colliery and statutory lifecycle processes across Land Acquisition (CBA Act 1957, RFCTLARR Act 2013, Direct Purchase), Claims Verification, PAF Census, and Compensation / R&R Payrolls.

The architecture eliminates legacy table disconnects by unifying desk-level work items directly in `public.workflow_task`, while governing macro statutory transitions through `WorkflowEngineServer` and database-seeded finite state machines (`public.workflow_states` & `public.workflow_transitions`).

---

## 2. Core Architecture: Macro vs. Micro Orchestration

COALRR enforces a 2-level hierarchical process model:

```mermaid
flowchart TD
    subgraph Macro Level ["Macro Statutory State Machine (FSM)"]
        FSMState["public.workflow_states (101 canonical states)"]
        FSMTrans["public.workflow_transitions (116 transitions)"]
        OverallStatus["acquisition.acq_proposal.overall_status (VARCHAR(50))"]
    end

    subgraph Micro Level ["Micro Operational Desk Level"]
        PSG["public.process_step_group (Step Groups)"]
        PSD["public.process_step_definition (Step Templates)"]
        WT["public.workflow_task (Live Runtime Tasks)"]
    end

    subgraph Orchestration Engine
        WES["WorkflowEngineServer (Macro Transition Router)"]
        TWE["TaskWorkflowEngine (Micro Task & Phase Spawner)"]
        PIS["ProcessInstanceService (Instance Manager)"]
        TLS["TimelineService (Audit Logger)"]
    end

    WES -->|Evaluate Rules & Permissions| FSMTrans
    WES -->|Advance Macro Status| OverallStatus
    WES -->|Delegate Step Group Hop| TWE
    TWE -->|Spawn Required Tasks| WT
    TWE -->|Record Audit Event| TLS
    WT -->|Task Completion Events| TWE
```

### 1. Macro Statutory Level (`public.workflow_states`)
- Tracks formal legal progress: Section 4/7/9/11 Gazette publications, Administrative Approvals, Mutation, and Disbursement.
- Governed by state machine codes (`MODULE_CODES.LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, `LAND_SCHEDULE_RFCTLARR`, `COMPENSATION_PAYROLL`, `EMPLOYMENT_APP`, `FORM_I_CLAIM`).
- Macro transitions require canonical statutory permissions (`public.workflow_transitions.required_permission`), e.g., `proposal.submit`, `proposal.approve`, `payroll.forward`.

### 2. Micro Operational Level (`public.process_step_group` & `public.workflow_task`)
- Operational task groups mapped via foreign key `workflow_state_code` to `workflow_states.state_code` ($N \text{ groups} : 1 \text{ state}$).
- Advance `process_instance.current_phase`.
- Spawns operational desk-level tasks assigned to specific colliery user roles (`Surveyor`, `Land Officer`, `Area Land Officer`, `General Manager`, `Finance Officer`).
- Macro state advances only when the last operational step group for that state is exhausted.

---

## 3. Workflow Inbox: Direct Anchoring to `public.workflow_task`

### Elimination of Legacy Review Task Table
Historically, workflow tasks suffered from a disconnect: certain endpoints queried an empty legacy table (`public.workflow_review_task`), leaving user inboxes blank even while active processes were running.

The current platform unifies all operational actions onto `public.workflow_task`:
- **Repository Interface**: `IWorkflowTaskRepository` (`src/domain/repositories/IWorkflowTaskRepository.ts`)
- **Prisma Implementation**: `PrismaWorkflowTaskRepository` (`src/infrastructure/persistence/repositories/PrismaWorkflowTaskRepository.ts`)
- **Use Case**: `GetWorkflowInboxUseCase` (`src/application/use-cases/workflow/GetWorkflowInboxUseCase.ts`)
- **Endpoint**: `GET /api/workflow/inbox` (`src/app/api/workflow/inbox/route.ts`)

### Task Hydration & Scope Filtering
Tasks are queried with strict role/user assignment filtering:
- **`scope: 'my'`**: Filters for tasks directly assigned to `user.id` or matching any of the user's active `roles` (Title Case matching).
- **`scope: 'all'`**: Visible to managers or users with `workflow.view_all` permission.
- **Polymorphic Hydration**: Each task resolves its parent `process_instance` to supply `entity_type` (e.g. `acq_land_schedule`) and `entity_id` (e.g. proposal ID), enabling instant deep navigation.

---

## 4. Task Types & UX Interaction Ceremonies

Tasks in `public.workflow_task` are strictly categorized by `task_type`. In the UI (`WorkflowInboxView.tsx`), each task type activates a specialized interaction ceremony:

| Task Type | Icon | Interactive Ceremony | Component | Description |
| :--- | :--- | :--- | :--- | :--- |
| **`SIGNATURE`** | `PenTool` (Blue) | Digital Signing Ceremony Modal | `<SignatureConfirmationDialog>` | Prompts user for legal affirmation, validates signing key/role against `document_template_signature`, and records verified cryptographic signature. |
| **`CHECKLIST`** | `ListChecks` (Violet) | Verification Drawer | `<ChecklistActionDrawer>` | Renders dynamic statutory checklist rules, evaluates AST condition expressions (`{ op, field, value }`), and allows document verification and attachment review. |
| **`REVIEW`** | `FileText` (Amber) | Decision Modal with Mandatory Remarks | `<ReviewDecisionDialog>` | Renders proposal/claim dossier details, allows Approve, Reject, or Return to Previous Phase. **Mandatory remarks/comments required**. |
| **`APPROVAL`** | `ShieldCheck` (Emerald) | Formal Sanction Decision Dialog | `<ReviewDecisionDialog>` | High-tier approval ceremony (CMD Sanction, Board Approval) enforcing mandatory remarks and immutable audit trail. |
| **`DATA_ENTRY`** | `Layers` (Primary) | Direct Deep Navigation | In-place view router | Navigates the officer directly to the respective entity editor (plot schedule grid, claim review sheet, payroll builder). |

---

## 5. Real-Time SSE Streaming & SLA Urgency Badging

### Real-Time Event Pipeline
The workflow inbox eliminates manual page reloads by establishing a persistent Server-Sent Events (SSE) connection:
1. When a task is completed (`POST /api/workflow/tasks/complete`) or a phase is transitioned (`POST /api/workflow/transition`), the engine dispatches domain events to `EventBus`.
2. An event is recorded into `public.outbox_events` and `public.timeline_event`.
3. The SSE stream handler (`GET /api/workflow/realtime/stream`) monitors outbox events and pushes `WORKFLOW_UPDATED` payloads to connected clients.
4. The client hook `useDashboardRealtime` or inbox listener invalidates React Query cache keys (`['workflow-inbox']`, `['dashboard']`), updating the UI immediately.

### SLA Urgency Engine
Every task tracks an optional statutory deadline `due_at`. The inbox renders real-time urgency indicators:

```typescript
// SLA Urgency Calculation (diffMs = dueTime - now)
if (diffMs < 0) {
  // Overdue: Pulsating destructive badge
  <Badge variant="destructive" className="animate-pulse">
    <AlertTriangle className="h-2.5 w-2.5" />
    Overdue by {overdueDays} days
  </Badge>
} else if (diffHours <= 24) {
  // Critical SLA (< 24 Hours)
  <Badge className="border-warning bg-warning-soft text-warning-soft-foreground">
    <Clock className="h-2.5 w-2.5" />
    {diffHours} hours remaining
  </Badge>
} else if (diffDays <= 3) {
  // Approaching SLA (< 3 Days)
  <Badge className="border-warning bg-warning-soft text-warning-soft-foreground">
    {diffDays} days remaining
  </Badge>
} else {
  // Standard SLA
  <Badge variant="outline" className="text-muted-foreground">Standard SLA</Badge>
}
```

---

## 6. `WorkflowEngineServer`: Macro-Phase Transition Orchestration

[`WorkflowEngineServer.ts`](file:///d:/coalrrnextjs/src/core/workflow/WorkflowEngineServer.ts) is the central server-side authority for executing workflow state transitions.

### Key Capabilities & Boundary Gates
1. **Routing Modes (`mode`)**:
   - `auto`: System automatically computes eligible desks and users based on colliery organization tiers and role hierarchies.
   - `suggest`: Forwarding user selects assignees strictly from within the system-computed eligible desk set.
   - `override`: Privileged user reassigns outside the computed set. Bounded by role checks and generates a high-severity `TIMELINE_OVERRIDE` audit log.
2. **Mandatory Justification Remarks**:
   - Every forward transition or return-to-previous action requires non-empty remarks validated at the schema level (`WorkflowTransitionSchema`).
3. **Blocking Task & Checklist Verification**:
   - Verifies that zero unresolved blocking tasks (`is_blocking: true`, `status: 'PENDING'`) exist for the current operational phase.
   - Verifies that all mandatory checklist requirements are satisfied.
4. **Dossier Seal at Apex Entry (DEC-9 Compliance)**:
   - When entering apex sanction states (`CmdSanctionPending` or `AdministrativeApproval`), the engine pre-asserts that the dossier is fully populated and executes `SealDossierUseCase`, locking all artifacts into an immutable ZIP bundle.
5. **Macro FSM Advancement**:
   - Once all step groups within a statutory state are satisfied, the engine advances `acquisition.acq_proposal.overall_status` (or the equivalent domain entity status).
6. **Outbox & Timeline Emission**:
   - Inserts audit records into `public.timeline_event` and `public.outbox_events` in the same database transaction.
   - Dispatches background notifications via `JobDispatcherService`.

---

## 7. Key Files & Reference Matrix

| Component | Path | Responsibility |
| :--- | :--- | :--- |
| **Workflow Engine Server** | [`src/core/workflow/WorkflowEngineServer.ts`](file:///d:/coalrrnextjs/src/core/workflow/WorkflowEngineServer.ts) | Macro transition routing and pre-condition validation |
| **Task Workflow Engine** | [`src/core/workflow/TaskWorkflowEngine.ts`](file:///d:/coalrrnextjs/src/core/workflow/TaskWorkflowEngine.ts) | Micro step group spawner and task completion lifecycle |
| **Workflow Inbox Use Case** | [`src/application/use-cases/workflow/GetWorkflowInboxUseCase.ts`](file:///d:/coalrrnextjs/src/application/use-cases/workflow/GetWorkflowInboxUseCase.ts) | Inbox task retrieval and statistics aggregation |
| **Workflow Task Repository** | [`src/infrastructure/persistence/repositories/PrismaWorkflowTaskRepository.ts`](file:///d:/coalrrnextjs/src/infrastructure/persistence/repositories/PrismaWorkflowTaskRepository.ts) | Database queries on `public.workflow_task` |
| **Workflow Inbox View** | [`src/shared/components/coalrr/views/WorkflowInboxView.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/WorkflowInboxView.tsx) | User inbox UI, task type filters, search, and ceremony modals |
| **Realtime Stream Route** | [`src/app/api/workflow/realtime/stream/route.ts`](file:///d:/coalrrnextjs/src/app/api/workflow/realtime/stream/route.ts) | SSE endpoint streaming outbox updates |
| **Transition Route** | [`src/app/api/workflow/transition/route.ts`](file:///d:/coalrrnextjs/src/app/api/workflow/transition/route.ts) | HTTP endpoint invoking `WorkflowEngineServer` |
