---
phase: 4
plan: "02"
wave: 2
depends_on: ["01"]
files_modified:
  - src/core/workflow/services/ChecklistTaskSpawnerService.ts
  - src/core/workflow/TaskWorkflowEngine.ts
  - src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
  - prisma/seed/notification_template.seed.ts
  - db/migrations/M76_checklist_notification_templates.sql
  - src/core/jobs/handlers/checklistDeadlineSweep.job.ts
  - src/core/jobs/services/JobDispatcherService.ts
  - tests/unit/workflow/ChecklistDeskTaskRouting.test.ts
  - tests/unit/core/notifications/ChecklistNotificationTemplates.test.ts
  - tests/unit/jobs/ChecklistDeadlineSweep.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Mandatory checklist items configured with input_schema.required_role automatically spawn desk review/action tasks in public.workflow_task (DEC-16)."
    - "Desk task assignment scopes (UNIT, AREA, HQ) are resolved in tenant scope via TransitionRouter without hardcoded user IDs."
    - "Submitting a checklist requirement completes the corresponding pending workflow_task."
    - "Notification templates CHECKLIST_ACTION_REQUIRED and CHECKLIST_STAGE_CLEARED are seeded and interpolate variables {{entity_no}}, {{stage_label}}, and {{item_title}} with HTML entity escaping to prevent XSS (DEC-22)."
    - "Statutory deadline sweeps (checklistDeadlineSweep.job.ts) identify open checklist deadlines 15, 7, and 2 days before due dates and dispatch reminders via JobDispatcherService (DEC-5)."
  artifacts:
    - "src/core/workflow/services/ChecklistTaskSpawnerService.ts resolves required roles and spawns public.workflow_task rows."
    - "src/core/workflow/TaskWorkflowEngine.ts integrates checklist desk task spawning into spawnPhaseTasks."
    - "prisma/seed/notification_template.seed.ts seeds CHECKLIST_ACTION_REQUIRED and CHECKLIST_STAGE_CLEARED."
    - "db/migrations/M76_checklist_notification_templates.sql provides reviewed idempotent SQL migration."
    - "src/core/jobs/handlers/checklistDeadlineSweep.job.ts implements 15/7/2 day statutory deadline alerts."
    - "src/core/jobs/services/JobDispatcherService.ts registers checklistDeadlineSweep in jobHandlers."
    - "All unit tests in ChecklistDeskTaskRouting.test.ts, ChecklistNotificationTemplates.test.ts, and ChecklistDeadlineSweep.test.ts pass 100%."
---

# Plan 4.2: Desk Task Routing & Statutory Deadline Sweeps (N2, N4, N5)

<objective>
Anchor mandatory checklist compliance items to operational desk inboxes via `public.workflow_task` using `TransitionRouter` tenant-scoping (DEC-16). Seed secure, XSS-sanitized notification templates for checklist actions and stage clearances (DEC-22). Implement automated multi-channel statutory deadline sweeps (15, 7, and 2 days prior to stage deadlines) dispatched through `JobDispatcherService` (DEC-5).

Purpose: Guarantee that mandatory compliance verifications land on the correct colliery officer's desk, ensure automated deadline monitoring prevents statutory notice lapses, and deliver secure notification rendering.
Output: Checklist task spawner service, workflow engine integration, seeded notification templates, statutory deadline sweep background job, and test suites.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- src/domain/repositories/IWorkflowTaskRepository.ts
- src/core/workflow/services/TransitionRouter.ts
- src/core/workflow/TaskWorkflowEngine.ts
- src/core/checklist/usecases/GetChecklistStatusUseCase.ts
- src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
- src/core/notifications/services/TemplateEngine.ts
- prisma/seed/notification_template.seed.ts
- src/core/jobs/services/JobDispatcherService.ts
- src/core/jobs/handlers/compensationWindowSweep.job.ts
</context>

<tasks>

<task type="auto">
  <name>Desk Task Assignment & Unified Workflow Inbox Anchoring (N2)</name>
  <files>
    src/core/workflow/services/ChecklistTaskSpawnerService.ts
    src/core/workflow/TaskWorkflowEngine.ts
    src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
    tests/unit/workflow/ChecklistDeskTaskRouting.test.ts
  </files>
  <action>
    Anchor mandatory checklist items with `input_schema.required_role` directly into the unified workflow inbox in `public.workflow_task` (DEC-16).

    Steps:
    1. Create `src/core/workflow/services/ChecklistTaskSpawnerService.ts`:
       - Method `spawnTasksForChecklistStage(params: { processInstanceId: string; moduleCode: string; checkableType: string; checkableId: string; phaseCode: string; stageCode: string; actorUserId?: string | number })`:
       - Query active checklist rules for `moduleCode` where `is_mandatory = true` and `input_schema` contains `required_role`.
       - Map rules to the statutory stage/phase (using `mapRuleToStatutoryStage`).
       - For each matching rule:
         - Resolve desk routing via `TransitionRouter`: determine tier (`unit`, `area`, `hq`), entity scope (`areaCd`, `mineCd`), and qualified assignees.
         - Check existing `public.workflow_task` records to avoid duplicate spawns (`uq_workflow_task_phase_spawn` idempotency: matching `process_instance_id`, `phase_code`, `task_label`, `task_type='CHECKLIST'`, `status='PENDING'`).
         - Create `public.workflow_task`:
           - `process_instance_id`: instance ID
           - `task_type`: `'CHECKLIST'`
           - `task_label`: rule.title
           - `assigned_role`: rule.input_schema.required_role
           - `assigned_user_id`: primary assignee `userId` from desk router (or `null` if vacant desk)
           - `assignment_scope`: `{ level: desk.scope.level, areaCd: desk.scope.areaCd, mineCd: desk.scope.mineCd, vacant: desk.vacant }`
           - `phase_code`: `phaseCode`
           - `is_blocking`: true
           - `metadata_json`: `{ chk_id: rule.chk_id, chk_code: rule.chk_code, stage_code: stageCode, required_role: rule.input_schema.required_role }`
           - `status`: `'PENDING'`
    2. Integrate into `TaskWorkflowEngine.ts`:
       - In `spawnPhaseTasks`: call `ChecklistTaskSpawnerService.spawnTasksForChecklistStage` so checklist desk tasks spawn in lockstep with process step definitions when a phase initiates or advances.
    3. Update `UpdateChecklistSubmissionUseCase.ts`:
       - Upon successful submission of a checklist requirement, find the pending `workflow_task` matching `chk_id` / `chk_code` for that entity and update it: `status = 'COMPLETED'`, `completed_at = new Date()`, `completed_by = Number(req.userId)`.
    4. Author unit test `tests/unit/workflow/ChecklistDeskTaskRouting.test.ts`:
       - Verify mandatory checklist rules with `required_role` spawn scoped tasks in `public.workflow_task`.
       - Verify vacant desk handling when no user holds the role in that mine/area (`assigned_user_id: null`, `assignment_scope.vacant: true`).
       - Verify submission transitions the task to `COMPLETED`.

    AVOID: Fabricating role aliases or inventing custom inbox tables; all tasks must live in `public.workflow_task`.
    USE: Canonical `TransitionRouter` scoping and `public.workflow_task` (DEC-6, DEC-16).
  </action>
  <verify>
    npx vitest run tests/unit/workflow/ChecklistDeskTaskRouting.test.ts
  </verify>
  <done>
    Mandatory checklist items with `required_role` spawn scoped desk tasks in `public.workflow_task`; submission completes the task.
  </done>
</task>

<task type="auto">
  <name>Notification Template Interpolation & XSS Sanitization (N4)</name>
  <files>
    prisma/seed/notification_template.seed.ts
    db/migrations/M76_checklist_notification_templates.sql
    tests/unit/core/notifications/ChecklistNotificationTemplates.test.ts
  </files>
  <action>
    Seed and format `CHECKLIST_ACTION_REQUIRED` and `CHECKLIST_STAGE_CLEARED` notification templates with XSS-sanitized variable interpolation (DEC-22).

    Steps:
    1. Update `prisma/seed/notification_template.seed.ts`:
       - Add template `CHECKLIST_ACTION_REQUIRED`:
         - `channel`: `'IN_APP'`
         - `subject`: `Action Required: Checklist Item for {{entity_no}}`
         - `body`: `Action is required on checklist item "{{item_title}}" in stage {{stage_label}} for entity {{entity_no}}.`
         - `is_active`: true
       - Add template `CHECKLIST_STAGE_CLEARED`:
         - `channel`: `'IN_APP'`
         - `subject`: `Checklist Stage Cleared: {{stage_label}} for {{entity_no}}`
         - `body`: `All mandatory requirements for stage {{stage_label}} have been cleared for entity {{entity_no}}.`
         - `is_active`: true
    2. Create SQL migration `db/migrations/M76_checklist_notification_templates.sql`:
       - Provide idempotent `INSERT ... ON CONFLICT (code) DO UPDATE` for the two checklist templates to adhere to database migration rules.
    3. Author unit test `tests/unit/core/notifications/ChecklistNotificationTemplates.test.ts`:
       - Verify `TemplateEngine.compile` interpolates `{{entity_no}}`, `{{stage_label}}`, and `{{item_title}}`.
       - Verify XSS vectors (e.g. `<script>alert('xss')</script>`, `<img src=x onerror=...>`, `&`, quotes) in input values are securely escaped to HTML entities (`&lt;script&gt;...`).
       - Verify triple-brace `{{{var}}}` behavior and missing-key fallback safety.

    AVOID: Concatenating unescaped HTML or raw template strings into email/in-app notification bodies.
    USE: `TemplateEngine.compile()` with automatic double-brace HTML entity escaping (DEC-22).
  </action>
  <verify>
    npx vitest run tests/unit/core/notifications/ChecklistNotificationTemplates.test.ts
  </verify>
  <done>
    Notification templates seeded in database/seed registry; variable interpolation and XSS sanitization verified with passing tests.
  </done>
</task>

<task type="auto">
  <name>Multi-Channel Statutory Reminder Dispatch and SLA Sweeps (N5)</name>
  <files>
    src/core/jobs/handlers/checklistDeadlineSweep.job.ts
    src/core/jobs/services/JobDispatcherService.ts
    tests/unit/jobs/ChecklistDeadlineSweep.test.ts
  </files>
  <action>
    Author and register `checklistDeadlineSweep.job.ts` to execute periodic statutory deadline sweeps and alert desk assignees 15, 7, and 2 days before stage deadlines.

    Steps:
    1. Create `src/core/jobs/handlers/checklistDeadlineSweep.job.ts`:
       - Query active records in `public.deadline_tracker` where `closed_at IS NULL` and `deadline_type` represents a checklist stage deadline (e.g. `'CHECKLIST_STAGE_DEADLINE'`, `'STATUTORY_STAGE_DEADLINE'`).
       - Calculate calendar days remaining until `due_date`:
         - If `daysRemaining === 15`: milestone is 15-day warning.
         - If `daysRemaining === 7`: milestone is 7-day urgent reminder.
         - If `daysRemaining === 2`: milestone is 2-day critical deadline alert.
       - Idempotency guard: inspect tracker metadata (e.g. `meta.reminders_sent`) or `deadline_tracker.reminder_sent` to ensure only one reminder is dispatched per milestone threshold.
       - For matching records:
         - Resolve desk assignees / open `workflow_task` holders for the stage.
         - Publish domain event `CHECKLIST_DEADLINE_APPROACHING` via `EventBus.publish`:
           - `module`: entity module code
           - `entity_id`: tracker entity ID
           - `data`: `{ deadline_id, days_remaining, stage_code, due_date, milestone_tier }`
         - Enqueue notification dispatch via `JobDispatcherService` (`dispatchNotification`).
         - Log custom audit entry via `Audit.logCustomAction` (`activity: "STATUTORY_DEADLINE_SWEEP: dispatched ${milestone_tier} alert (${daysRemaining}d remaining)"`).
    2. Register in `JobDispatcherService.ts`:
       - Add `checklistDeadlineSweep: checklistDeadlineSweepJob` to `jobHandlers` registry.
    3. Author unit test `tests/unit/jobs/ChecklistDeadlineSweep.test.ts`:
       - Test 15-day, 7-day, and 2-day deadline detection.
       - Verify non-threshold dates (e.g. 10 days, 4 days) do not trigger spurious alerts.
       - Verify closed deadlines (`closed_at != null`) are skipped.
       - Verify reminder idempotency prevents duplicate notifications.

    AVOID: Calling notification drivers or queues directly inline in the sweep loop.
    USE: `JobDispatcherService` and `EventBus.publish` to honor DEC-5 and DEC-22.
  </action>
  <verify>
    npx vitest run tests/unit/jobs/ChecklistDeadlineSweep.test.ts
  </verify>
  <done>
    `checklistDeadlineSweep.job.ts` created and registered in `JobDispatcherService`; 15/7/2 day reminder logic tested and verified; audit logs created.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] Mandatory checklist items with `required_role` spawn scoped tasks in `public.workflow_task`.
- [ ] Submitting a checklist requirement completes the corresponding task.
- [ ] Notification templates `CHECKLIST_ACTION_REQUIRED` and `CHECKLIST_STAGE_CLEARED` are seeded and XSS-sanitized.
- [ ] `checklistDeadlineSweep.job.ts` alerts assignees 15, 7, and 2 days before stage deadlines.
- [ ] `checklistDeadlineSweep` is registered in `JobDispatcherService.jobHandlers`.
- [ ] All unit tests in `tests/unit/workflow/ChecklistDeskTaskRouting.test.ts`, `tests/unit/core/notifications/ChecklistNotificationTemplates.test.ts`, and `tests/unit/jobs/ChecklistDeadlineSweep.test.ts` pass.
- [ ] TypeScript compilation clean: `npx tsc --noEmit`.
</verification>

<success_criteria>
- [ ] 3 tasks completed and verified with executable commands.
- [ ] Must-haves confirmed.
- [ ] Zero TypeScript errors.
</success_criteria>

