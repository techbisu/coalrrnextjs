# COALRR Workflow Engine Architecture

> **Status**: RATIFIED POST-SIMPLIFICATION SPECIFICATION (M2 Release)  
> **Architecture**: Clean Architecture / Single-Writer State Spine / Database-Driven FSM (DEC-4, DEC-10, DEC-21, DEC-25)  
> **Authoritative Invariants**: BR-21 (Fail-Loud), BR-22 (No Inline Roles), BR-23 (Scope Join), BR-29 (Routing Action), BR-30 (Assignment Pinning), BR-31 (One Owner), BR-32 (Immutability), BR-33 (Review-Only), BR-34 (Derived Sections).

---

## 1. Overview & Architecture Purpose

The **COALRR Workflow Engine** coordinates multi-tier colliery, area, and headquarters approval lifecycles across Land Acquisition (CBA Act 1957, RFCTLARR Act 2013, Direct Purchase), Claims Verification, PAF Census, and Compensation / R&R Payrolls.

Following the **M2 Workflow Simplification-by-Deletion**, all competing dual spines, secondary status columns, static heuristic sets, and ad-hoc locking mechanisms have been permanently eliminated. The platform operates on a **Single-Writer State Machine Spine** where:
1. `public.process_instance.current_phase` is the sole operational phase of any workflow run, written exclusively by `TaskWorkflowEngine`.
2. Macro domain status on parent records (e.g. `acquisition.acq_proposal.overall_status`) is synchronized atomically by `TaskWorkflowEngine` at major milestones.
3. Mutability is derived dynamically via `public.workflow_states.allows_edit`.
4. Routing transitions, consultative reviews, and returns are executed via `RoutingActionService` and recorded in the append-only ledger `public.workflow_routing_action`.
5. Section readiness is computed on demand via `SectionRegistry`.

---

## 2. The One-Owner Architecture Table

Every fundamental operational question in COALRR has exactly **ONE** owning table and resolution mechanism. Fallback `OR` expressions and competing columns are prohibited.

| Question | Single Owner / SSoT | Resolution Mechanism | Invariant |
|---|---|---|---|
| **Where is this entity?** | `public.process_instance.current_phase` | `resolveCurrentState(entityId)` (macro domain status mirrored to `overall_status`) | BR-31 |
| **Can I edit?** | `public.workflow_states.allows_edit` | `workflowStateService.allowsEdit(workflowCode, state)` | BR-31 |
| **What's next?** | `public.workflow_transitions` | Dynamic route query via `TransitionRouter.resolveRoute(...)` | BR-21 |
| **Did this action happen?** | `public.workflow_routing_action` | Canonical immutable ledger of all forward, return, and review hops | BR-29, BR-32 |
| **Is this section done?** | `SectionRegistry` | Pure dynamic evaluator from live domain facts, never stored | BR-34 |
| **Whose scope?** | `UserScopeService.scopeToWhere` | Joined through user organization scopes (`tier.unit_office`, `tier.area_office`, `tier.hq_office`) | BR-23 |
| **Who knows?** | `TimelineService` & `EventBus` | Transactional outbox events (`WORKFLOW_ROUTE_CHANGED`, `SECTION_COMPLETED`) | BR-6, DEC-22 |

---

## 3. Two-Line Entity Mutability Formula

All use cases, API routes, and components evaluate entity mutability using the unified 2-line formula:

```typescript
// ✅ CANONICAL 2-LINE FORMULA (No dual spines, no static Set, no plots_locked)
const state = await resolveCurrentState(proposalId);
const isEditable = await workflowStateService.allowsEdit(wfCode, state);
if (!isEditable) {
  return Fail({ code: 'MUTABILITY_LOCKED', message: 'Entity is locked in current workflow state.' });
}
```

- Synchronous client rendering uses `workflowStateService.allowsEditSync(state)` backed by database capabilities.
- When proposals enter `LimitBreached` due to budget or land quota overrun, `allows_edit` remains `true` in `public.workflow_states` to allow self-remediation (plot adjustments, rate corrections) without administrative DB intervention.

---

## 4. Routing Action Contract (`public.workflow_routing_action`)

All lifecycle transitions, supervisor returns, and consultative reviews pass through `RoutingActionService` (`POST /api/workflow/routing-action`) and append to `public.workflow_routing_action`.

### 4.1 Action Types & Semantics

| Action Type | State Machine Effect | Blocking Guards Evaluated? | Spawns Tasks? | Description |
|---|---|---|---|---|
| **`FORWARD`** | Advances `current_phase` to target | Yes (tasks, checklist, sections, EDX) | Yes (next phase tasks) | Standard forward progression through the approval hierarchy. |
| **`RETURN`** | Reverts `current_phase` to upstream phase | No (remediation path) | Yes (rework tasks for upstream actor) | Rejects or returns proposal for corrections with remediation guidance. |
| **`ESCALATE`** | Advances `current_phase` to escalation state | Yes (apex approval guards) | Yes (board / apex tasks) | Escalates over-budget or disputed proposals to Board / Director tier. |
| **`REVIEW_REQUEST`** | **NO STATE CHANGE** (`current_phase` stays) | No (consultation) | Yes (non-blocking advisory task) | Sends proposal out for review without advancing state (BR-33). |
| **`REVIEW_RESPONSE`** | **NO STATE CHANGE** (`current_phase` stays) | No (consultation completion) | No (completes advisory task) | Reviewer completes advisory review with written comments. |
| **`RE_EXECUTE`** | Reverts & re-advances phase | Yes (fresh evaluation) | Yes (replaces target tasks) | Safe correction of routing error under strict pre-conditions (BR-30). |

### 4.2 Routing Modes

- **`AUTO`**: Target desk roles and assignees are deterministically computed by `TransitionRouter.resolveRoute` ($assignees = \text{desk role} \land \text{entity scope}$).
- **`SUGGEST`**: The initiator selects specific assignees from a pre-filtered list of eligible scoped officers returned by `TransitionRouter`.
- **`OVERRIDE`**: Privileged administrators select an alternative desk with mandatory audited justification.

### 4.3 Mandatory Justification Gate (BR-29)

Every routing action requires a `justification` string of at least **20 non-whitespace characters** (`validation.justification_min_length`). Submissions with shorter or empty justifications fail-closed with HTTP 400 Bad Request.

### 4.4 Review-Only Non-Advancement Semantics (BR-33)

Consultative reviews (`REVIEW_REQUEST` and `REVIEW_RESPONSE`) provide formal inter-departmental consultation (e.g. Legal vetting, Mining Survey scrutiny, Finance pre-check) without triggering state machine transitions:
1. `process_instance.current_phase` and `overall_status` remain completely unchanged.
2. The entity's `allows_edit` capability remains governed strictly by its active statutory state.
3. An advisory non-blocking task (`task_type = 'REVIEW'`, `is_blocking = false`) is assigned to the requested reviewer.
4. UI displays location projection: `{current_phase} (out for review with {reviewer})`.
5. Upon completion, `REVIEW_RESPONSE` completes the advisory task and links back to the request via `parent_return_id`.

### 4.5 Assignment Pinning & Safe Re-Execution (BR-30)

- **Assignment Pinning**: Tasks in `public.workflow_task` can only be completed by the assigned user, an officer holding the assigned role within the entity's scope, or a privileged administrator (`*`). Unauthorized completions fail-closed with HTTP 403.
- **Safe Re-Execution**: If an officer routes a proposal to the wrong desk, `reExecuteAction` allows atomic correction IF:
  1. Zero tasks have been completed in the target phase (`completedTasksInTarget === 0`).
  2. No subsequent checklist or EDX submission has occurred.
  3. The caller is the original actioner or a supervisor.
  The original routing action is marked `SUPERSEDED`, target tasks are cancelled, and the corrected route is executed linking `supersedes_id`.

### 4.6 Self-Referential Lineage Relations

In `prisma/schema.prisma`, `workflow_routing_action` models its recursive audit lineage through two canonical self-referential relations:
1. **`parent_action` / `child_return_actions`** (keyed by `parent_return_id -> routing_action_id`):
   - Establishes the relationship between an original return or consultation request and its downstream response.
   - For consultative reviews (BR-33), a `REVIEW_RESPONSE` points to its originating `REVIEW_REQUEST` via `parent_action`.
   - For supervisor returns, remediation actions link to the original rejection hop.
2. **`superseded_by` / `superseding_actions`** (keyed by `supersedes_id -> routing_action_id`):
   - Establishes the safe re-execution lineage (BR-30).
   - When a routing action is voided and replaced before tasks are completed, the newly spawned corrective action links back to the original action via `superseded_by`, marking the predecessor as superseded in timeline projections.

### 4.7 Client Serialization & BigInt Sanitization Contract

Database columns `actioned_by` (`BigInt` user ID) and `actioned_ts` (`BigInt` epoch seconds) are 64-bit integers in PostgreSQL:
- **Automatic Sanitization**: Before any `workflow_routing_action` payload (including nested `parent_action` and `superseded_by` objects) is returned across the HTTP boundary from `RoutingActionService` / API routes, BigInt values are converted to standard JavaScript `Number`s via `sanitizeRoutingAction`.
- **Wire Contract**: This ensures compliance with Next.js JSON serialization boundaries (preventing `TypeError: Do not know how to serialize a BigInt`) and guarantees client-side consumers receive safe, serializable numeric timestamps and IDs without browser V8 runtime type errors.

---

## 5. SectionRegistry & Derived Completion Policies (BR-34)

In COALRR, proposal subsections (`PLOT_SCHEDULE`, `RATES`, `CHECKLIST`, `DOCUMENTS`, `SOCIO_ECONOMIC`) compute completeness dynamically via `SectionRegistry` (`src/core/workflow/sections/SectionRegistry.ts`).

### 5.1 Evaluator Contracts

| Section Key | Target Entity | Dynamic Completion Criteria |
|---|---|---|
| **`PLOT_SCHEDULE`** | `acq_land_schedule` | At least 1 plot exists AND all plots have non-zero area AND zero unresolved overlaps. |
| **`RATES`** | `acq_land_schedule` | Per-acre rates are set for all land types present in the plot schedule. |
| **`CHECKLIST`** | `acq_land_schedule` | 100% of mandatory checklist rules matching the mode and active state are satisfied. |
| **`DOCUMENTS`** | `acq_land_schedule` | Required statutory attachments (Form-VII, Form-XXII) are uploaded and verified. |
| **`SOCIO_ECONOMIC`**| `paf_census` | PAF family count $> 0$ and baseline socio-economic survey completed. |

### 5.2 Transition Gate Enforcement

When `FORWARD` is invoked, `RoutingActionService` queries `SectionRegistry.evaluateAll(entityType, entityId)`:
- If all required sections for the target transition are satisfied, routing proceeds.
- If any required section is incomplete, routing fails-closed with HTTP 409 Conflict naming the failing sections in the response payload.

---

## 6. CONFIG RECIPES Table (The Payoff Table)

Under the simplified architecture, adding or adjusting workflow behavior requires **pure database configuration** rather than custom code:

| What you want to change | How you do it now | Code changes required? |
|---|---|---|
| **Add a new operational step** | `INSERT INTO public.process_step_definition` with `group_code`, `step_label`, `required_role`, `is_mandatory`. | **0 LOC** (TaskWorkflowEngine auto-spawns) |
| **Add a statutory approval state** | `INSERT INTO public.workflow_states` + `public.workflow_transitions` with required permissions. | **0 LOC** (TransitionRouter auto-discovers) |
| **Change an edit permission** | `UPDATE public.workflow_states SET allows_edit = true/false WHERE state_code = '...'`. | **0 LOC** (`workflowStateService` reads DB capability) |
| **Introduce a mandatory checklist item** | `INSERT INTO master.checklist_requirement_rule` with `chk_code` and AST `show_if` condition. | **0 LOC** (`ConditionEvaluator` auto-evaluates) |
| **Add a consultative review step** | Call `POST /api/workflow/routing-action` with `action_type = 'REVIEW_REQUEST'`. | **0 LOC** (Advisory task auto-dispatched) |
| **Adjust approval hierarchy desk** | `UPDATE public.process_step_definition SET required_role = '...' WHERE step_code = '...'`. | **0 LOC** (`TransitionRouter` re-scopes assignees) |
| **Add a custom section gate** | Register evaluator in `SectionRegistry` with domain condition function. | Isolated 10-line evaluator function |

---

## 7. Timeline Projection Specification

The proposal timeline (`WorkflowTimelineFeed.tsx`) is a unified, chronological projection synthesized from three database sources:

1. **`public.workflow_routing_action`**: Forward, return, escalate, and review decisions with officer name, role, mode (`AUTO`/`SUGGEST`/`OVERRIDE`), justification narrative, and recommendation.
2. **`public.timeline_event`**: Task completions, document generations, digital signatures, and milestone seals.
3. **`public.manual_milestone`**: Statutory gazette publications, cabinet sanctions, and land registry deeds.

Events are ordered strictly by timestamp (`nowEpoch`), with superseded routing actions visually tagged and review consultations rendered as threaded advisory callouts.

---

## 8. Deleted-Concepts Obituary

| Retired Concept | Defect / Reason for Deletion | Replacement Authority |
|---|---|---|
| **`current_stage_cd`** | Dual-spine competition on `acq_proposal`; drifted from `process_instance.current_phase`; required brittle repository overlays. | Dropped in M72. Single writer `TaskWorkflowEngine` updates `process_instance.current_phase` and syncs `overall_status`. |
| **`plots_locked`** | Redundant boolean in `entity_flag`; collided with workflow state mutability; required complex bypass logic (`!plots_locked \|\| isLimitBreached`). | Dropped in M73. Dynamic capability `workflowStateService.allowsEdit()` backed by `public.workflow_states.allows_edit`. |
| **`isDraftingState` / `DRAFTING_PHASES`** | Hardcoded static JavaScript `Set<string>` containing 12 phase strings; diverged when states were renamed in PostgreSQL. | Purged in M74. Dynamic query to `public.workflow_states.allows_edit` via `ConfigCacheService` (DEC-4). |
| **`workflow_review_task`** | Disconnected legacy table that caused blank inbox bugs. | Purged in M72. Unified runtime tasks in `public.workflow_task` + routing actions in `workflow_routing_action`. |
| **Upper-case entity types (`LAND_SCHEDULE`)** | Mismatched entity types required dual `OR: [{ entity_type }, { workflow_code }]` queries. | Standardized on canonical `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE` (`'acq_land_schedule'`). |


## 9. Routing Dialog Visual Integrity

The Approve & Forward routing dialog (`UnifiedRoutingActionDialog`) is styled exclusively from the semantic status contract (`docs/ui-design-system.md`, DEC-62):

- Confirmation CTAs use `Button` variants — `brand` for forward, `warning` for return, `info` for advisory — never ad-hoc fills.
- Pre-flight readiness chips, destination cards, and the claim-lock banner use the soft status tokens, so a selected forward/return target is visibly marked in both themes.
- Action-intent pills use `bg-<status>-solid` + `text-<status>-foreground`; routing-history badges use `Badge variant="success|warning|info"`.
- The dialog uses `DialogContent size="xl"` (no competing `max-w-*` override) and keeps the primitive's footer gap.
