# Task-Driven Workflow Engine Documentation

## 1. Executive Summary & Capabilities

The **Task-Driven Workflow Engine & Generic Process Platform** is a module-independent, database-driven process orchestrator that manages macro-phase transitions, task assignments, compliance rules, parallel vetting, event reactions, non-destructive document versioning, and unified timeline audit histories across all COALRR modules (`LAND_SCHEDULE`, `COMPENSATION_PAYROLL`, `EMPLOYMENT_APP`, `FORM_I_CLAIM`, and future modules).

**Workflow-code resolution:** a module's `workflow_code` is produced only by `resolveWorkflowCode()` (`src/core/config/module-codes.config.ts`). For `LAND_SCHEDULE` it maps `acq_mode_id` to the canonical machines `LAND_SCHEDULE_CBA` (mode 1), `LAND_SCHEDULE_RFCTLARR` (mode 2), `LAND_SCHEDULE_DP` (modes 3–6) and **throws** on unseeded modes — never interpolate raw mode ids (`LAND_SCHEDULE_1` is retired). State machines are seeded solely by `db/migrations/M32_FINAL_m2_land_acquisition.sql`.

It replaces legacy finite-state machine (FSM) catalog transitions with a dynamic **Task & Phase Orchestration Model** stored in PostgreSQL:
- `public.process_definition` — Process templates (`process_code`, `module_code`, `name`).
- `public.process_instance` — Active process instances tracking polymorphic entities (`entity_type`, `entity_id`, `current_phase`, `status`).
- `public.process_step_group` — Macro-phase group configurations (`group_code`, `process_code`, `is_active`).
- `public.process_step_definition` — Step template definitions (`step_label`, `task_type`, `required_role`, `is_mandatory`, `show_if`, `step_order`).
- `public.workflow_task` — Live runtime tasks (`process_instance_id`, `phase_code`, `task_type`, `task_label`, `status`, `assigned_user_id`, `is_blocking`, `metadata_json`).
- `public.timeline_event` — Unified immutable audit feed (`process_instance_id`, `event_type`, `event_category`, `from_phase`, `to_phase`, `actor_user_id`, `task_id`, `message`).

---

## 2. Core Architectural Pillars

### A. TaskWorkflowEngine ([TaskWorkflowEngine.ts](file:///d:/coalrrnextjs/src/core/workflow/TaskWorkflowEngine.ts))
The `TaskWorkflowEngine` is the core orchestrator operating on macro-phases (e.g. `CBA_INITIATION`, `CBA_SECTION_4`, `CBA_SECTION_7`, `CBA_SECTION_9`, `CBA_SECTION_11`). It has three primary responsibilities:

1. **`spawnPhaseTasks()`**:
   - Reads `process_step_group` $\rightarrow$ `process_step_definition` templates for a process code and phase code.
   - Evaluates `show_if` rules against live `FactResolver` facts.
   - Bulk-inserts `workflow_task` rows assigned to target users/roles.
2. **`completeTask()`**:
   - Marks a `workflow_task` as `COMPLETED`.
   - Writes a `TASK_COMPLETED` event to `timeline_event` via `TimelineService`.
3. **`transitionPhase()`**:
   - Asserts zero pending blocking tasks (`is_blocking: true`, `status: 'PENDING'`) remain for the current phase.
   - Advances `current_phase` on `process_instance`.
   - Records a `PHASE_TRANSITION` event to `timeline_event`.
   - Spawns mandatory tasks for the new phase via `spawnPhaseTasks()`.

### B. Ad-Hoc Task Spawning & Parallel Vetting
- **`spawnAdHocTask()`**: Spawns single tasks (for parallel verification, return routing, or delegation) without altering the macro-phase.
- **`canTransition()`**: Gate check querying for pending blocking tasks (`is_blocking: true`) to control UI Forward button state.

### C. Domain Service Integration ([LandAcqWorkflowService.ts](file:///d:/coalrrnextjs/src/modules/land-acquisition/services/LandAcqWorkflowService.ts))
Domain modules connect to the workflow engine exclusively through dedicated domain workflow services. All workflow configuration is DB-driven — there are no hardcoded phase lists, terminal-phase arrays, or checklist-code maps in the service layer:
- **`initProposalWorkflow()`**: Triggered on proposal creation; resolves the initial phase from `master.acqu_mode.initial_phase_cd` (seeded via `db/migrations/M33_initial_phase_flags.sql` — fails loudly if unset).
- **`onPlotAdded()`**: Auto-completes `PLOT_ADDED` milestone task when a plot is saved.
- **`onChecklistSatisfied()`**: Auto-completes the `CHECKLIST` task whose `checklist_code` is declared in `process_step_definition.metadata_json` for the current phase. No catch-all fallback — an unmatched code is a soft no-op, never a wrong-task completion.
- **`forwardToPhase()`**: Resolves live facts via `FactResolver`, delegates phase transitions to `TaskWorkflowEngine.transitionPhase()`, and reads terminal status from `workflow_states.is_terminal` via `ConfigCacheService.getTerminalStates()`.

### D. Milestone Hook Registry (dependency inversion)
Core's `ManualMilestoneService` must not import domain services. Domain modules register a `WorkflowMilestoneHook` (`src/core/workflow/interfaces/IWorkflowMilestoneHook.ts`) at the composition boundary (milestone API routes); core looks it up by `entity_type` and invokes it without knowing the implementing module. Milestone definitions/dependencies come exclusively from `milestone_definition` + `milestone_dependency` (seeded by `prisma/seed/milestone_definition.seed.ts`) — there is **no static fallback**: an unseeded milestone type is refused (fail-closed).

---

## 3. Polymorphic Timeline & Snapshot Architecture

### A. TimelineService ([TimelineService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/TimelineService.ts))
Projects all workflow events into a single, ordered audit feed (`public.timeline_event`):
- Event Categories: `WORKFLOW`, `TASK`, `CHECKLIST`, `MILESTONE`, `DOCUMENT`, `SIGNATURE`.
- Captures `actorUserId`, `actorRole`, `fromPhase`, `toPhase`, `taskId`, `documentId`, `message`, and `metadataJson`.

### B. WorkflowSnapshotQueryService ([WorkflowSnapshotQueryService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/WorkflowSnapshotQueryService.ts))
Serves UI components with a complete operational snapshot:
- `currentState`: Current phase code, label, step order, and terminal status.
- `currentAssignment`: Assigned role and user with classified `pendingActions`.
- `assignments`: Current assignment nodes with completed and pending actions.
- `availableTransitions`: Forward transition options when all blocking tasks are resolved.
- `currentUserCapabilities`: `canPerformTransition`, `canSignPendingDocument`, `canRecordMilestone`.

---

## 4. API Endpoints

### A. Generic Workflow Transition (`POST /api/workflow/transition`)
- **Route**: [`src/app/api/workflow/transition/route.ts`](file:///d:/coalrrnextjs/src/app/api/workflow/transition/route.ts)
- **Request Body**:
  ```json
  {
    "moduleCode": "LAND_SCHEDULE",
    "entityType": "acq_land_schedule",
    "entityId": "prop-123",
    "transition": "forward",
    "comments": "All phase tasks satisfied",
    "target_user_id": "101"
  }
  ```
- **Execution**:
  1. Validates payload using Zod `WorkflowTransitionSchema`.
  2. Authorizes user via `authorizeModuleApi(MODULE_CODES.LAND_SCHEDULE, 'land_schedule.edit')`.
  3. Maps transition `'forward'` to next macro-phase (`CBA_SECTION_4`, `CBA_SECTION_7`, etc.).
  4. Calls `landAcqWorkflowService.forwardToPhase()`.

### B. Snapshot Query (`GET /api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]`)
- **Route**: [`src/app/api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/route.ts`](file:///d:/coalrrnextjs/src/app/api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/route.ts)
- Returns complete `WorkflowSnapshot` payload for rendering sidebars and command centers.

---

## 5. UI Integration & Reusable Components

### A. `<ProposalWorkflowSidebarSection />`
Renders workflow status, phase progression badge, actionable pending tasks, and the Forward button.

### B. `<WorkflowTimelineFeed />` ([WorkflowTimelineFeed.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/WorkflowTimelineFeed.tsx))
Renders unified, real-time chronological audit feed items with status badges and actor profiles.

---

## 6. Key Files Matrix

| Component | Path | Description |
| :--- | :--- | :--- |
| **Task Engine** | [TaskWorkflowEngine.ts](file:///d:/coalrrnextjs/src/core/workflow/TaskWorkflowEngine.ts) | Task and Phase orchestrator |
| **Land Acq Workflow Service** | [LandAcqWorkflowService.ts](file:///d:/coalrrnextjs/src/modules/land-acquisition/services/LandAcqWorkflowService.ts) | Land Acquisition domain adapter |
| **Process Instance Service** | [ProcessInstanceService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/ProcessInstanceService.ts) | Polymorphic `process_instance` manager |
| **Timeline Service** | [TimelineService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/TimelineService.ts) | Stream audit feed recorder |
| **Snapshot Query Service** | [WorkflowSnapshotQueryService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/WorkflowSnapshotQueryService.ts) | UI snapshot and task classifier |
| **Transition API Route** | [route.ts](file:///d:/coalrrnextjs/src/app/api/workflow/transition/route.ts) | Zod-validated transition endpoint |
| **Timeline UI Feed** | [WorkflowTimelineFeed.tsx](file:///d:/coalrrnextjs/src/shared/components/coalrr/WorkflowTimelineFeed.tsx) | Chronological timeline UI feed |
