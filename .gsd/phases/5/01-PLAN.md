---
phase: 5
plan: "01"
wave: 1
depends_on: []
files_modified:
  - src/core/workflow/TaskWorkflowEngine.ts
  - src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
  - src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
  - src/core/checklist/services/ChecklistIntegrityService.ts
  - tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Workflow transitions in TaskWorkflowEngine capture a structured checklist compliance snapshot (applicable, satisfied, missing items) and store it in workflow_routing_action.route_snapshot and dispatch audit.activity_log."
    - "Checklist submissions (both user submissions and system auto-completions) write structured immutable audit logs to audit.activity_log."
    - "Every checklist submission generates a deterministic SHA-256 cryptographic hash (submission_hash) over its canonical payload preventing non-repudiation and detecting tampering."
    - "Checklist submission requests validate caller user organization scope (BR-23) via UserScopeService.buildEffectiveScope unless privileged."
  artifacts:
    - "src/core/checklist/services/ChecklistIntegrityService.ts implements deterministic SHA-256 hashing and tamper verification."
    - "src/core/workflow/TaskWorkflowEngine.ts snapshots checklist status during transitionPhase and persists into workflow_routing_action."
    - "src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts computes submission_hash, validates BR-23 org scope, and records audit logs."
    - "src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts records audit logs and submission hashes on auto-completion and status reset."
    - "tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts passes 100%."
---

# Plan 5.1: Immutable Audit Activity Logging & Cryptographic Seals (K19, K20)

<objective>
Implement immutable audit activity logging across all checklist operations and workflow transitions (K19), and enforce cryptographic tamper evidence via deterministic SHA-256 submission hashes paired with statutory organization scope validation (K20, BR-23).

Purpose: Guarantee complete evidentiary non-repudiation for statutory audits and vigilance enquiries by persisting structured snapshots on workflow transitions and sealing every checklist submission with a cryptographic hash and organization scope gate.
Output: ChecklistIntegrityService, audit-instrumented workflow and submission use cases, and comprehensive unit tests.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- src/core/workflow/TaskWorkflowEngine.ts
- src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
- src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
- src/core/audit/services/AuditService.ts
- src/core/authorization/services/UserScopeService.ts
- src/core/authorization/utils/auth-user-guards.ts
- src/core/config/module-codes.config.ts
- src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts
</context>

<tasks>

<task type="auto">
  <name>Audit Activity Logging & Workflow Routing Snapshot Integration (K19)</name>
  <files>
    src/core/workflow/TaskWorkflowEngine.ts
    src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
    src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
    tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts
  </files>
  <action>
    Enforce structured audit logging and compliance snapshot capture across checklist operations and workflow phase transitions per K19.

    Steps:
    1. Update `src/core/workflow/TaskWorkflowEngine.ts`:
       - In `transitionPhase()`: After evaluating `checklistFullySatisfiedGuard.checkPhaseChecklistRequirement()` and updating `process_instance`, capture a complete compliance snapshot:
         - Resolve checklist status via `checklistFullySatisfiedGuard.getStatusService()` or `getChecklistStatusUseCase.execute({ moduleCode, checkableType, checkableId })`.
         - Extract snapshot object: `{ stage_code: fromPhase, target_stage: payload.targetPhase, applicable_mandatory_items: mandatoryItemsCount, satisfied_mandatory_items: satisfiedItemsCount, missing_items: missingItemsList, evaluated_at: new Date().toISOString() }`.
         - Persist or update `public.workflow_routing_action` row for this phase transition with `route_snapshot: { ...(existingSnapshot || {}), checklist_snapshot: snapshot }`.
         - Dispatch custom audit activity via `AuditService.logCustomAction({ activity: 'CHECKLIST_PHASE_TRANSITION_SNAPSHOT', userId: String(payload.actorUserId), metadata: { instanceId: payload.instanceId, entityType: instance.entity_type, entityId: instance.entity_id, fromPhase, toPhase: payload.targetPhase, checklist_snapshot: snapshot } })`.
    2. Update `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`:
       - Resolve `AuditService` (via `import { Audit } from '@/core/audit/services/AuditService'`).
       - On successful submission upsert inside `runInTransaction`:
         - Call `Audit.logCustomAction({ activity: 'CHECKLIST_SUBMITTED', userId: req.userId, ... })` with structured payload: `{ chkId: targetChkId, checkableType: req.checkableType, checkableId: req.checkableId, documentId: req.documentId, status: 'SUBMITTED', submissionHash: hash, isInherited: false }`.
         - When `sync_to_parent` runs, call `Audit.logCustomAction({ activity: 'CHECKLIST_SUBMITTED', userId: req.userId, ... })` with `{ ..., isInherited: true, parentType: syncConfig.parent_type, parentId: context.parentId }`.
    3. Update `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`:
       - When auto-completing a submission in `resolveStatusWithContext`: call `Audit.logCustomAction({ activity: 'CHECKLIST_AUTO_COMPLETED', userId: 'system', ... })` with template code, document instance id, and generated doc id.
       - When resetting submission to `PENDING` (on instance deletion, void, or return): call `Audit.logCustomAction({ activity: 'CHECKLIST_RESET_PENDING', userId: 'system', ... })`.
    4. Author test scaffold in `tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts`:
       - Assert that executing `UpdateChecklistSubmissionUseCase` triggers `Audit.logCustomAction` with `CHECKLIST_SUBMITTED` containing all structured metadata.
       - Assert that `TaskWorkflowEngine.transitionPhase()` captures and attaches `checklist_snapshot` to `workflow_routing_action.route_snapshot`.

    AVOID: Omitting audit dispatches when running inside transactions or silently swallowing audit errors without logging.
    USE: Centralized `AuditService.logCustomAction()` which delegates to `JobDispatcherService` (DEC-5).
  </action>
  <verify>
    npx vitest run tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts
  </verify>
  <done>
    All checklist submissions and workflow transitions record structured audit trails in `audit.activity_log` and persist snapshots into `workflow_routing_action.route_snapshot`.
  </done>
</task>

<task type="auto">
  <name>Deterministic Submission Hash & Statutory User Scope Validation (K20, BR-23)</name>
  <files>
    src/core/checklist/services/ChecklistIntegrityService.ts
    src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
    src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
    tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts
  </files>
  <action>
    Implement cryptographic tamper evidence via deterministic SHA-256 submission hashing and enforce statutory user scope validation (BR-23).

    Steps:
    1. Create `src/core/checklist/services/ChecklistIntegrityService.ts`:
       - `computeSubmissionHash(payload: { chkId: string; checkableType: string; checkableId: string; documentId?: string | null; userInput?: any; respondentContext?: any; entryBy: string; timestamp?: number | string | Date }): string`:
         - Normalizes the input object by sorting JSON keys recursively to ensure deterministic serialization.
         - Computes `crypto.createHash('sha256').update(canonicalJson).digest('hex')`.
         - Returns the 64-character hex hash string.
       - `verifySubmissionHash(submission: { chkId: string; checkableType: string; checkableId: string; documentId?: string | null; userInput?: any; respondentContext?: any; entryBy: string; timestamp?: any; submissionHash?: string }): boolean`:
         - Recomputes the expected hash using original submission values and compares in constant time against `submission.submissionHash` or `submission.user_input?.submission_hash`.
    2. Update `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`:
       - Compute `submission_hash` using `ChecklistIntegrityService.computeSubmissionHash()`.
       - Embed `submission_hash` inside `req.userInput` as `user_input.submission_hash` (and `submission_hash` at top level for forward compatibility).
       - Statutory Scope Gate (BR-23):
         - Import `isPrivileged` from `@/core/authorization/utils/auth-user-guards` and `UserScopeService` from `@/core/authorization/services/UserScopeService`.
         - If user context is provided (`req.userId`):
           - Check if user is privileged (`isPrivileged(user)`); if true, allow bypass.
           - If not privileged, fetch user's active org scope from `db.user_org_scope.findMany({ where: { user_id: Number(req.userId) } })` and construct `scope = UserScopeService.buildEffectiveScope(scopes)`.
           - If entity is `ACQ_LAND_SCHEDULE` (or proposal), load proposal's `area_cd` and `mine_cd`.
           - Validate scope: `scope.level === 'HQ'` || (`scope.level === 'AREA'` && `scope.areaIds.includes(proposal.area_cd)`) || (`scope.level === 'UNIT'` && `(scope.unitsByArea[proposal.area_cd] ?? []).includes(proposal.mine_cd)`).
           - If outside scope: return `Result.fail("Forbidden: entity is outside user's organization scope (BR-23)")`.
    3. Update `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`:
       - When auto-completing submissions, compute `submission_hash` with `entry_by: 'system'` and store in `user_input.submission_hash`.
    4. Author unit tests in `tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts`:
       - Test deterministic hash generation: identical payloads produce identical hash regardless of key order in `userInput`.
       - Test tamper detection: changing a single property in `userInput` or modifying `documentId` invalidates `verifySubmissionHash`.
       - Test BR-23 scope enforcement: in-scope unit/area officers succeed; out-of-scope officers are rejected with 403 / failure; privileged admins bypass.

    AVOID: Calling `JSON.stringify` directly without canonical key sorting, because key insertion order differs across engines and causes false-positive tamper warnings.
    USE: Canonical recursive key sorting and `crypto.createHash('sha256')`.
  </action>
  <verify>
    npx vitest run tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts
  </verify>
  <done>
    Deterministic SHA-256 hash generated on every checklist submission; tamper detection verified; BR-23 organization scope gate rejects unauthorized users.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts` passes 100%.
- [ ] Workflow transitions record checklist snapshots in `workflow_routing_action.route_snapshot`.
- [ ] Submissions calculate deterministic SHA-256 hashes and reject tampered data.
- [ ] Out-of-scope submissions are rejected per BR-23.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Must-haves confirmed.
- [ ] No regressions in existing checklist unit tests (`npx vitest run tests/unit/core/checklist/`).
</success_criteria>
