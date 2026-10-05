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

## How the Task-Driven Workflow Engine Works (2-Level Hierarchical Model)

The **Task-Driven Workflow Engine** ([`TaskWorkflowEngine.ts`](file:///d:/coalrrnextjs/src/core/workflow/TaskWorkflowEngine.ts)) coordinates statutory state machines with desk-level operational tasks via a **2-Level Hierarchical State/Phase Architecture**:

1. **Macro Level (`public.workflow_states`)**: Tracks statutory progress via `acquisition.acq_proposal.overall_status` (widened to `VARCHAR(50)` in M59). There are 101 canonical states in the database across 9 state machines.
2. **Micro Level (`public.process_step_group`)**: Operational step groups anchored via foreign key `workflow_state_code` to `workflow_states.state_code` ($N \text{ groups} : 1 \text{ state}$).
3. **Dual Progression**: `TaskWorkflowEngine` advances `current_phase` across micro step groups. It advances macro `overall_status` only upon last-group exhaustion for the given state.
4. **Dual Authority Model**: FSM state transitions strictly require statutory `required_permission` from `public.workflow_transitions` (e.g. `proposal.submit`, `proposal.approve`, `proposal.escalate`, `payroll.forward`). Step-group hops require desk-tier role permissions and zero pending blocking tasks (`is_blocking: true`).

```
process_definition       → Process template (process_code, module_code, name, config_json)
process_instance         → Active polymorphic process instance (entity_type, entity_id, current_phase, status)
process_step_group       → Operational step groups (group_code, process_code, workflow_state_code FK, is_active)
process_step_definition  → Task templates per group (step_label, task_type, required_role, is_mandatory, show_if, step_order)
workflow_task            → Live runtime tasks assigned to users/roles (process_instance_id, phase_code, status, is_blocking)
timeline_event           → Unified immutable audit feed (process_instance_id, event_type, from_phase, to_phase, actor_user_id)
```

### Engine Execution Pipeline:
1. **Initial Spawning (`spawnPhaseTasks`)**: When an entity enters an operational phase, the engine reads `process_step_group` $\rightarrow$ `process_step_definition` templates, evaluates `show_if` rules against live `FactResolver` facts using AST grammar (`{ op, field, value }`), and bulk-inserts `workflow_task` rows.
2. **Task Completion (`completeTask`)**: When a user completes a task or a domain event fires (e.g., plot added, checklist satisfied), the engine marks the `workflow_task` as `COMPLETED` and records a `TASK_COMPLETED` event in `timeline_event`.
3. **Phase Advancement (`transitionPhase`)**: Before advancing `current_phase` on `process_instance`, the engine checks that zero blocking tasks (`is_blocking: true`, `status: 'PENDING'`) remain. Once cleared, it advances `current_phase`, logs a `PHASE_TRANSITION` event, and automatically spawns tasks for the new phase. If the exhausted group is the final group for the current macro state, it advances `overall_status`.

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

## Step 2 — Define Operational Phase Groups (`process_step_group`)

**Table:** `public.process_step_group`

Every operational step group must anchor to a valid macro FSM state via `workflow_state_code` (referencing `public.workflow_states.state_code`):

```sql
-- Step 2: Insert operational phase groups anchored to macro FSM states
INSERT INTO public.process_step_group
  (id, process_code, group_code, group_label, group_order, is_active, workflow_state_code, entry_by, entry_ts, updt_ts)
VALUES
  (gen_random_uuid(), 'FOREST_CLEARANCE', 'INITIATION',    'Phase 1: Application Preparation', 1, true, 'Drafting',      'system', NOW(), NOW()),
  (gen_random_uuid(), 'FOREST_CLEARANCE', 'DFO_REVIEW',    'Phase 2: DFO Review & Vetting',    2, true, 'DfoReviewing',  'system', NOW(), NOW()),
  (gen_random_uuid(), 'FOREST_CLEARANCE', 'PCCF_REVIEW',   'Phase 3: PCCF Final Clearance',    3, true, 'PccfReviewing', 'system', NOW(), NOW());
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

## Land Acquisition Workflow — All 3 Modes

The `LAND_SCHEDULE` process definition supports three acquisition modes, each with its own phase groups and step definitions. All phases share the same `process_code = 'LAND_SCHEDULE'` but use different `group_code` values.

### Canonical Role Names

> [!IMPORTANT]
> The `required_role` in step definitions MUST exactly match the `name` column in the `role` table. No alias maps or fuzzy matching in the snapshot/sign routes — only exact normalized match.

| DB `role.name` | Step `required_role` | User Example |
|---|---|---|
| `Land Clerk` | `Land Clerk` | Land Clerk (landclerk@coalrr.gov.in) |
| `Unit Surveyor` | `Unit Surveyor` | Biswajit Nandi (unit@coalrr.gov.in) |
| `Colliery Manager` | `Colliery Manager` | Colliery Manager (manager@coalrr.gov.in) |
| `Project Agent` | `Project Agent` | Project Agent (agent@coalrr.gov.in) |
| `Area Land Officer` | `Area Land Officer` | Area Land Officer (area@coalrr.gov.in) |
| `Area General Manager` | `Area General Manager` | Area General Manager (areagm@coalrr.gov.in) |
| `Area Land Cell Member` | `Area Land Cell Member` | Area Land Cell Member (landcell@coalrr.gov.in) |
| `GM Planning` | `GM Planning` | GM Planning (gm.planning@coalrr.gov.in) |
| `GM Safety` | `GM Safety` | GM Safety (gm.safety@coalrr.gov.in) |
| `GM Finance` | `GM Finance` | GM Finance (gm.finance@coalrr.gov.in) |
| `GM LRE` | `GM LRE` | GM LRE (gm.lre@coalrr.gov.in) |

### Phase Routing

Phase transitions use `process_step_group.required_for_transition` column. The transition route looks up the current phase's group and reads the next phase from this column.

```
DB-driven routing:
  current_phase → lookup process_step_group → read required_for_transition → next_phase
```

### Phase Groups by Acquisition Mode

#### CBA (A&D) Act — `acq_mode_id = 1`

```
CBA_PREPARATION → CBA_UNIT_VERIFICATION → CBA_CROSS_COLLIERY → CBA_AREA_VERIFICATION
→ CBA_HQ_VERIFICATION → CBA_BOARD_ESCALATION → CBA_FINAL_APPROVAL
→ AdministrativeApproved → Section4Unit → Section4Area → Section4Hq
→ Section7Unit → Section7Area → Section7Hq
→ Section9Unit → Section9Area → Section9Hq
→ Section11Unit → Section11Area → Section11Hq
→ FinalApproved
```

| Phase | Steps | Roles |
|-------|-------|-------|
| `CBA_PREPARATION` | 6 | Land Clerk |
| `CBA_UNIT_VERIFICATION` | 6 | Colliery Manager, Project Agent, Area Land Officer, Area General Manager |
| `CBA_CROSS_COLLIERY` | 6 | Adjacent colliery signatories |
| `CBA_AREA_VERIFICATION` | 2 | Area Land Cell Member, Area General Manager |
| `CBA_HQ_VERIFICATION` | 4 | GM Planning, Safety, Finance, LRE |
| `CBA_BOARD_ESCALATION` | 2 | GM LRE, CMD |
| `CBA_FINAL_APPROVAL` | 3 | CMD, Area GM, GM LRE |

#### Direct Purchase — `acq_mode_id = 6` (`LAND_SCHEDULE_DP`, 19 States)

Post-sanction divergence: Direct Purchase replaces CBA gazette notifications with private negotiation, deed execution, compensation, and mutation:

```
DP_PREPARATION (Drafting) → DP_AREA_REVIEW (AreaVetting) → DP_HQ_REVIEW (HqVetting)
→ DP_CMD_APPROVAL (CmdSanctionPending) → AdministrativeApproval
→ DP_DOCKET_ISSUED (DocketIssued)
→ DP_NEGOTIATION (NegotiationInProgress)
→ DP_RATE_FINALIZATION (RateFinalized)
→ DP_DEED_EXECUTION (DeedExecutionPending)
→ DP_COMPENSATION (CompensationPending)
→ DP_MUTATION (MutationPending)
→ Published / Rejected (Terminal)
```

| Phase | Steps | Roles | FSM State Anchor |
|-------|-------|-------|------------------|
| `DP_PREPARATION` | 6 | Land Clerk (4), Unit Surveyor (2) | `Drafting` |
| `DP_AREA_REVIEW` | 2 | Area Land Cell Member, Area General Manager | `AreaVetting` |
| `DP_HQ_REVIEW` | 4 | GM Planning, Safety, Finance, LRE | `HqVetting` |
| `DP_CMD_APPROVAL` | 1 | GM LRE | `CmdSanctionPending` |
| `DP_DOCKET_ISSUED` | 1 | Land Clerk | `DocketIssued` |
| `DP_NEGOTIATION` | 1 | Area Land Officer | `NegotiationInProgress` |
| `DP_RATE_FINALIZATION` | 1 | Area General Manager | `RateFinalized` |
| `DP_DEED_EXECUTION` | 1 | Land Clerk | `DeedExecutionPending` |
| `DP_COMPENSATION` | 1 | Area Finance Manager | `CompensationPending` |
| `DP_MUTATION` | 1 | Revenue Clerk | `MutationPending` |

#### RFCTLARR Act — `acq_mode_id = 2` (`LAND_SCHEDULE_RFCTLARR`, 17 States)

Post-sanction divergence: RFCTLARR replaces CBA gazette notifications with State LA application, cost deposit, Section 19 declaration, and mutation:

```
RFCTLARR_PREPARATION (Drafting) → RFCTLARR_AREA_REVIEW (AreaVetting) → RFCTLARR_HQ_REVIEW (HqVetting)
→ RFCTLARR_CMD_APPROVAL (CmdSanctionPending) → AdministrativeApproval
→ RFCTLARR_STATE_LA_APP (StateLaApplicationPending)
→ RFCTLARR_COST_DEPOSIT (CostDepositPending)
→ RFCTLARR_SEC19_NOTIFICATION (Sec19Pending - FORK)
→ Sec19Published
→ RFCTLARR_MUTATION (MutationPending)
→ Published / Rejected (Terminal)
```

| Phase | Steps | Roles | FSM State Anchor |
|-------|-------|-------|------------------|
| `RFCTLARR_PREPARATION` | 6 | Land Clerk (4), Unit Surveyor (2) | `Drafting` |
| `RFCTLARR_AREA_REVIEW` | 2 | Area Land Cell Member, Area General Manager | `AreaVetting` |
| `RFCTLARR_HQ_REVIEW` | 4 | GM Planning, Safety, Finance, LRE | `HqVetting` |
| `RFCTLARR_CMD_APPROVAL` | 1 | GM LRE | `CmdSanctionPending` |
| `RFCTLARR_STATE_LA_APP` | 1 | Land Clerk | `StateLaApplicationPending` |
| `RFCTLARR_COST_DEPOSIT` | 1 | Area Finance Manager | `CostDepositPending` |
| `RFCTLARR_SEC19_NOTIFICATION` | 1 | Area Land Officer | `Sec19Pending` |
| `RFCTLARR_MUTATION` | 1 | Revenue Clerk | `MutationPending` |

### Step Definitions — DP_PREPARATION Example

| Order | Step Key | Label | Type | Role | Metadata |
|-------|----------|-------|------|------|----------|
| 1 | `DP_ADD_PLOT_SCHEDULE` | Add Plot Schedule | DATA_ENTRY | Land Clerk | `{action_code: "PLOT_ADDED"}` |
| 2 | `DP_SUBMIT_CL1_2_CHECKLIST` | Complete DP Checklist (CL-1.2) | CHECKLIST | Land Clerk | `{checklist_code: "CL_1_2"}` |
| 3 | `DP_SIGN_FORM_XVI` | Generate & Sign Form-XVI | SIGNATURE | Unit Surveyor | `{template_code: "FORM_XVI"}` |
| 4 | `DP_SIGN_FORM_VII` | Generate & Sign Form-VII | SIGNATURE | Land Clerk | `{template_code: "FORM_VII"}` |
| 5 | `DP_SUBMIT_COST_CALC` | Submit Estimated Cost Calculation | DATA_ENTRY | Land Clerk | `{action_code: "COST_CALC_SUBMITTED"}` |
| 6 | `DP_SELECT_ADJACENT_MINES` | Select Adjacent Mines | DATA_ENTRY | Land Clerk | `{action_code: "ADJACENT_MINES_SELECTED"}` |

### Signature Rules (`document_template_signature`)

In accordance with BR-26 (Invariant 5) and Migration M59, `document_template_signature.workflow_state` references canonical FSM `workflow_states.state_code` rather than operational step group codes:

| Form | Canonical `workflow_state` | Permissions |
|------|---------------------------|-------------|
| FORM_VII | `Drafting` | `form_vii.sign.purchasing_land_clerk`, `form_vii.sign.purchasing_survey_officer` |
| FORM_VII | `UnitSubmitted` | `form_vii.sign.purchasing_project_manager`, `.purchasing_project_agent`, `.purchasing_area_land_officer`, `.purchasing_area_gm` |
| FORM_VII | `CrossCollieryVerification` | `form_vii.sign.adjacent_*` (6 roles) |
| FORM_XVI | `Drafting` | `form_xvi.sign.surveyor` |
| FORM_XXII | `AreaVetting` | `form_xxii.sign.area_land_cell_member`, `form_xxii.sign.area_gm` |

### Statutory Transition Permissions (`workflow_transitions.required_permission`)

All 116 transitions in `public.workflow_transitions` carry non-null `required_permission` constraints. Advancing macro FSM states strictly requires statutory user authority:
- `proposal.submit` / `proposal.approve` / `proposal.escalate` / `proposal.return` / `proposal.reject`
- `payroll.forward` / `payroll.return` / `payroll.reject`
- Newly seeded core permissions (with `guard_name = 'web'`):
  - `claim.certify`: Certify plot eligibility and boundaries in Form-I claims
  - `claim.legal_scrutiny`: Legal scrutiny and vetting on claims
  - `org.manage`: Organizational structure and colliery hierarchy management
  - `user.manage`: User administration, roles, and credential governance

### Checklist Requirements

| Code | Mode | Items | Description |
|------|------|-------|-------------|
| `CL_1_2` | Direct Purchase | 23 | DP checklist per SOP CL-1.2 |
| `CL_1_3` | RFCTLARR | 19 | RFCTLARR checklist per SOP CL-1.3 |

### Guided Forwarding (Snapshot Service)

The `WorkflowSnapshotQueryService` computes `nextSuggestedRecipient` from remaining WAITING_ON_ASSIGNEE tasks:

```ts
const nextSuggestedRecipient = {
  role: 'Colliery Manager',  // role of next signatory
  reason: 'Colliery Manager Review & Sign Form-VII',  // task label
  count: 2,  // remaining tasks
};
```

The UI pre-selects this role in the "Forward for Next Signature" dialog.

### Snapshot Snapshot

The snapshot response includes:

```ts
{
  context: { moduleCode, entityType, entityId },
  currentState: { stateCode, label, color },
  currentAssignment: { assignedRole, assignedUser, pendingActions },
  assignments: [...],
  availableTransitions: [...],
  nextSuggestedRecipient: { role, reason, count } | null,
  pendingWorkSummary: { actionableByMeCount, waitingOnOthersCount, completedCount },
  currentUserCapabilities: { canPerformTransition, activeRole },
}
```

---

## Verification Checklist

After setup:

- [ ] `MODULE_CODES` and `CHECKABLE_ENTITY_TYPES` updated in `module-codes.config.ts`.
- [ ] `process_definition` row inserted with matching `process_code` and `module_code`.
- [ ] Macro-phase groups inserted in `process_step_group` with correct `required_for_transition`.
- [ ] Step definitions inserted in `process_step_definition` with correct `task_type`, `required_role` (must match DB `role.name` exactly), and `is_mandatory` flags.
- [ ] `document_template_signature` rules inserted for all form types at each stage.
- [ ] Checklist items seeded in `checklist_requirement_rule` with correct `chk_code` matching `metadata_json.checklist_code` in step definitions.
- [ ] Milestone codes in step definitions `metadata_json.milestone_code` match `milestone_definition.milestone_code` exactly.
- [ ] Domain workflow service created and delegating to `taskWorkflowEngine`.
- [ ] Verified via `npx tsc --noEmit` with 0 compilation errors.
