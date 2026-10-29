---
phase: 2
plan: 1
wave: 1
gap_closure: false
depends_on: []
files_modified:
  - src/core/events/event-registry.ts
  - src/core/jobs/handlers/processDomainEvent.job.ts
  - src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
  - src/infrastructure/di/modules/core.di.ts
  - src/app/actions/checklist.actions.ts
  - src/app/api/schedules/[id]/checklist/route.ts
  - tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts
  - tests/unit/actions/checklist.actions.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Checklist events (CHECKLIST_ITEM_SUBMITTED, CHECKLIST_STAGE_SATISFIED, CHECKLIST_UPDATED) are strongly typed and registered in KNOWN_EVENTS and EVENT_REGISTRY."
    - "UpdateChecklistSubmissionUseCase dispatches CHECKLIST_ITEM_SUBMITTED on submission and evaluates stage satisfaction to publish CHECKLIST_STAGE_SATISFIED."
    - "processDomainEvent.job.ts handles checklist events and logs activity in audit log."
    - "Server Actions and API routes delegate 100% of mutation logic to UpdateChecklistSubmissionUseCase with zero imperative workflow coupling."
  artifacts:
    - "src/core/events/event-registry.ts exports CHECKLIST_ITEM_SUBMITTED, CHECKLIST_STAGE_SATISFIED, CHECKLIST_UPDATED"
    - "src/core/jobs/handlers/processDomainEvent.job.ts registers handlers for all 3 checklist events"
    - "src/app/actions/checklist.actions.ts has lines 74-112 imperative LandAcqWorkflowService calls removed"
    - "tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts tests event dispatching"
  key_links:
    - "UpdateChecklistSubmissionUseCase calls EventBus.publish for transactional outbox dispatch"
    - "processDomainEvent.job.ts routes incoming outbox events to registered handlers"
---

# Plan 2.1: Event Registry & Domain Event Dispatches

<objective>
Register typed checklist domain events (`CHECKLIST_ITEM_SUBMITTED`, `CHECKLIST_STAGE_SATISFIED`, `CHECKLIST_UPDATED`) in `event-registry.ts`, refactor `UpdateChecklistSubmissionUseCase` to evaluate stage satisfaction internally and publish transactional domain events via `EventBus.publish`, wire event handlers in `processDomainEvent.job.ts`, and purge imperative workflow bypasses from Server Actions and REST API routes in strict conformance with Clean Architecture (DEC-2) and Outbox discipline (DEC-22).

Purpose: Eliminates hardcoded procedural workflow coupling in the UI layer and transitions checklist completion to an asynchronous, event-driven architecture.
Output: Registered event types, event-emitting use case, domain event worker handlers, and sanitized Server Actions.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- AGENTS.md
- src/core/events/event-registry.ts
- src/core/jobs/handlers/processDomainEvent.job.ts
- src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
- src/infrastructure/di/modules/core.di.ts
- src/app/actions/checklist.actions.ts
- src/app/api/schedules/[id]/checklist/route.ts
- tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts
</context>

<tasks>

<task type="auto">
  <name>Register checklist domain events in event-registry.ts and wire handlers in processDomainEvent.job.ts</name>
  <files>
    src/core/events/event-registry.ts
    src/core/jobs/handlers/processDomainEvent.job.ts
  </files>
  <action>
    Define and register checklist lifecycle events in the Single Source of Truth (SSoT) event registry:
    1. In `src/core/events/event-registry.ts`:
       - Add to `KNOWN_EVENTS`:
         - `CHECKLIST_ITEM_SUBMITTED: 'CHECKLIST_ITEM_SUBMITTED'`
         - `CHECKLIST_STAGE_SATISFIED: 'CHECKLIST_STAGE_SATISFIED'`
         - `CHECKLIST_UPDATED: 'CHECKLIST_UPDATED'`
       - Define typed payload interfaces:
         - `ChecklistItemSubmittedPayload`: `{ chk_id: string; checkable_type: string; checkable_id: string; status: string; document_id?: string; user_id?: string; module_code?: string; }`
         - `ChecklistStageSatisfiedPayload`: `{ stage_code: string; checkable_type: string; checkable_id: string; user_id?: string; module_code?: string; }`
         - `ChecklistUpdatedPayload`: `{ checkable_type: string; checkable_id: string; module_code?: string; timestamp: number; }`
       - Register definitions in `EVENT_REGISTRY`:
         - `CHECKLIST_ITEM_SUBMITTED`: module `'checklist'`, category `'DOMAIN'`, delivery `'REACTION_SUBSCRIBED'`, sseBroadcast: true, description: 'Fired when an individual checklist item submission is recorded'
         - `CHECKLIST_STAGE_SATISFIED`: module `'checklist'`, category `'WORKFLOW'`, delivery `'REACTION_SUBSCRIBED'`, sseBroadcast: true, description: 'Fired when all mandatory checklist items in a stage are satisfied'
         - `CHECKLIST_UPDATED`: module `'checklist'`, category `'DOMAIN'`, delivery `'IN_TX_NOTIFY_ONLY'`, sseBroadcast: true, description: 'Broadcasts checklist status refresh to client workspaces'
    2. In `src/core/jobs/handlers/processDomainEvent.job.ts`:
       - Implement `handleChecklistItemSubmitted` handler: logs audit trail via `Audit.logCustomAction` and broadcasts SSE update.
       - Implement `handleChecklistStageSatisfied` handler: logs audit trail and prepares for workflow task completion.
       - Register `CHECKLIST_ITEM_SUBMITTED`, `CHECKLIST_STAGE_SATISFIED`, `CHECKLIST_UPDATED` in `domainEventRegistry`.

    AVOID: Unregistered loose strings in event payloads or missing subscriber warnings in processDomainEvent.job.
    USE: Canonical KNOWN_EVENTS constants and typed definitions in EVENT_REGISTRY.
  </action>
  <verify>npx vitest run tests/unit/core/events/event-registry.test.ts tests/unit/jobs/processDomainEvent.test.ts && npx tsc --noEmit</verify>
  <done>Checklist domain events are exported from event-registry.ts, registered in EVENT_REGISTRY, handled in processDomainEvent.job.ts, and TypeScript compiles cleanly.</done>
</task>

<task type="auto">
  <name>Refactor UpdateChecklistSubmissionUseCase to evaluate stage satisfaction & publish domain events</name>
  <files>
    src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
    src/infrastructure/di/modules/core.di.ts
    tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts
  </files>
  <action>
    Enhance UpdateChecklistSubmissionUseCase to publish events and evaluate stage satisfaction internally:
    1. In `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`:
       - Import `EventBus` from `@/core/notifications/EventBus` and `KNOWN_EVENTS` from `@/core/events/event-registry`.
       - Inject `getChecklistStatusUseCase` via constructor (or provide optional dependency / lazy-loader to prevent circular DI).
       - After successful submission persistence via `this.repo.upsertSubmission`:
         a. Publish `CHECKLIST_ITEM_SUBMITTED` via `EventBus.publish`:
            ```ts
            await EventBus.publish({
              event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
              module: req.moduleCode,
              entity_id: req.checkableId,
              user_id: req.userId,
              data: {
                chk_id: targetChkId,
                checkable_type: req.checkableType,
                checkable_id: req.checkableId,
                status: 'SUBMITTED',
                document_id: req.documentId,
              },
            })
            ```
         b. Evaluate internal stage satisfaction:
            - Execute `getChecklistStatusUseCase.execute({ moduleCode: req.moduleCode, checkableType: req.checkableType, checkableId: req.checkableId })`.
            - If status is successful, check if all mandatory items in the current stage are satisfied.
            - If satisfied, publish `CHECKLIST_STAGE_SATISFIED` via `EventBus.publish`:
              ```ts
              await EventBus.publish({
                event_name: KNOWN_EVENTS.CHECKLIST_STAGE_SATISFIED,
                module: req.moduleCode,
                entity_id: req.checkableId,
                user_id: req.userId,
                data: {
                  stage_code: status.currentStage?.code,
                  checkable_type: req.checkableType,
                  checkable_id: req.checkableId,
                },
              })
              ```
         c. Also publish `CHECKLIST_UPDATED` for real-time workspace synchronization.
    2. In `src/infrastructure/di/modules/core.di.ts`:
       - Pass `getChecklistStatusUseCase` to `UpdateChecklistSubmissionUseCase` constructor or setter.
    3. In `tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts`:
       - Mock `EventBus.publish` and verify that `CHECKLIST_ITEM_SUBMITTED` is published on submission.
       - Verify that `CHECKLIST_STAGE_SATISFIED` is published when all mandatory items are satisfied.

    AVOID: Calling LandAcqWorkflowService directly inside the use case (violates DEC-2 and modularity).
    USE: EventBus.publish for transactional outbox dispatching.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts && npx tsc --noEmit</verify>
  <done>UpdateChecklistSubmissionUseCase emits CHECKLIST_ITEM_SUBMITTED and CHECKLIST_STAGE_SATISFIED domain events via EventBus, verified by passing unit tests.</done>
</task>

<task type="auto">
  <name>Purge imperative workflow hooks from Server Actions and route handlers</name>
  <files>
    src/app/actions/checklist.actions.ts
    src/app/api/schedules/[id]/checklist/route.ts
    tests/unit/actions/checklist.actions.test.ts
  </files>
  <action>
    Enforce single-source delegation by purging manual workflow logic from UI actions and API routes:
    1. In `src/app/actions/checklist.actions.ts`:
       - In `updateChecklistSubmission`:
         - Delete lines 74-112 containing the manual query to `getChecklistStatusUseCase` and imperative call to `LandAcqWorkflowService.onChecklistSatisfied`.
         - The function must strictly perform:
           1. Auth session validation (`getCurrentUser`)
           2. Zod validation (`UpdateSubmissionSchema.safeParse`)
           3. Module normalization (`normalizeModuleCode`)
           4. Delegation to `Container.updateChecklistSubmissionUseCase.execute(...)`
           5. Return use case result value
    2. In `src/app/api/schedules/[id]/checklist/route.ts`:
       - In `PATCH`:
         - Stop calling legacy `updateChecklistItemUseCase`.
         - Replace with `updateChecklistSubmissionUseCase.execute({ moduleCode: MODULE_CODES.LAND_SCHEDULE, checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, checkableId: id, chk_id: body.itemKey, requirementId: body.itemKey, userId: String(user.id) })`.
    3. In `tests/unit/actions/checklist.actions.test.ts`:
       - Verify `updateChecklistSubmission` Server Action delegates directly to `updateChecklistSubmissionUseCase` without invoking `LandAcqWorkflowService`.

    AVOID: Scattering workflow side-effects inside Server Actions or route handlers.
    USE: 100% delegation to UpdateChecklistSubmissionUseCase.
  </action>
  <verify>npx vitest run tests/unit/actions/checklist.actions.test.ts && npx tsc --noEmit</verify>
  <done>Server Actions and route handlers are clean delegation proxies to the use case with zero imperative workflow calls, verified by unit tests.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] Checklist events are in KNOWN_EVENTS and EVENT_REGISTRY in `src/core/events/event-registry.ts`.
- [ ] UpdateChecklistSubmissionUseCase dispatches CHECKLIST_ITEM_SUBMITTED and evaluates stage satisfaction.
- [ ] No direct LandAcqWorkflowService calls remain in `src/app/actions/checklist.actions.ts`.
- [ ] `tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts` passes.
- [ ] TypeScript compilation has zero errors (`npx tsc --noEmit`).
</verification>

<success_criteria>
- [ ] All tasks verified with runnable commands.
- [ ] Must-haves confirmed against codebase.
- [ ] Zero TypeScript errors.
</success_criteria>
