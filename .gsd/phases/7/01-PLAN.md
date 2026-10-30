---
phase: 7
plan: "01"
wave: 1
depends_on: []
files_modified:
  - .agent-memory/decisions.md
  - .agent-memory/business-rules.md
  - db/migrations/M80_workflow_spine.sql
  - prisma/schema.prisma
  - src/core/workflow/spine/types.ts
  - src/core/workflow/spine/guards.ts
  - src/core/workflow/spine/engine.ts
  - tests/unit/workflow/spine-engine.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "ADR DEC-40 is ratified in .agent-memory/decisions.md establishing the single-writer workflow spine architecture and legacy engine decommissioning path."
    - "BR-48 (Single-Writer Process State Mutex) and hardened BR-29 (20-character minimum justification DDL CHECK constraint) are codified in .agent-memory/business-rules.md."
    - "Raw SQL Migration M80_workflow_spine.sql defines public.process and public.workflow_action with DEC-6 FK identity (user_id), DEC-7 epoch timestamps, and BR-29 CHECK constraint."
    - "Prisma schema models Process and WorkflowAction are fully synchronized with zero validation errors."
    - "Core engine WorkflowSpineEngine executes state transitions under row-level lock, evaluates guards fail-closed, enforces BR-29, and logs immutable audit records."
  artifacts:
    - "db/migrations/M80_workflow_spine.sql defines public.process and public.workflow_action tables."
    - "src/core/workflow/spine/types.ts defines types for states, transitions, state machines, and execution contexts."
    - "src/core/workflow/spine/guards.ts implements prerequisite guard evaluators."
    - "src/core/workflow/spine/engine.ts implements single-writer transition execution and action logging."
    - "tests/unit/workflow/spine-engine.test.ts verifies atomic transitions, guard evaluations, and comment length checks."
---

# Plan 7.1: Workflow Spine Governance, Raw SQL Migration M80 & Core Engine

<objective>
Establish the architectural and data foundation for the new unified workflow spine. Ratify ADR DEC-40 in agent memory, codify business rules BR-48 and BR-29, create Raw SQL migration `M80_workflow_spine.sql` defining `public.process` and `public.workflow_action` with PostgreSQL DDL constraints, align `prisma/schema.prisma`, and implement the pure domain core engine in `src/core/workflow/spine/` with row-level locking and guard evaluation.

Purpose: Eradicate the multi-spine drift (`process_instance` vs `acq_proposal.current_stage_cd` vs `workflow_states`) by replacing dynamic database state lookup with a single authoritative process table, compile-time typed state machines, and a single-writer engine.
Output: Governance ADR DEC-40, updated business rules, Migration `M80_workflow_spine.sql`, Prisma models, and unit-tested `WorkflowSpineEngine`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .agent-memory/decisions.md (DEC-1, DEC-2, DEC-6, DEC-7)
- .agent-memory/business-rules.md (BR-6, BR-21, BR-29, BR-31)
- .agent-memory/schema-map.md
- src/core/config/module-codes.config.ts
- src/shared/utils/epoch.ts
</context>

<tasks>

<task type="auto">
  <name>Ratify Governance Decisions (DEC-40) and Business Rules (BR-48, BR-29) in Agent Memory</name>
  <files>
    .agent-memory/decisions.md
    .agent-memory/business-rules.md
  </files>
  <action>
    Append authoritative decisions and business rules following the append-only protocol:
    1. In `.agent-memory/decisions.md`:
       - Append ADR DEC-40: "Universal Workflow Spine Rebuild, Single-Writer Process Model, and Legacy Multi-Engine Decommissioning".
       - Define context: historical fragmentation across `process_instance`, `acq_proposal.current_stage_cd`, `workflow_states`, `workflow_transitions`, `process_step_definition`, `TaskWorkflowEngine`, and `WorkflowEngineServer`.
       - Ratify decision: Authoritative single spine stored in `public.process` and `public.workflow_action`. Workflow graphs are declared as static, compile-time typed TypeScript state machines (`WorkflowStateMachine`). Dynamic DB-driven transition queries are retired.
       - Enforce single-writer authority: `WorkflowSpineEngine` is the sole writer to `public.process` under row-level transaction locks (`SELECT ... FOR UPDATE`).
       - Enforce FK naming identity (DEC-6): `assigned_user_id`, `created_by`, `actor_user_id` strictly reference `public.user(user_id)`.
       - Enforce epoch-second convention (DEC-7): `*_ts` columns using `nowEpoch()`.
    2. In `.agent-memory/business-rules.md`:
       - Codify BR-48: "Single-Writer Authority for Workflow Process State Mutex". Direct updates to `current_state` outside `WorkflowSpineEngine.executeTransition()` are strictly forbidden.
       - Harden BR-29: "Mandatory 20-Character Justification on Workflow Forward/Return". Codify that comments must be $\ge 20$ characters (trimmed non-whitespace), enforced both at PostgreSQL DDL constraint level (`CHECK (char_length(trim(comments)) >= 20)`) and Zod schema validation.
    
    AVOID: Modifying existing historical ADRs or deleting prior rules (violates append-only protocol).
    USE: Strict append-only additions citing supersession relationships where applicable.
  </action>
  <verify>
    npx vitest run tests/unit/memory/schema-memory-fresh.test.ts
  </verify>
  <done>
    ADR DEC-40 and BR-48 are appended to agent memory; BR-29 is hardened; vitest passes without structural corruption.
  </done>
</task>

<task type="auto">
  <name>Author Raw SQL Migration M80_workflow_spine.sql & Synchronize Prisma Schema</name>
  <files>
    db/migrations/M80_workflow_spine.sql
    prisma/schema.prisma
  </files>
  <action>
    Create raw SQL migration and update Prisma models:
    1. Author `db/migrations/M80_workflow_spine.sql` with idempotent transaction block (`BEGIN; ... COMMIT;`):
       - Create `public.process`:
         - `process_id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
         - `module_code VARCHAR(50) NOT NULL`
         - `flow_code VARCHAR(60) NOT NULL`
         - `entity_type VARCHAR(60) NOT NULL`
         - `entity_id VARCHAR(100) NOT NULL`
         - `current_state VARCHAR(60) NOT NULL`
         - `state_entered_ts BIGINT NOT NULL`
         - `assigned_role VARCHAR(60) NULL`
         - `assigned_user_id BIGINT NULL REFERENCES public.user(user_id) ON DELETE SET NULL`
         - `claimed_at_ts BIGINT NULL`
         - `status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'`
         - `context JSONB NOT NULL DEFAULT '{}'::jsonb`
         - `created_by BIGINT NOT NULL REFERENCES public.user(user_id)`
         - `created_ts BIGINT NOT NULL`
         - `updated_ts BIGINT NOT NULL`
         - `CONSTRAINT uq_process_entity UNIQUE (entity_type, entity_id)`
         - `CONSTRAINT chk_process_status CHECK (status IN ('ACTIVE', 'COMPLETED', 'TERMINATED', 'FROZEN'))`
       - Create `public.workflow_action`:
         - `action_id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
         - `process_id UUID NOT NULL REFERENCES public.process(process_id) ON DELETE CASCADE`
         - `action VARCHAR(50) NOT NULL`
         - `from_state VARCHAR(60) NOT NULL`
         - `to_state VARCHAR(60) NOT NULL`
         - `actor_user_id BIGINT NOT NULL REFERENCES public.user(user_id)`
         - `actor_role VARCHAR(60) NOT NULL`
         - `comments TEXT NOT NULL`
         - `metadata JSONB NOT NULL DEFAULT '{}'::jsonb`
         - `performed_ts BIGINT NOT NULL`
         - `file_attachment_id UUID NULL REFERENCES public.file_record(file_id) ON DELETE SET NULL`
         - `CONSTRAINT chk_workflow_action_comments CHECK (char_length(trim(comments)) >= 20)`
         - `CONSTRAINT chk_workflow_action_type CHECK (action IN ('FORWARD', 'RETURN', 'CLAIM', 'UNCLAIM', 'REQUEST_REVIEW', 'ADVISORY_RESPONSE', 'TERMINATE', 'REOPEN'))`
       - Add high-performance indexes:
         - `idx_process_entity` ON `public.process(entity_type, entity_id)`
         - `idx_process_status` ON `public.process(status, module_code)`
         - `idx_process_assigned_user` ON `public.process(assigned_user_id)`
         - `idx_process_assigned_role` ON `public.process(assigned_role)`
         - `idx_workflow_action_process` ON `public.workflow_action(process_id, performed_ts DESC)`
         - `idx_workflow_action_actor` ON `public.workflow_action(actor_user_id)`
    2. Update `prisma/schema.prisma`:
       - Add `Process` model mapped to `@@map("process")` in `public` schema.
       - Add `WorkflowAction` model mapped to `@@map("workflow_action")` in `public` schema.
       - Configure relations to `User` model (`assigned_user`, `creator`, `actor`) and `FileRecord` (`file_attachment`).
       - Run `npx prisma validate` and `npx prisma generate`.

    AVOID: Running `prisma migrate dev` (strictly forbidden by DEC-1).
    USE: Reviewed raw SQL in `db/migrations/` and `prisma generate` to update client types.
  </action>
  <verify>
    npx prisma validate
  </verify>
  <done>
    `db/migrations/M80_workflow_spine.sql` is authored with idempotent checks and constraints; `prisma/schema.prisma` validates cleanly.
  </done>
</task>

<task type="auto">
  <name>Implement Core Workflow Spine Engine & Guard Combinators with Vitest Suite</name>
  <files>
    src/core/workflow/spine/types.ts
    src/core/workflow/spine/guards.ts
    src/core/workflow/spine/engine.ts
    tests/unit/workflow/spine-engine.test.ts
  </files>
  <action>
    Implement the pure TypeScript domain spine engine:
    1. In `src/core/workflow/spine/types.ts`:
       - Define `WorkflowStateNode`, `WorkflowTransitionEdge`, `WorkflowStateMachine`, `TransitionContext`, `TransitionPayload`, `WorkflowActionResult`, `GuardResult`, `PrerequisiteCheck`.
       - Define action enums: `FORWARD`, `RETURN`, `CLAIM`, `UNCLAIM`, `REQUEST_REVIEW`, `ADVISORY_RESPONSE`, `TERMINATE`, `REOPEN`.
    2. In `src/core/workflow/spine/guards.ts`:
       - Implement reusable guard combinators:
         - `ChecklistFullySatisfiedGuard`: verifies mandatory statutory checklist items for current state.
         - `DocumentSignedGuard`: verifies mandatory document signatures in `document_instance`.
         - `RoleAndScopeGuard`: verifies actor possesses required desk role and matching org hierarchy.
         - `ConvergenceJoinGuard`: verifies 4 statutory pillars before payment batch release.
         - `GeodesicDemarcationGuard`: verifies boundary perimeter closure $\le 0.50\text{ m}$.
    3. In `src/core/workflow/spine/engine.ts`:
       - Implement `WorkflowSpineEngine`:
         - `getOrCreateProcess(entityType, entityId, moduleCode, flowCode, creatorUserId, initialContext)`: atomic upsert.
         - `executeTransition(processId, payload)`:
           - Executes inside database transaction (`ITransactionManager` or `prisma.$transaction`).
           - Acquires row lock `SELECT * FROM public.process WHERE process_id = $1 FOR UPDATE`.
           - Validates requested action against transition graph of the entity's registered `WorkflowStateMachine`.
           - Enforces BR-29: throws `WorkflowValidationError` if `comments.trim().length < 20`.
           - Evaluates edge guards fail-closed; aborts if any guard returns failure.
           - Appends record to `public.workflow_action`.
           - Updates `public.process` (`current_state`, `state_entered_ts`, `updated_ts`, `assigned_role`, `assigned_user_id`).
           - Emits domain event (`WORKFLOW_STATE_TRANSITIONED`, `OUTBOX_EVENT`).
    4. Write comprehensive unit test suite in `tests/unit/workflow/spine-engine.test.ts` asserting:
       - Successful forward transition with state advancement.
       - Rejection on invalid state transitions.
       - Rejection on comments shorter than 20 characters (BR-29).
       - Rejection when guard fails (e.g. unsatisfied checklist).
       - Proper recording of `workflow_action` audit row.

    AVOID: Dynamic SQL queries, bypass writes to `process.current_state`, or loose error throwing without typed Result/Error classes.
    USE: Clean Architecture domain logic, `nowEpoch()` for all timestamps, and typed Result patterns.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/spine-engine.test.ts
  </verify>
  <done>
    `WorkflowSpineEngine` and guards pass 100% of unit tests with zero regressions.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] ADR DEC-40 and BR-48 recorded in `.agent-memory/`; BR-29 hardened with 20-char rule.
- [ ] `db/migrations/M80_workflow_spine.sql` exists and `npx prisma validate` passes.
- [ ] `WorkflowSpineEngine` executes transitions under row-lock, evaluates guards, and asserts 20-char comments.
- [ ] Unit test suite `tests/unit/workflow/spine-engine.test.ts` passes.
</verification>

<success_criteria>
- [ ] All 3 tasks verified passing.
- [ ] Zero TypeScript compilation errors in new spine files.
- [ ] Database migration conforms strictly to DEC-1, DEC-6, DEC-7, and BR-29.
</success_criteria>
