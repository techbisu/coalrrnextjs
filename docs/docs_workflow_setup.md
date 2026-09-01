# Task-Driven Workflow Engine Setup Guide

> [!IMPORTANT]
> **Read AGENTS.md before touching anything.**
> Key rules that apply here:
> - Never hardcode module codes or entity types as raw strings — always use `MODULE_CODES.X` and `CHECKABLE_ENTITY_TYPES.X` from [`module-codes.config.ts`](file:///d:/coalrrnextjs/src/core/config/module-codes.config.ts).
> - Adding a new module requires updating `module-codes.config.ts` FIRST.
> - Database setup requires dual-registration: DB seeding + TypeScript constants.
> - SQL delivery preference: generate clean raw SQL scripts for manual review, do NOT auto-run `prisma migrate dev` unless explicitly requested.
> - After any DB schema/pull change, run `npx prisma db pull && npx prisma generate`.

---

## How the Task-Driven Workflow Engine Works

The **Task-Driven Workflow Engine** ([`TaskWorkflowEngine.ts`](file:///d:/coalrrnextjs/src/core/workflow/TaskWorkflowEngine.ts)) orchestrates macro-phases (e.g. `INITIATION`, `SECTION_4`, `SECTION_7`, `SECTION_9`, `SECTION_11`), driven by step definitions and runtime tasks stored in PostgreSQL:

```
process_definition       → Process template (process_code, module_code, name)
process_instance         → Active polymorphic process instance (entity_type, entity_id, current_phase, status)
process_step_group       → Macro-phase group definitions (group_code, process_code, is_active)
process_step_definition   → Task templates per phase (step_label, task_type, required_role, is_mandatory, show_if, step_order)
workflow_task            → Live runtime tasks assigned to users/roles (process_instance_id, phase_code, status, is_blocking)
timeline_event           → Unified immutable audit feed (process_instance_id, event_type, from_phase, to_phase, actor_user_id)
```

### Engine Execution Pipeline:
1. **Initial Spawning (`spawnPhaseTasks`)**: When an entity enters a macro-phase, the engine reads `process_step_group` $\rightarrow$ `process_step_definition` templates, evaluates `show_if` rules against live `FactResolver` facts, and bulk-inserts `workflow_task` rows.
2. **Task Completion (`completeTask`)**: When a user completes a task or a domain event fires (e.g., plot added, checklist satisfied), the engine marks the `workflow_task` as `COMPLETED` and records a `TASK_COMPLETED` event in `timeline_event`.
3. **Phase Advancement (`transitionPhase`)**: Before advancing `current_phase` on `process_instance`, the engine checks that zero blocking tasks (`is_blocking: true`, `status: 'PENDING'`) remain. Once cleared, it advances `current_phase`, logs a `PHASE_TRANSITION` event, and automatically spawns tasks for the new phase.

---

## Step 0 — Register Module Code & Entity Type (Mandatory First Step)

Before writing any DB inserts or services, add the new module code and entity type to [`src/core/config/module-codes.config.ts`](file:///d:/coalrrnextjs/src/core/config/module-codes.config.ts):

```ts
// src/core/config/module-codes.config.ts

export const MODULE_CODES = {
  LAND_SCHEDULE: 'LAND_SCHEDULE',
  COMPENSATION_PAYROLL: 'COMPENSATION_PAYROLL',
  EMPLOYMENT_APP: 'EMPLOYMENT_APP',
  FORM_I_CLAIM: 'FORM_I_CLAIM',
  // ✅ ADD YOUR NEW MODULE HERE FIRST
  FOREST_CLEARANCE: 'FOREST_CLEARANCE',
} as const

export const CHECKABLE_ENTITY_TYPES = {
  ACQ_LAND_SCHEDULE: 'acq_land_schedule',
  COMPENSATION_PAYROLL: 'compensation_payroll',
  EMPLOYMENT_APPLICATION: 'employment_application',
  FORM_I_CLAIM: 'form_i_claim',
  // ✅ ADD THE ENTITY TYPE FOR POLYMORPHIC TABLES
  FOREST_CLEARANCE: 'forest_clearance',
} as const

// Add normalization mapping inside normalizeModuleCode():
if (upper === 'FOREST_CLEARANCE') return MODULE_CODES.FOREST_CLEARANCE;
```

> [!CAUTION]
> Never write `'FOREST_CLEARANCE'` or `'forest_clearance'` as raw string literals anywhere in your services, API routes, or components.
> Always import `MODULE_CODES.FOREST_CLEARANCE` and `CHECKABLE_ENTITY_TYPES.FOREST_CLEARANCE`.

---

## Step 1 — Register `process_definition` Row

**Table:** `public.process_definition`

```sql
-- Step 1: Register process definition
INSERT INTO public.process_definition
  (id, process_code, module_code, name, version, status, is_active, entry_by, entry_ts, updt_ts)
VALUES
  (gen_random_uuid(),
   'FOREST_CLEARANCE',           -- process_code (must match MODULE_CODES.FOREST_CLEARANCE)
   'FOREST_CLEARANCE',           -- module_code
   'Forest Clearance Application Process',
   1,
   'ACTIVE',
   true,
   'system',
   NOW(),
   NOW());
```

---

## Step 2 — Define Macro-Phase Groups (`process_step_group`)

**Table:** `public.process_step_group`

```sql
-- Step 2: Insert macro-phase groups
INSERT INTO public.process_step_group
  (id, process_code, group_code, group_label, group_order, is_active, entry_by, entry_ts, updt_ts)
VALUES
  (gen_random_uuid(), 'FOREST_CLEARANCE', 'INITIATION',    'Phase 1: Application Preparation', 1, true, 'system', NOW(), NOW()),
  (gen_random_uuid(), 'FOREST_CLEARANCE', 'DFO_REVIEW',    'Phase 2: DFO Review & Vetting',    2, true, 'system', NOW(), NOW()),
  (gen_random_uuid(), 'FOREST_CLEARANCE', 'PCCF_REVIEW',   'Phase 3: PCCF Final Clearance',    3, true, 'system', NOW(), NOW());
```

---

## Step 3 — Define Phase Task Templates (`process_step_definition`)

**Table:** `public.process_step_definition`

| Column | Type | Description |
|---|---|---|
| `process_step_group_id` | `UUID` | Foreign key referencing `process_step_group.id` |
| `step_code` | `VARCHAR(60)` | Unique step code within the process |
| `step_label` | `VARCHAR(120)` | Task label displayed in Action Center and Timeline |
| `task_type` | `VARCHAR(30)` | `SIGNATURE`, `CHECKLIST`, `MILESTONE`, `REVIEW`, `DATA_ENTRY` |
| `required_role` | `VARCHAR(60)` | Role assigned to perform this task (e.g. `unit_office`, `dfo_officer`) |
| `is_mandatory` | `BOOLEAN` | `true` = blocking task (blocks phase advancement until `COMPLETED`) |
| `step_order` | `INT` | Task display order within the phase group |
| `show_if` | `JSONB` | Optional condition evaluated against `FactResolver` facts |

```sql
-- Step 3: Insert step definitions for Phase 1 (INITIATION)
INSERT INTO public.process_step_definition
  (id, process_step_group_id, step_code, step_label, task_type, required_role, is_mandatory, step_order, show_if, metadata_json, entry_by, entry_ts, updt_ts)
SELECT
  gen_random_uuid(),
  g.id,
  'PREPARE_DOCS',
  'Upload Mandatory Forest Map & Survey Documents',
  'CHECKLIST',
  'unit_office',
  true, -- blocking task
  1,
  '{"has_wildlife_sanctuary": false}'::jsonb, -- show_if rule
  '{"checklist_code": "FOREST_DOCS"}'::jsonb,
  'system', NOW(), NOW()
FROM public.process_step_group g
WHERE g.process_code = 'FOREST_CLEARANCE' AND g.group_code = 'INITIATION';
```

---

## Step 4 — Create Module Domain Workflow Service

Create a dedicated service in your domain module connecting domain events to [`TaskWorkflowEngine`](file:///d:/coalrrnextjs/src/core/workflow/TaskWorkflowEngine.ts):

```ts
// src/modules/forest-clearance/services/ForestClearanceWorkflowService.ts

import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { taskWorkflowEngine } from '@/core/workflow/TaskWorkflowEngine'
import { processInstanceService } from '@/core/workflow/services/ProcessInstanceService'

export class ForestClearanceWorkflowService {
  /**
   * Initializes workflow when application is submitted.
   */
  async initWorkflow(applicationId: string, createdByUserId: number): Promise<Result<any>> {
    const instanceResult = await processInstanceService.getOrCreateInstance(
      CHECKABLE_ENTITY_TYPES.FOREST_CLEARANCE,
      applicationId,
      MODULE_CODES.FOREST_CLEARANCE,
      'INITIATION',
      String(createdByUserId)
    );
    if (!instanceResult.isSuccess) return Fail(instanceResult.error as string);

    return taskWorkflowEngine.spawnPhaseTasks(
      MODULE_CODES.FOREST_CLEARANCE,
      instanceResult.value.id,
      'INITIATION',
      [createdByUserId]
    );
  }

  /**
   * Forwards application to the next phase after asserting blocking gate is clear.
   */
  async forwardPhase(
    applicationId: string,
    targetPhase: string,
    actorUserId: number,
    actorRole: string,
    justification?: string
  ): Promise<Result<any>> {
    const instance = await db.process_instance.findFirst({
      where: {
        entity_type: CHECKABLE_ENTITY_TYPES.FOREST_CLEARANCE,
        entity_id: applicationId,
        status: 'ACTIVE',
      },
    });
    if (!instance) return Fail('No active process instance found');

    return taskWorkflowEngine.transitionPhase({
      instanceId: instance.id,
      targetPhase,
      actorUserId,
      actorRole,
      justification,
    });
  }
}

export const forestClearanceWorkflowService = new ForestClearanceWorkflowService();
```

---

## Step 5 — API Endpoint Integration

The generic transition route [`/api/workflow/transition`](file:///d:/coalrrnextjs/src/app/api/workflow/transition/route.ts) dispatches transitions using normalized module codes:

```ts
// src/app/api/workflow/transition/route.ts

if (normalizedModule === MODULE_CODES.FOREST_CLEARANCE) {
  const result = await forestClearanceWorkflowService.forwardPhase(
    entityId,
    targetPhase,
    Number(userId),
    userRole,
    comments
  );
  if (!result.isSuccess) return badRequest(result.error as string);
  return ok({ success: true, message: 'Workflow advanced successfully', toState: targetPhase });
}
```

---

## Step 6 — UI Component Integration

Render workflow status, active tasks, and chronological timeline feeds using standard shared components:

```tsx
import { WorkflowTimelineFeed } from '@/shared/components/coalrr/WorkflowTimelineFeed'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

<WorkflowTimelineFeed
  moduleCode={MODULE_CODES.FOREST_CLEARANCE}
  entityType={CHECKABLE_ENTITY_TYPES.FOREST_CLEARANCE}
  entityId={applicationId}
  userRole={userRole}
/>
```

---

## Verification Checklist

After setup:

- [ ] `MODULE_CODES` and `CHECKABLE_ENTITY_TYPES` updated in `module-codes.config.ts`.
- [ ] `process_definition` row inserted with matching `process_code` and `module_code`.
- [ ] Macro-phase groups inserted in `process_step_group`.
- [ ] Step definitions inserted in `process_step_definition` with correct `task_type`, `required_role`, and `is_mandatory` flags.
- [ ] Domain workflow service created and delegating to `taskWorkflowEngine`.
- [ ] Verified via `npx tsc --noEmit` with 0 compilation errors.
