# Developer Guide: How to Add a New Workflow State, Checklist Rule, and Milestone

This guide provides a step-by-step walkthrough for extending COALRR modules (such as Land Acquisition Proposals, Compensation Payroll, Employment Apps) with new **Workflow States**, **Checklist Rules**, and **Statutory Milestones** while strictly obeying all **`AGENTS.md`** rules and architectural guidelines.

---

## 📋 Table of Contents
1. [Core Architectural Rules (`AGENTS.md`)](#1-core-architectural-rules-agentsmd)
2. [Part 1: How to Add a New Workflow State & Transition Rules](#part-1-how-to-add-a-new-workflow-state--transition-rules)
3. [Part 2: How to Add a New Checklist Requirement Rule (Mode-Wise)](#part-2-how-to-add-a-new-checklist-requirement-rule-mode-wise)
4. [Part 3: How to Add a New Statutory Milestone & Prerequisite Rules](#part-3-how-to-add-a-new-statutory-milestone--prerequisite-rules)
5. [Part 4: Adding i18n Translation Keys](#part-4-adding-i18n-translation-keys)
6. [Part 5: Writing Vitest Unit Tests](#part-5-writing-vitest-unit-tests)

---

## 1. Core Architectural Rules (`AGENTS.md`)

Before writing any code or database scripts, verify compliance with these mandatory rules:

1. **No Raw String Aliases**:
   - ALL module codes and checkable entity types MUST import exported constants from `src/core/config/module-codes.config.ts`:
     ```ts
     import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, ACQ_LAND_SCHEDULE } from '@/core/config/module-codes.config'
     ```
   - Raw strings like `'land_schedule'`, `'acq_proposal'`, `'proposal'` are **STRICTLY FORBIDDEN** inline.

2. **SQL Delivery Preference**:
   - Generate raw SQL (`INSERT`, `ALTER TABLE`) for manual review and execution by the database administrator — do NOT auto-run `prisma migrate dev` unless explicitly directed.
   - After manual SQL execution, run `npx prisma db pull && npx prisma generate` to sync `schema.prisma`.

3. **Single Source of Truth Validation**:
   - Every input payload must be validated using a Zod schema in `src/shared/schemas/` before hitting UseCases or services.

4. **Module-Wise Config Files**:
   - Configurable limits, thresholds, and milestone graph rules MUST live in typed config files under `src/core/config/` (e.g. `milestone.config.ts`).

---

## Part 1: How to Add a New Workflow State & Transition Rules (2-Level Model)

Under COALRR's 2-Level Hierarchical Architecture, adding a statutory state requires two database registrations:
1. The macro statutory state in `public.workflow_states` and its FSM transitions in `public.workflow_transitions`.
2. The operational micro step group in `public.process_step_group` anchored via `workflow_state_code`.

### Step 1.1: Register the State in `public.workflow_states` SQL

Insert the state record into PostgreSQL `public.workflow_states`:

```sql
-- Insert new workflow state into authoritative catalogue
INSERT INTO public.workflow_states (
  state_id,
  workflow_code,
  state_code,
  label,
  description,
  color,
  icon,
  step_order,
  is_terminal,
  is_active,
  entry_by,
  entry_ts,
  updt_ts
) VALUES (
  gen_random_uuid(),
  'LAND_SCHEDULE_CBA',                      -- Canonical machine code
  'LegalVetting',                           -- State Code (matches acq_proposal.overall_status)
  'Legal Vetting & Title Verification',     -- UI Display Label
  'Routed to HQ Legal Cell for Title Search clearance',
  'amber',                                  -- UI Badge Color
  'Scale',                                  -- Lucide Icon
  45,                                       -- State Step Order
  false,                                    -- Is Terminal State?
  true,                                     -- Is Active
  'system-seed',
  NOW(),
  NOW()
) ON CONFLICT (workflow_code, state_code) DO UPDATE SET
  label = EXCLUDED.label,
  description = EXCLUDED.description;
```

---

### Step 1.2: Anchor Operational Phase Group (`public.process_step_group`)

Every state in `workflow_states` must anchor one or more operational step groups via `workflow_state_code` ($N \text{ groups} : 1 \text{ state}$):

```sql
-- Insert operational step group anchored to the macro state
INSERT INTO public.process_step_group (
  id,
  process_code,
  group_code,
  group_label,
  required_for_transition,
  display_order,
  is_active,
  workflow_state_code,
  entry_by,
  entry_ts,
  updt_ts
) VALUES (
  gen_random_uuid(),
  'LAND_SCHEDULE',
  'CBA_LEGAL_VETTING',
  'Legal Vetting Phase',
  'HqParallelVetting',
  45,
  true,
  'LegalVetting',                           -- Anchors to public.workflow_states.state_code
  'system-seed',
  NOW(),
  NOW()
);
```

---

### Step 1.3: Define Transition Graph Rows with `required_permission`

Define permissible transitions in `public.workflow_transitions`. In accordance with BR-26 (Invariant 2), all transitions must carry a non-null statutory `required_permission`:

```sql
-- CBA Act Mode Transition: AreaVetting -> LegalVetting
INSERT INTO public.workflow_transitions (
  transition_id,
  workflow_code,
  from_state,
  to_state,
  transition_name,
  label,
  required_permission,
  step_order,
  is_active,
  entry_by,
  entry_ts,
  updt_ts
) VALUES (
  gen_random_uuid(),
  'LAND_SCHEDULE_CBA',                     -- Canonical machine code
  'AreaVetting',                           -- From State
  'LegalVetting',                          -- To State
  'forward_to_legal',                      -- Transition Name
  'Forward to HQ Legal',                   -- UI Action Button Label
  'proposal.approve',                      -- Statutory permission required
  45,
  true,
  'system-seed',
  NOW(),
  NOW()
);
```

---

### Step 1.3: Update Domain Enums & State Mapping Code

1. Add `'LegalVetting'` to `ProposalState` in `src/domain/entities/proposal/ProposalState.ts`:
   ```ts
   export class ProposalState {
     static readonly LEGAL_VETTING = new ProposalState('LegalVetting')
     // ...
   }
   ```

2. Register the state in `src/shared/components/coalrr/StateBadge.tsx`:
   ```ts
   export const DEFAULT_STATE_META: Record<string, StateMeta> = {
     LegalVetting: { label: 'Legal Vetting', variant: 'warning', icon: Scale },
   }
   ```

---

## Part 2: How to Add a New Checklist Requirement Rule (Mode-Wise)

Following Migration M59, the legacy static `master.checklist` table (226 dead rows) is permanently dropped. Dynamic checklist requirements live in `master.checklist_requirement_rule` and evaluate against entity context using standard AST grammar via `ConditionEvaluator.ts`.

### Step 2.1: Add Checklist Rule Record in SQL

```sql
INSERT INTO master.checklist_requirement_rule (
  chk_id,
  chk_code,
  module_code,
  title,
  description,
  requirement_type,
  is_mandatory,
  show_if,
  input_schema,
  inherit_from,
  entry_by
) VALUES (
  gen_random_uuid(),
  'PROP_CL_015',                                           -- Unique requirement code
  'LAND_SCHEDULE',                                         -- MODULE_CODES.LAND_SCHEDULE
  'Landowner Title Search Report (13 Years)',               -- Title
  'Chain of title documents verified by empanelled advocate',
  'document',                                              -- Requirement Type
  true,                                                    -- Is Mandatory?
  '{"field": "acq_mode_id", "op": "eq", "value": 6}'::jsonb, -- Standard AST grammar: Mode 6 Direct Purchase Only!
  '{"allowed_types": ["application/pdf"], "max_size_mb": 15}'::jsonb,
  NULL,
  'system-seed'
);
```

> [!IMPORTANT]
> **Context Fields Declaration**: The field evaluated in `show_if` (e.g. `acq_mode_id`) MUST be explicitly declared in `public.process_definition.config_json.context_fields` for that process to prevent silent-false evaluation bugs.

---

### Step 2.2: Mode-Wise `show_if` AST Configuration Guide

The `show_if` JSON field uses standard AST grammar (`{ op, field, value }`):

| Acquisition Mode | Mode ID (`acq_mode_id`) | Canonical AST `show_if` JSON |
| :--- | :--- | :--- |
| **CBA Act** | `1` | `'{"field": "acq_mode_id", "op": "eq", "value": 1}'::jsonb` |
| **RFCTLARR Act** | `2` | `'{"field": "acq_mode_id", "op": "eq", "value": 2}'::jsonb` |
| **Direct Purchase** | `6` | `'{"field": "acq_mode_id", "op": "eq", "value": 6}'::jsonb` |
| **Universal (All Modes)** | All | `NULL` (renders unconditionally across all modes) |

---

### Step 2.3: Inherit-From Parent Submissions (Auto-Inheritance)

If a checklist item at the proposal level should automatically inherit clearance from its parent project:

```json
{
  "inherit_from": {
    "parent_checkable_type": "PROJECT",
    "parent_rule_id": "PROJ_CL_002"
  }
}
```
When `GetChecklistStatusUseCase` evaluates this rule, it searches `public.checklist_submission` for `PROJ_CL_002` under the parent project ID. If approved, the proposal item status resolves automatically to `AUTO_SATISFIED`.

---

## Part 3: How to Add a New Statutory Milestone & Prerequisite Rules

Milestones are 100% database-driven in `public.milestone_definition` and `public.milestone_dependency`. Hardcoded milestone arrays in code are strictly forbidden (DEC-4, BR-26 Invariant 4).

All land milestones must be partitioned by canonical machine codes: `LAND_SCHEDULE_CBA` (23), `LAND_SCHEDULE_DP` (5), or `LAND_SCHEDULE_RFCTLARR` (8). Generic `LAND_SCHEDULE` milestone definitions and synonyms are permanently purged.

### Step 3.1: Insert Milestone Definition

```sql
-- Insert milestone into canonical machine (e.g. CBA Act)
INSERT INTO public.milestone_definition (
  id,
  module_code,
  milestone_code,
  name,
  description,
  entity_type,
  is_active,
  entryby
) VALUES (
  gen_random_uuid(),
  'LAND_SCHEDULE_CBA',                      -- Canonical machine code
  'SPECIAL_LAND_ACQ_AWARD',                 -- Unique milestone code
  'SLAO Compensation Award Issued',         -- UI Display Name
  'Special Land Acquisition Officer statutory award declaration',
  'acq_land_schedule',                      -- CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
  true,
  'system-seed'
);
```

---

### Step 3.2: Insert Milestone Dependency (Prerequisite Rules)

```sql
-- SLAO Award REQUIRES Section 11 Notification first
INSERT INTO public.milestone_dependency (
  milestone_id,
  required_milestone_id,
  condition_type,
  is_required,
  entryby
)
SELECT
  m_target.id,
  m_req.id,
  'REQUIRED',
  true,                                     -- Hard blocking prerequisite
  'system-seed'
FROM public.milestone_definition m_target
CROSS JOIN public.milestone_definition m_req
WHERE m_target.milestone_code = 'SPECIAL_LAND_ACQ_AWARD'
  AND m_req.milestone_code = 'SECTION_11_NOTIFICATION';
```

---

### Step 3.3: Canonical Milestone Code Family

Always use the canonical milestone code family:
- `SECTION_4_NOTIFICATION`: Section 4 Gazette Notification
- `SECTION_7_NOTIFICATION`: Section 7 Gazette Notification
- `SECTION_9_NOTIFICATION`: Section 9 Gazette Notification (Triggers Satellite Freeze & Fork)
- `SECTION_11_NOTIFICATION`: Section 11 Gazette Declaration
- `MUTATION_COMPLETED`: Final record of rights / land revenue record mutation

Roles performing milestone recording must use Title Case roles matching `public.role.name` (e.g. `'Area General Manager'`, `'Surveyor'`, `'Land Clerk'`).

---

## Part 4: Adding i18n Translation Keys

Every new state, checklist item, and milestone must have translation keys added to locale files (e.g. `public/locales/en/common.json` and `public/locales/hi/common.json`):

```json
{
  "workflow": {
    "states": {
      "LegalVetting": "Legal Vetting & Title Search"
    },
    "actions": {
      "ForwardToLegal": "Forward to HQ Legal Cell"
    }
  },
  "checklist": {
    "PROP_CL_015": "Landowner Title Search Report (13 Years)"
  },
  "milestones": {
    "REGISTRATION_INDEX_II": "Sub-Registrar Index-II Entry",
    "SPECIAL_LAND_ACQ_AWARD": "SLAO Compensation Award Issued"
  }
}
```

---

## Part 5: Writing Vitest Unit Tests

Following **`AGENTS.md`**, every new workflow state, checklist rule, or milestone MUST be covered by automated unit tests in `tests/unit/`.

Create a test file `tests/unit/application/use-cases/NewFeatureWorkflow.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ManualMilestoneService } from '@/core/workflow/services/ManualMilestoneService'
import { ACQ_LAND_SCHEDULE, MODULE_CODES } from '@/core/config/module-codes.config'

describe('New Milestone & State Workflow Tests', () => {
  it('should enforce prerequisite statutory milestones', async () => {
    const service = new ManualMilestoneService()
    // Attempting dependent milestone without prerequisite
    const result = await service.recordMilestone({
      entity_type: ACQ_LAND_SCHEDULE,
      entity_id: 'prop_999',
      milestone_type: 'SPECIAL_LAND_ACQ_AWARD',
      milestone_date: new Date(),
      outcome: 'AWARDED',
      user_id: 'user_1',
    })

    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('Missing prerequisite milestones')
  })
})
```

Run test suite:
```bash
npx vitest run tests/unit/application/use-cases/NewFeatureWorkflow.test.ts
npx tsc --noEmit
```

---

## Summary Checklist for Developers

- [ ] Registered new state in `public.workflow_states` SQL
- [ ] Registered transitions in `public.workflow_transitions` SQL
- [ ] Used canonical `MODULE_CODES`, `CHECKABLE_ENTITY_TYPES`, `ACQ_LAND_SCHEDULE` constants
- [ ] Created checklist rule in `master.checklist_requirement_rule` SQL with mode-wise `show_if`
- [ ] Added milestone & dependencies in `src/core/config/milestone.config.ts`
- [ ] Updated translation keys in `public/locales/`
- [ ] Created and executed Vitest unit tests (`npx vitest run ...`)
- [ ] Executed `npx tsc --noEmit` build verification
