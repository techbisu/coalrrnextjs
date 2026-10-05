# Milestone Setup Guide

> [!IMPORTANT]
> **Read AGENTS.md before touching anything.**
> Key rules that apply here:
> - `MODULE_CODES.X` from `module-codes.config.ts` — never raw strings
> - `CHECKABLE_ENTITY_TYPES.X` for `entity_type` columns in polymorphic tables
> - SQL for manual review only — do NOT auto-run `prisma migrate dev`
> - After DB change: `npx prisma db pull && npx prisma generate`

---

## How the Milestone Engine Works

**`ManualMilestoneService`** is now fully DB-driven. It reads from two tables:

```
milestone_definition  → what milestone types exist for a module (label, code, entity_type)
milestone_dependency  → which milestones must be completed BEFORE another can be recorded
```

When `recordMilestone()` is called, it:
1. Finds the `milestone_definition` row for `milestone_type`
2. Loads all `milestone_dependency` rows where `is_required = true`
3. Checks `manual_milestone` records to see if prerequisites are already recorded
4. Blocks recording if any required predecessor is missing
5. Persists the milestone and emits an Outbox event (`MILESTONE_RECORDED`) for SSE realtime broadcast

**Zero TypeScript changes needed — only DB inserts.**

---

## Milestones as Workflow Recommendation Targets

Manual Milestones serve as first-class checkable targets in the **Workflow Recommendation & Required Action Platform**.

### 1. Recommendation Target Binding
When a user recommends or requires a milestone during a `FORWARD` or `RETURN` action:
```json
{
  "target_type": "MILESTONE",
  "target_code": "SECTION_4_NOTIFICATION",
  "isRequired": true,
  "requiredBeforeTransitionId": "forward_to_pccf"
}
```

### 2. Batch Fulfillment Resolution
The `WorkflowTargetResolverRegistry.resolveTargetFulfillmentBatch()` queries `manual_milestone` records in batch by entity ID & `milestone_type`. If a matching milestone is present, the recommendation status dynamically resolves to `FULFILLED`.

### 3. Transition Unblocking & Realtime Sync
Recording the required milestone satisfies `RequiredRecommendationsFulfilledGuard` for downstream workflow transitions. An Outbox event triggers SSE realtime stream updates to automatically refresh `<WorkflowTimelineFeed />` and `<ManualMilestonePanel />` without page reload.

---

## Milestone Partitioning by Acquisition Machine (`LAND_SCHEDULE_CBA`, `_DP`, `_RFCTLARR`)

In accordance with BR-26 (Invariant 4) and Migration M59, all land milestones are strictly partitioned by canonical machine codes in `public.milestone_definition(module_code)`:

| Machine Code (`module_code`) | Mode | Count | Canonical Milestone Examples |
|---|---|---|---|
| **`LAND_SCHEDULE_CBA`** | Mode 1 (CBA Act 1957) | 23 | `SECTION_4_NOTIFICATION`, `SECTION_7_NOTIFICATION`, `SECTION_9_NOTIFICATION`, `SECTION_11_NOTIFICATION` |
| **`LAND_SCHEDULE_RFCTLARR`** | Mode 2 (RFCTLARR 2013) | 8 | `RFCTLARR_SIA_NOTIFICATION`, `RFCTLARR_SECTION_11_PRELIMINARY`, `RFCTLARR_SECTION_19_DECLARATION`, `RFCTLARR_SECTION_23_AWARD`, `RFT_COST_DEPOSITED`, `RFT_MUTATION_COMPLETE` |
| **`LAND_SCHEDULE_DP`** | Modes 3–6 (Direct Purchase) | 5 | `DP_DOCKET_ISSUED`, `SALE_DEED_REGISTRATION`, `DP_DEED_EXECUTED`, `DP_COMPENSATION_PAID`, `DP_MUTATION_COMPLETE` |

> [!CAUTION]
> **Generic `LAND_SCHEDULE` Milestone Definitions Prohibited**: Generic `LAND_SCHEDULE` milestone definitions and legacy synonyms (`CBA_SECTION_4_NOTIFICATION`, `CBA_SECTION_7_NOTIFICATION`, `CBA_SECTION_9_NOTIFICATION`, `CBA_SECTION_11_DECLARATION`, `MUTATION_COMPLETE`) were permanently purged in Migration M59. Every milestone definition MUST belong to its exact canonical machine code (`LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, or `LAND_SCHEDULE_RFCTLARR`).

### Canonical Milestone Code Family
The platform recognizes a single canonical milestone code family across all modules:
- `SECTION_4_NOTIFICATION`: Section 4 Gazette Notification
- `SECTION_7_NOTIFICATION`: Section 7 Gazette Notification
- `SECTION_9_NOTIFICATION`: Section 9 Gazette Notification (Triggers Satellite Freeze & Fork)
- `SECTION_11_NOTIFICATION`: Section 11 Gazette Declaration
- `MUTATION_COMPLETED`: Final record of rights / land revenue record mutation

Queries load definitions directly by the proposal's resolved workflow code:
```http
GET /api/milestones/definitions?moduleCode=LAND_SCHEDULE_CBA&entityType=acq_land_schedule
```

---

## The Two Tables

### `public.milestone_definition`

| Column | Type | Description |
|---|---|---|
| `module_code` | `VARCHAR(60)` | Must equal `MODULE_CODES.YOUR_MODULE` — used by `getDefinitionsForModule()` |
| `milestone_code` | `VARCHAR(80)` | Machine name — unique per module. Stored in `manual_milestone.milestone_type` |
| `name` | `VARCHAR(120)` | Human-readable label shown in `ManualMilestonePanel` dropdown |
| `description` | `TEXT` | Tooltip / help text |
| `entity_type` | `VARCHAR(64)` | Must equal `CHECKABLE_ENTITY_TYPES.X` — used in `manual_milestone` rows |
| `metadata_schema` | `Json` | Optional JSON Schema for extra fields (authority, reference_no validation) |
| `is_active` | `BOOLEAN` | Set `false` to soft-delete |

### `public.milestone_dependency`

| Column | Type | Description |
|---|---|---|
| `milestone_id` | `UUID` | FK → `milestone_definition.id` — the milestone being recorded |
| `required_milestone_id` | `UUID` | FK → `milestone_definition.id` — the prerequisite that must exist first |
| `condition_type` | `VARCHAR(30)` | `'REQUIRED'` (blocks) or `'RECOMMENDED'` (warns, doesn't block) |
| `is_required` | `BOOLEAN` | `true` = hard block. `false` = soft warning only |

---

## Step 0 — Ensure Module Code is Registered

The `entity_type` stored in `manual_milestone` must use `CHECKABLE_ENTITY_TYPES.X`.

```ts
// src/core/config/module-codes.config.ts

// If FOREST_CLEARANCE is new, add BOTH:
export const MODULE_CODES = {
  // ...existing...
  FOREST_CLEARANCE: 'FOREST_CLEARANCE',   // ← add this
} as const

export const CHECKABLE_ENTITY_TYPES = {
  // ...existing...
  FOREST_CLEARANCE: 'forest_clearance',   // ← add this (lowercase, used as entity_type in DB)
} as const
```

> [!CAUTION]
> The `entity_type` stored in `manual_milestone` MUST be `CHECKABLE_ENTITY_TYPES.FOREST_CLEARANCE`
> (`'forest_clearance'`), NOT `MODULE_CODES.FOREST_CLEARANCE` (`'FOREST_CLEARANCE'`).
> These are two different constants for two different purposes.

---

## Step 1 — Insert Milestone Definitions

### Example: CBA Act Milestones (with dependencies)

```sql
-- Step 1a: Insert milestone definitions
-- Using gen_random_uuid() so we can reference IDs in dependencies immediately

INSERT INTO public.milestone_definition
  (id, module_code, milestone_code, name, description, entity_type, is_active, entryby)
VALUES
  -- Section 4: First notification — no prerequisites
  ('11111111-0000-0000-0000-000000000001',
   'LAND_SCHEDULE_CBA',                 -- Canonical machine code (MODULE_CODES.LAND_SCHEDULE_CBA)
   'SECTION_4_NOTIFICATION',
   'Section 4 Gazette Notification',
   'First official gazette notification under the CBA Act.',
   'acq_land_schedule',                 -- CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
   true, 'system'),

  -- Section 7: Requires Section 4 first
  ('11111111-0000-0000-0000-000000000002',
   'LAND_SCHEDULE_CBA',
   'SECTION_7_NOTIFICATION',
   'Section 7 Gazette Notification',
   'Second notification. Section 4 must be completed first.',
   'acq_land_schedule',
   true, 'system'),

  -- Section 9: Requires Section 7 (which requires Section 4)
  ('11111111-0000-0000-0000-000000000003',
   'LAND_SCHEDULE_CBA',
   'SECTION_9_NOTIFICATION',
   'Section 9 Gazette Notification',
   'Third notification. Section 7 must be completed first.',
   'acq_land_schedule',
   true, 'system'),

  -- Section 11: Requires Section 9
  ('11111111-0000-0000-0000-000000000004',
   'LAND_SCHEDULE_CBA',
   'SECTION_11_NOTIFICATION',
   'Section 11 Declaration',
   'Final declaration. Sections 4, 7, and 9 must be completed.',
   'acq_land_schedule',
   true, 'system'),

  -- Form-XXII: Independent (no prerequisites)
  ('11111111-0000-0000-0000-000000000005',
   'LAND_SCHEDULE',
   'FORM_XXII_ISSUE',
   'Form-XXII Public Notice',
   'Public notice of land acquisition. Can be recorded independently.',
   'acq_land_schedule',
   true, 'system'),

  -- Catch-all: always available
  ('11111111-0000-0000-0000-000000000006',
   'LAND_SCHEDULE',
   'OTHER_MILESTONE',
   'Other Statutory Milestone',
   'Any other relevant statutory event.',
   'acq_land_schedule',
   true, 'system');
```

---

## Step 2 — Insert Milestone Dependencies (Conditions)

```sql
-- Step 2: Wire up the prerequisite chain

INSERT INTO public.milestone_dependency
  (milestone_id, required_milestone_id, condition_type, is_required, entryby)
VALUES

  -- Section 7 REQUIRES Section 4 (hard block)
  ('11111111-0000-0000-0000-000000000002',  -- milestone_id: Section 7
   '11111111-0000-0000-0000-000000000001',  -- required_milestone_id: Section 4
   'REQUIRED', true, 'system'),

  -- Section 9 REQUIRES Section 7 (hard block)
  ('11111111-0000-0000-0000-000000000003',  -- milestone_id: Section 9
   '11111111-0000-0000-0000-000000000002',  -- required_milestone_id: Section 7
   'REQUIRED', true, 'system'),

  -- Section 11 REQUIRES Section 9 (hard block)
  ('11111111-0000-0000-0000-000000000004',  -- milestone_id: Section 11
   '11111111-0000-0000-0000-000000000003',  -- required_milestone_id: Section 9
   'REQUIRED', true, 'system'),

  -- Form-XXII RECOMMENDS Section 4 (soft warning — does NOT block)
  ('11111111-0000-0000-0000-000000000005',  -- milestone_id: Form-XXII
   '11111111-0000-0000-0000-000000000001',  -- required_milestone_id: Section 4
   'RECOMMENDED', false, 'system');         -- is_required=false → warning only, not a hard block
```

### Resulting dependency graph:

```
Section 4  ──(required)──▶  Section 7  ──(required)──▶  Section 9  ──(required)──▶  Section 11
Section 4  ──(recommended)──▶  Form-XXII  (soft warning, not blocked)
OTHER_MILESTONE  ── (no deps, always available)
```

---

## Step 3 — New Module Example (Forest Clearance)

```sql
-- Forest Clearance milestone definitions (no complex prerequisites — linear flow)

INSERT INTO public.milestone_definition
  (id, module_code, milestone_code, name, description, entity_type, is_active, entryby)
VALUES
  ('22222222-0000-0000-0000-000000000001',
   'FOREST_CLEARANCE',             -- MODULE_CODES.FOREST_CLEARANCE
   'DFO_INSPECTION',
   'DFO Field Inspection',
   'On-site inspection by Divisional Forest Officer.',
   'forest_clearance',             -- CHECKABLE_ENTITY_TYPES.FOREST_CLEARANCE
   true, 'system'),

  ('22222222-0000-0000-0000-000000000002',
   'FOREST_CLEARANCE',
   'WILDLIFE_CLEARANCE',
   'Wildlife Clearance NOC',
   'No-objection from Wildlife Warden. Requires DFO inspection first.',
   'forest_clearance',
   true, 'system'),

  ('22222222-0000-0000-0000-000000000003',
   'FOREST_CLEARANCE',
   'COMPENSATORY_AFFORESTATION',
   'Compensatory Afforestation Plan Approved',
   'CA plan approved by CAMPA. Independent of other milestones.',
   'forest_clearance',
   true, 'system'),

  ('22222222-0000-0000-0000-000000000004',
   'FOREST_CLEARANCE',
   'STAGE_2_CLEARANCE',
   'Stage-II Forest Clearance',
   'Final MoEF Stage-II clearance. Requires Wildlife NOC and CA Plan.',
   'forest_clearance',
   true, 'system');

-- Dependencies: Wildlife NOC requires DFO inspection
INSERT INTO public.milestone_dependency
  (milestone_id, required_milestone_id, condition_type, is_required, entryby)
VALUES
  -- Wildlife NOC REQUIRES DFO Inspection
  ('22222222-0000-0000-0000-000000000002',
   '22222222-0000-0000-0000-000000000001',
   'REQUIRED', true, 'system'),

  -- Stage-II REQUIRES Wildlife NOC
  ('22222222-0000-0000-0000-000000000004',
   '22222222-0000-0000-0000-000000000002',
   'REQUIRED', true, 'system'),

  -- Stage-II REQUIRES CA Plan Approved
  ('22222222-0000-0000-0000-000000000004',
   '22222222-0000-0000-0000-000000000003',
   'REQUIRED', true, 'system');
  -- Stage-II now has TWO required predecessors: both Wildlife NOC AND CA Plan
```

---

## Step 3b — Manual Milestone Record SQL Insert Example

To manually seed or test a recorded milestone instance for an entity:

```sql
-- Record a Section 4 Gazette Notification milestone for a land schedule entity
INSERT INTO public.manual_milestone
  (id, entity_id, entity_type, milestone_type, reference_no, authority, achieved_date, remarks, is_active, entryby, entryts)
VALUES
  (gen_random_uuid(),
   '11111111-1111-1111-1111-111111111111',   -- entity_id (e.g., Proposal / Land Schedule ID)
   'acq_land_schedule',                     -- entity_type (CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE)
   'SECTION_4_NOTIFICATION',                -- milestone_type (matches milestone_code)
   'GAZ-2026-CBA-001',                      -- reference_no
   'Govt Gazette Press',                    -- authority
   '2026-03-15',                            -- achieved_date
   'Gazette notification published in Extraordinary Issue.',
   true,
   'user_system_admin',
   NOW());
```

---

## Step 4 — How the UI Loads Milestone Types

The `ManualMilestonePanel` component must call the definitions API (not import `milestoneConfig`):

```ts
// In your module's component:
const { data } = useQuery({
  queryKey: ['milestone-definitions', MODULE_CODES.FOREST_CLEARANCE],
  queryFn: async () => {
    const r = await fetch(
      `/api/milestones/definitions?moduleCode=${MODULE_CODES.FOREST_CLEARANCE}&entityType=${CHECKABLE_ENTITY_TYPES.FOREST_CLEARANCE}`
    )
    return r.json()
  }
})

// data.definitions = [{ id, label, requires: ['DFO_INSPECTION'], ... }]
```

Pass to `ManualMilestonePanel`:
```tsx
<ManualMilestonePanel
  config={data?.definitions ?? []}
  entityType={CHECKABLE_ENTITY_TYPES.FOREST_CLEARANCE}
  entityId={record.id}
  // ...
/>
```

---

## Conditional Milestone Patterns

### Pattern A: Hard sequential chain (most common)
Each milestone blocks the next. Use `is_required = true`.

```
A → B → C → D
Each row in milestone_dependency: milestone_id=B, required=A; milestone_id=C, required=B; etc.
```

### Pattern B: Multiple prerequisites (AND logic)
A milestone requires BOTH X and Y before it can be recorded:

```sql
-- Stage-II requires BOTH Wildlife NOC AND CA Plan (two rows, same milestone_id)
INSERT INTO milestone_dependency (milestone_id, required_milestone_id, is_required)
VALUES
  ('stage-ii-id', 'wildlife-noc-id', true),
  ('stage-ii-id', 'ca-plan-id', true);
```

### Pattern C: Soft recommendation (OR warning)
Use `is_required = false`, `condition_type = 'RECOMMENDED'`.
The milestone can still be recorded — the service logs a warning but does not block.

### Pattern D: Independent milestones (no prerequisites)
Simply do NOT insert any row in `milestone_dependency` for that milestone.
`OTHER_MILESTONE` is always independent by design.

---

## Verification Checklist

After inserting:

- [ ] `milestone_definition.module_code` matches `MODULE_CODES.X` exactly (case-sensitive)
- [ ] `milestone_definition.entity_type` matches `CHECKABLE_ENTITY_TYPES.X` exactly (lowercase)
- [ ] All `milestone_dependency` foreign keys reference valid `milestone_definition.id` UUIDs
- [ ] Dependency graph has no cycles (A→B→C, never C→A)
- [ ] Run:
  ```sql
  SELECT md.milestone_code, md.name, dep.required_milestone_id, req.milestone_code AS requires
  FROM public.milestone_definition md
  LEFT JOIN public.milestone_dependency dep ON dep.milestone_id = md.id
  LEFT JOIN public.milestone_definition req ON req.id = dep.required_milestone_id
  WHERE md.module_code = 'FOREST_CLEARANCE'
  ORDER BY md.milestone_code;
  ```
