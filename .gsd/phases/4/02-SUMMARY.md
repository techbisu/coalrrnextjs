# Plan 4.2 Summary: Desk Task Routing & Statutory Deadline Sweeps (N2, N4, N5)

**Phase:** 4 - Transactional Outbox & Desk Routing  
**Plan:** 02-PLAN.md (Wave 2)  
**Status:** Complete  

## Overview

Plan 4.2 successfully anchors mandatory checklist compliance items directly into operational desk inboxes in `public.workflow_task` using `TransitionRouter` tenant-scoping (DEC-16). It seeds XSS-sanitized notification templates for checklist actions and stage clearances (DEC-22). It authors and registers an automated background job (`checklistDeadlineSweep.job.ts`) in `JobDispatcherService` that performs statutory SLA deadline sweeps alerting assignees 15, 7, and 2 days prior to stage deadlines (DEC-5).

## Tasks Completed

| Task | Name | Changes | Commits |
|------|------|---------|---------|
| 1 | Desk Task Assignment & Unified Workflow Inbox Anchoring (N2) | Created `ChecklistTaskSpawnerService.ts`, exported `roleTier`/`usersForDesk` and added `resolveDeskForRole` to `TransitionRouter.ts`, integrated spawner into `TaskWorkflowEngine.spawnPhaseTasks`, updated `UpdateChecklistSubmissionUseCase.ts` to transition pending tasks to `COMPLETED` on submission, and authored `tests/unit/workflow/ChecklistDeskTaskRouting.test.ts`. | `4d7ac2e` |
| 2 | Notification Template Interpolation & XSS Sanitization (N4) | Seeded `CHECKLIST_ACTION_REQUIRED` and `CHECKLIST_STAGE_CLEARED` in `prisma/seed/notification_template.seed.ts`, authored migration `db/migrations/M76_checklist_notification_templates.sql`, and verified XSS escaping with unit tests in `tests/unit/core/notifications/ChecklistNotificationTemplates.test.ts`. | `09348ae` |
| 3 | Multi-Channel Statutory Reminder Dispatch and SLA Sweeps (N5) | Created `src/core/jobs/handlers/checklistDeadlineSweep.job.ts`, registered handler in `JobDispatcherService.jobHandlers`, and authored unit tests in `tests/unit/jobs/ChecklistDeadlineSweep.test.ts` verifying 15/7/2 day alerts, closed deadline exclusion, and reminder idempotency. | `78a8c93` |

## Commits

- `4d7ac2e`: `feat(phase-4): desk task assignment & unified workflow inbox anchoring`
- `09348ae`: `feat(phase-4): notification template interpolation & XSS sanitization`
- `78a8c93`: `feat(phase-4): multi-channel statutory reminder dispatch and SLA sweeps`

## Empirical Verification Proof

1. **Unit Test Suites (14/14 passing)**:
   ```bash
   npx vitest run tests/unit/workflow/ChecklistDeskTaskRouting.test.ts tests/unit/core/notifications/ChecklistNotificationTemplates.test.ts tests/unit/jobs/ChecklistDeadlineSweep.test.ts
   ```
   **Output:**
   ```text
   ✓ tests/unit/core/notifications/ChecklistNotificationTemplates.test.ts (4 tests) 16ms
   ✓ tests/unit/jobs/ChecklistDeadlineSweep.test.ts (5 tests) 41ms
   ✓ tests/unit/workflow/ChecklistDeskTaskRouting.test.ts (5 tests) 33ms

   Test Files  3 passed (3)
        Tests  14 passed (14)
     Duration  19.85s
   ```

2. **TypeScript Compilation Check**:
   ```bash
   npx tsc --noEmit
   ```
   **Output:**
   ```text
   Command exited with code 0 (0 errors).
   ```

## Deviations & Invariants Upheld

- **DEC-5 (JobDispatcherService)**: `checklistDeadlineSweep.job.ts` uses `JobDispatcherService` to enqueue `dispatchNotification` rather than invoking notification drivers inline.
- **DEC-6 & DEC-16 (Unified Workflow Inbox)**: Checklist compliance tasks are stored directly in `public.workflow_task` using canonical `task_type = 'CHECKLIST'` and `TransitionRouter` scoping (`UNIT`, `AREA`, `HQ`), properly handling vacant desks when no qualified officer is mapped.
- **DEC-22 (XSS Sanitization & Outbox)**: `TemplateEngine.compile` provides double-brace HTML entity escaping for notification bodies; domain events are emitted via `EventBus.publish`.
