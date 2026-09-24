# Generic Process Platform Documentation

## 1. Summary & Purpose
The **Generic Process Platform** is a module-independent workflow, task, milestone, checklist, document, and timeline orchestration system. It decouples business process logic from domain modules (e.g. Land Acquisition, Compensation, Rehabilitation, Mutation), allowing any module to configure process definitions, macro-phases, statutory milestones, and task workflows without modifying core platform code.

---

## 2. End-to-End Data Flow

$$\text{Domain Entity} \longrightarrow \text{ProcessInstanceService} \longrightarrow \text{TaskWorkflowEngine} \longrightarrow \text{TimelineService} \longrightarrow \text{WorkflowSnapshotQueryService} \longrightarrow \text{UI Action Center / Sidebar}$$

1. **Entity Initiation**: When a proposal or claim is created, the module calls `processInstanceService.getOrCreateInstance(entityType, entityId, processCode, initialPhase)` to register the process instance.
2. **Phase Task Spawning**: `TaskWorkflowEngine.spawnPhaseTasks()` reads step definition templates (`process_step_definition`), evaluates `show_if` rules against live `FactResolver` facts, and bulk-inserts task records into `workflow_task`.
3. **Task Completion**: When user completes a task or domain event fires (`PLOT_ADDED`, `CHECKLIST_SATISFIED`), `TaskWorkflowEngine.completeTask()` marks the task `COMPLETED` and records a `TASK_COMPLETED` event in `timeline_event`.
4. **Phase Transition Gate**: Before advancing to the next macro-phase (`CBA_SECTION_4`, `CBA_SECTION_7`, etc.), `TaskWorkflowEngine.transitionPhase()` asserts zero pending blocking tasks (`is_blocking: true`). On success, it updates `current_phase` and spawns the next phase's mandatory tasks.
5. **Unified Timeline Projection**: Every transition, milestone, checklist update, and signature writes a `timeline_event` record via `TimelineService.recordEvent()`.
6. **UI Rendering**: `WorkflowSnapshotQueryService` evaluates active tasks and assignments to serve UI components (`<ProposalWorkflowSidebarSection />`, `<WorkflowTimelineFeed />`) with role-filtered action buttons and chronological audit streams.

---

## 3. Key Files Touched & Created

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

## 4. Dependencies & Packages Used

- **`@tanstack/react-query`**: Manages client-side server state, caching, and auto-refreshes for timeline and checklist data.
- **`lucide-react`**: Provides standard icons for phases, tasks, attachments, and actions.
- **`zod`**: Enforces strict schema validation for transition payloads and input schemas.
- **`prisma`**: Database ORM used inside repositories and platform service classes.
