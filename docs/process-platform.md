# Generic Process Platform Documentation

## 1. Summary & Purpose
The **Generic Process Platform** is a module-independent workflow, task, milestone, checklist, document, and timeline orchestration system. It decouples business process logic from domain modules (e.g. Land Acquisition, Compensation, Rehabilitation, Mutation), allowing any module to configure process definitions, macro-phases, statutory milestones, and task workflows without modifying core platform code.

---

## 2. End-to-End Data Flow

$$\text{Domain Entity} \longrightarrow \text{ProcessInstanceService} \longrightarrow \text{TaskWorkflowEngine} \longrightarrow \text{TimelineService} \longrightarrow \text{WorkflowSnapshotQueryService} \longrightarrow \text{UI Action Center / Sidebar}$$

1. **Entity Initiation**: When a proposal or claim is created, the module calls `processInstanceService.getOrCreateInstance(entityType, entityId, processCode, initialPhase)` to register the process instance.
2. **Phase Task Spawning**: `TaskWorkflowEngine.spawnPhaseTasks()` reads step definition templates (`process_step_definition`), evaluates `show_if` rules against live `FactResolver` facts using AST grammar (`{ op, field, value }`), and bulk-inserts task records into `workflow_task`.
3. **Task Completion**: When user completes a task or domain event fires (`PLOT_ADDED`, `CHECKLIST_SATISFIED`), `TaskWorkflowEngine.completeTask()` marks the task `COMPLETED` and records a `TASK_COMPLETED` event in `timeline_event`.
4. **Phase Transition Gate**: Before advancing to the next operational phase group, `TaskWorkflowEngine.transitionPhase()` asserts zero pending blocking tasks (`is_blocking: true`). On success, it updates `current_phase` and spawns the next phase's mandatory tasks.
5. **Unified Timeline Projection**: Every transition, milestone, checklist update, and signature writes a `timeline_event` record via `TimelineService.recordEvent()`.
6. **UI Rendering**: `WorkflowSnapshotQueryService` evaluates active tasks and assignments to serve UI components (`<ProposalWorkflowSidebarSection />`, `<WorkflowTimelineFeed />`) with role-filtered action buttons and chronological audit streams.

---

## 3. 2-Level Hierarchical State/Phase Architecture

COALRR implements a **2-Level Hierarchical State/Phase Architecture** that reconciles high-level statutory state machine governance with granular colliery desk-level tasks:

1. **Macro Level (`public.workflow_states`)**: Tracks statutory progress via `overall_status` (widened to `VARCHAR(50)` on `acquisition.acq_proposal` in Migration M59).
2. **Micro Level (`public.process_step_group`)**: Defines operational step groups anchored via foreign key `workflow_state_code` to `workflow_states.state_code` ($N \text{ groups} : 1 \text{ state}$).
3. **Dual Progression**: `TaskWorkflowEngine` advances `current_phase` across micro step groups. It advances macro `overall_status` only upon last-group exhaustion for the given state.
4. **Dual Authority Model**:
   - **Macro Transitions**: FSM state changes strictly require statutory `required_permission` from `public.workflow_transitions` (e.g. `proposal.submit`, `proposal.approve`, `proposal.escalate`, `payroll.forward`).
   - **Micro Step Hops**: Advancing step groups requires desk-tier role permissions and zero pending blocking tasks (`is_blocking: true`).
5. **Post-Sanction Divergence**:
   - **CBA Act (`LAND_SCHEDULE_CBA`)**: Proceeds through statutory gazettes: `GazetteS4Pending` $\rightarrow$ `GazetteS7Pending` $\rightarrow$ `GazetteS9Pending` (Fork & Freeze) $\rightarrow$ `GazetteS11Pending` $\rightarrow$ `Published`.
   - **Direct Purchase (`LAND_SCHEDULE_DP`)**: Diverges into private purchase step groups: `DP_DOCKET_ISSUED` (`DocketIssued`), `DP_NEGOTIATION` (`NegotiationInProgress`), `DP_RATE_FINALIZATION` (`RateFinalized`), `DP_DEED_EXECUTION` (`DeedExecutionPending`), `DP_COMPENSATION` (`CompensationPending`), `DP_MUTATION` (`MutationPending`).
   - **RFCTLARR (`LAND_SCHEDULE_RFCTLARR`)**: Diverges into Collector requisition step groups: `RFCTLARR_STATE_LA_APP` (`StateLaApplicationPending`), `RFCTLARR_COST_DEPOSIT` (`CostDepositPending`), `RFCTLARR_SEC19_NOTIFICATION` (`Sec19Pending` - FORK), `RFCTLARR_MUTATION` (`MutationPending`).

---

## 4. 9 Canonical Workflow State Machines (101 States in Database)

The database maintains 101 canonical states in `public.workflow_states` across 9 workflow state machines:
- **`PROJECT`** (4 states)
- **`LAND_SCHEDULE_CBA`** (23 states, Mode 1)
- **`LAND_SCHEDULE_DP`** (19 states, Modes 3, 4, 5, 6)
- **`LAND_SCHEDULE_RFCTLARR`** (17 states, Mode 2)
- **`CLAIM`** (8 states)
- **`COMPENSATION`** (8 states)
- **`PAF`** (6 states / `PAF_CENSUS` [4 states])
- **`POSSESSION`** (8 states / 7 active)
- **`PAYROLL`** (8 states / `COMPENSATION_PAYROLL` [8] & `RNR_PAYROLL` [8])

*Mode Resolution*: Managed exclusively by `resolveWorkflowCode()` in `src/core/config/module-codes.config.ts`. Initial state is `Drafting` across all three land acquisition machines.

---

## 5. Dynamic AST Checklist Rules & Purged Legacy Remnants

1. **Dropping of Legacy `master.checklist` (M59)**: The static table `master.checklist` (226 dead rows) was permanently dropped in Migration M59. Checklist requirements are defined dynamically in `master.checklist_requirement_rule` and `public.process_step_definition`.
2. **Standard AST Grammar**: Condition evaluation on `show_if` rules uses AST grammar (`{ op, field, value }`) via `ConditionEvaluator.ts`.
3. **Context Fields Declaration**: Owning process definitions in `public.process_definition` must declare all evaluated context fields in `config_json.context_fields` (e.g. `acq_mode_id`, `workflow_code`, `has_forest_land`) to prevent silent-false bugs.
4. **Canonical Milestones**: Milestone definitions are partitioned by canonical machine codes in `public.milestone_definition(module_code)`: `LAND_SCHEDULE_CBA` (23), `LAND_SCHEDULE_DP` (5), `LAND_SCHEDULE_RFCTLARR` (8). Canonical codes: `SECTION_4_NOTIFICATION`, `SECTION_7_NOTIFICATION`, `SECTION_9_NOTIFICATION`, `SECTION_11_NOTIFICATION`, and `MUTATION_COMPLETED`. Duplicate synonyms (`CBA_SECTION_4_NOTIFICATION`, etc.) are permanently purged.
5. **RBAC & Invariant A8 Title Case Roles**: All `required_role` entries match Title Case `role.name` (`Land Clerk`, `Area General Manager`, `Area Land Officer`, `Surveyor`). Four newly seeded permissions in `public.permission` with `guard_name = 'web'`: `claim.certify`, `claim.legal_scrutiny`, `org.manage`, `user.manage`.

---

## 6. Key Files Touched & Created

### Platform Contracts & Types
- [`src/core/workflow/types.ts`](file:///d:/coalrrnextjs/src/core/workflow/types.ts): Open branded types for `RecordType`, `ActorRole`, `TaskStatus`, `TaskType`, `WorkflowTask`, `ProcessContext`, and `TimelineEvent`.
- [`src/core/workflow/interfaces/IProcessRegistry.ts`](file:///d:/coalrrnextjs/src/core/workflow/interfaces/IProcessRegistry.ts): Interface contract for module self-registration.
- [`src/core/workflow/ProcessRegistry.ts`](file:///d:/coalrrnextjs/src/core/workflow/ProcessRegistry.ts): Central process registry implementation (`processRegistry`).

### Task Engine & Runtime Services
- [`src/core/workflow/TaskWorkflowEngine.ts`](file:///d:/coalrrnextjs/src/core/workflow/TaskWorkflowEngine.ts): Task-driven orchestrator managing phase task spawning, task completion, and phase transitions.
- [`src/core/workflow/services/ProcessInstanceService.ts`](file:///d:/coalrrnextjs/src/core/workflow/services/ProcessInstanceService.ts): Polymorphic process instance management (`process_instance`).
- [`src/core/workflow/services/TimelineService.ts`](file:///d:/coalrrnextjs/src/core/workflow/services/TimelineService.ts): Unified event projection stream (`timeline_event`).
- [`src/core/workflow/services/WorkflowSnapshotQueryService.ts`](file:///d:/coalrrnextjs/src/core/workflow/services/WorkflowSnapshotQueryService.ts): Role-aware action classifier and snapshot query service.
- [`src/modules/land-acquisition/services/LandAcqWorkflowService.ts`](file:///d:/coalrrnextjs/src/modules/land-acquisition/services/LandAcqWorkflowService.ts): Domain workflow adapter for Land Acquisition proposals.

### Dependency Injection & API Routes
- [`src/infrastructure/di/modules/core.di.ts`](file:///d:/coalrrnextjs/src/infrastructure/di/modules/core.di.ts): Registered Process Platform services in `Container`.
- [`src/app/api/workflow/transition/route.ts`](file:///d:/coalrrnextjs/src/app/api/workflow/transition/route.ts): Decoupled, Zod-validated transition endpoint.
- [`src/app/api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/route.ts`](file:///d:/coalrrnextjs/src/app/api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/route.ts): Workflow snapshot API route.

---

## 7. Dependencies & Packages Used

- **`@tanstack/react-query`**: Manages client-side server state, caching, and auto-refreshes for timeline and checklist data.
- **`lucide-react`**: Provides standard icons for phases, tasks, attachments, and actions.
- **`zod`**: Enforces strict schema validation for transition payloads and input schemas.
- **`prisma`**: Database ORM used inside repositories and platform service classes.
- **Live Catalog Baseline**: 13 schemas, 133 base tables, 8 views, 95 foreign keys.
