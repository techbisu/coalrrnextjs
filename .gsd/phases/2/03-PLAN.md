---
phase: 2
plan: 3
wave: 3
gap_closure: false
depends_on:
  - "02"
files_modified:
  - src/core/checklist/usecases/GetChecklistStatusUseCase.ts
  - src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
  - src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts
  - tests/unit/core/checklist/ChecklistStatusPartitioning.test.ts
  - tests/unit/core/checklist/AdjacentMineVirtualRules.test.ts
  - tests/unit/core/checklist/BidirectionalInheritance.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "GetChecklistStatusUseCase partitions status into isCurrentStageComplete (active stage) and isCumulativeComplete (all historical stages)."
    - "ChecklistFullySatisfiedGuard evaluates isCurrentStageComplete to gate phase advance strictly on current phase items."
    - "Virtual adjacent mine rules persist under genuine UUID chk_id and store context_id in respondent_context (DEC-6 compliance)."
    - "When UpdateChecklistSubmissionUseCase processes a rule with sync_to_parent = true, both child and parent submissions are upserted atomically with outbox events."
  artifacts:
    - "src/core/checklist/usecases/GetChecklistStatusUseCase.ts returns isCurrentStageComplete and isCumulativeComplete"
    - "src/core/checklist/usecases/GetChecklistStatusUseCase.ts preserves rule UUID chk_id without appending string suffixes"
    - "src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts accepts contextId/respondentContext and performs dual upsert on sync_to_parent"
    - "tests/unit/core/checklist/ChecklistStatusPartitioning.test.ts verifies partitioning"
    - "tests/unit/core/checklist/AdjacentMineVirtualRules.test.ts verifies UUID integrity and context_id isolation"
    - "tests/unit/core/checklist/BidirectionalInheritance.test.ts verifies child and parent dual persistence"
  key_links:
    - "ChecklistFullySatisfiedGuard inspects isCurrentStageComplete from GetChecklistStatusUseCase"
    - "UpdateChecklistSubmissionUseCase updates both child entity and parent entity on sync_to_parent"
---

# Plan 2.3: Staging Partitioning & Inheritance Hardening

<objective>
Harden checklist execution by partitioning checklist status into `isCurrentStageComplete` (active statutory stage only) and `isCumulativeComplete` (all historical stages), enforce cryptographic UUID integrity on virtual adjacent mine rules by eliminating string-mangled `chk_id`s and persisting `context_id` in `respondent_context`, and implement atomic bidirectional inheritance for child submissions with `sync_to_parent = true`.

Purpose: Prevents premature or blocked workflow transitions caused by unpartitioned staging (K8), eliminates database UUID type-cast crashes on virtual rules (K11), and guarantees parent-child compliance synchronization (K10).
Output: Partitioned status response, hardened virtual rule evaluator, bidirectional inheritance engine, and unit test suites.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- AGENTS.md
- src/core/checklist/usecases/GetChecklistStatusUseCase.ts
- src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
- src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts
- src/infrastructure/persistence/repositories/PrismaChecklistRepository.ts
- prisma/schema.prisma (checklist_submission model)
</context>

<tasks>

<task type="auto">
  <name>Partition checklist status calculation into isCurrentStageComplete and isCumulativeComplete</name>
  <files>
    src/core/checklist/usecases/GetChecklistStatusUseCase.ts
    src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts
    tests/unit/core/checklist/ChecklistStatusPartitioning.test.ts
  </files>
  <action>
    Partition checklist completion flags to decouple active-stage gating from cumulative audit:
    1. In `src/core/checklist/usecases/GetChecklistStatusUseCase.ts`:
       - During the rule evaluation loop, calculate two separate completion metrics:
         - `currentStageMandatoryUnsatisfied`: Count of mandatory items belonging to the current statutory stage (`ruleTargetStageCode === currentStatutoryStage.code` or `ruleStage.order === currentStageOrder`) where `!vIsSatisfied`.
         - `cumulativeMandatoryUnsatisfied`: Count of mandatory items across all visible stages up to and including the current stage where `!vIsSatisfied`.
       - Derive flags:
         - `const isCurrentStageComplete = currentStageMandatoryUnsatisfied === 0;`
         - `const isCumulativeComplete = cumulativeMandatoryUnsatisfied === 0;`
       - Update the returned DTO to include:
         ```ts
         return Result.ok({
           isComplete: isCurrentStageComplete, // Backward compatibility
           isCurrentStageComplete,
           isCumulativeComplete,
           currentStage: {
             code: currentStatutoryStage.code,
             label: currentStatutoryStage.label,
             stepOrder: currentStageOrder,
           },
           stages: visibleStages,
           items,
         });
         ```
    2. In `src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts`:
       - Update guard evaluation to inspect `status.isCurrentStageComplete`.
       - If `!status.isCurrentStageComplete`, fail the transition with missing items from the active stage.
    3. Author `tests/unit/core/checklist/ChecklistStatusPartitioning.test.ts`:
       - Test a scenario where Stage 1 items are satisfied, Stage 2 (active) has one unsatisfied mandatory item: assert `isCurrentStageComplete === false` and `isCumulativeComplete === false`.
       - Test a scenario where Stage 1 items are satisfied, Stage 2 (active) items are satisfied, but Stage 3 (future) has items: assert `isCurrentStageComplete === true` and `isCumulativeComplete === true`.

    AVOID: Using a single global isComplete flag that forces future/unrelated stage requirements into current phase transitions.
    USE: Explicitly partitioned isCurrentStageComplete and isCumulativeComplete.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/ChecklistStatusPartitioning.test.ts && npx tsc --noEmit</verify>
  <done>GetChecklistStatusUseCase cleanly partitions active and cumulative completeness, and ChecklistFullySatisfiedGuard evaluates the active stage.</done>
</task>

<task type="auto">
  <name>Harden Virtual Adjacent Mine rules with genuine rule UUID chk_id and respondent_context</name>
  <files>
    src/core/checklist/usecases/GetChecklistStatusUseCase.ts
    src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
    tests/unit/core/checklist/AdjacentMineVirtualRules.test.ts
  </files>
  <action>
    Enforce universal UUID integrity on virtual adjacent mine rules per DEC-6:
    1. In `src/core/checklist/usecases/GetChecklistStatusUseCase.ts`:
       - Remove string concatenation in line 440: `chk_id: `${(rule as any).chk_id || rule.id}_${cd}`` (which violates PostgreSQL UUID type constraints).
       - Ensure `vRule.chk_id` remains the authentic, genuine UUID of the underlying checklist rule:
         `const genuineChkId = (rule as any).chk_id || rule.id;`
       - Assign virtual identifier strictly for UI rendering key:
         `virtualKey: `${genuineChkId}_${cd}``
       - When querying matching submissions for an adjacent mine virtual rule:
         - Match submissions where `s.chk_id === genuineChkId` AND `((s.respondent_context as any)?.contextId === cd || (s.respondent_context as any)?.context_id === cd)`.
       - Populate `itemDTO.contextId = cd` and `itemDTO.ruleId = genuineChkId`.
    2. In `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`:
       - Add `contextId?: string` and `respondentContext?: Record<string, unknown>` to `UpdateChecklistSubmissionRequest`.
       - If `req.contextId` or `req.respondentContext?.context_id` is present, construct:
         `const respondent_context = { ...(req.respondentContext || {}), context_id: req.contextId || req.respondentContext?.context_id };`
       - Pass `respondent_context` into `this.repo.upsertSubmission`.
       - Validate that `targetChkId` is strictly verified as a valid UUID with `UUID_RE`.
    3. Author `tests/unit/core/checklist/AdjacentMineVirtualRules.test.ts`:
       - Test cloning of adjacent mine virtual rules across 2 adjacent mines (`MIN01`, `MIN02`).
       - Assert that `ruleId` and `chk_id` remain valid UUIDs.
       - Assert that submitting for `MIN01` does NOT mark `MIN02` as satisfied.
       - Assert that submissions persist with `respondent_context.context_id`.

    AVOID: Synthesizing non-UUID strings into `chk_id` (causes Postgres invalid UUID syntax error).
    USE: Base rule UUID for `chk_id` and store discriminator in `respondent_context.context_id`.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/AdjacentMineVirtualRules.test.ts && npx tsc --noEmit</verify>
  <done>Virtual adjacent mine rules preserve pure UUID chk_id, isolate submissions by respondent_context.context_id, and pass unit tests.</done>
</task>

<task type="auto">
  <name>Implement atomic bidirectional inheritance for child submissions with sync_to_parent</name>
  <files>
    src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
    tests/unit/core/checklist/BidirectionalInheritance.test.ts
  </files>
  <action>
    Harden parent-child checklist synchronization to update both entities atomically:
    1. In `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`:
       - Refactor lines 53-64 where `rule.sync_to_parent` previously diverted `targetType` and `targetId` away from the child entity:
         1. Always persist the child submission first:
            ```ts
            const childSubmission = await this.repo.upsertSubmission({
              chk_id: targetChkId,
              requirement_id: targetChkId,
              checkable_type: req.checkableType,
              checkable_id: req.checkableId,
              status: 'SUBMITTED',
              document_id: req.documentId,
              user_input: req.userInput,
              respondent_context,
              entry_by: req.userId,
            })
            ```
         2. Check `if (rule.sync_to_parent)`:
            - Parse `const syncConfig = rule.sync_to_parent as any;`
            - If `syncConfig.parent_type`:
              - Resolve parent entity context via `this.registry.getResolver(req.moduleCode).resolve(req.checkableId)`.
              - If `context.parentId`:
                - Upsert parent submission:
                  ```ts
                  await this.repo.upsertSubmission({
                    chk_id: targetChkId,
                    requirement_id: targetChkId,
                    checkable_type: syncConfig.parent_type,
                    checkable_id: context.parentId,
                    status: 'SUBMITTED',
                    document_id: req.documentId,
                    user_input: req.userInput,
                    respondent_context,
                    entry_by: req.userId,
                  })
                  ```
                - Dispatch `CHECKLIST_ITEM_SUBMITTED` for the parent entity via `EventBus.publish`:
                  `module: syncConfig.parent_module || 'project', entity_id: context.parentId, checkable_type: syncConfig.parent_type`
    2. Author `tests/unit/core/checklist/BidirectionalInheritance.test.ts`:
       - Test rule with `sync_to_parent: { parent_type: 'project' }`.
       - Verify `repo.upsertSubmission` is called for the child entity (`ACQ_LAND_SCHEDULE`, `prop_123`).
       - Verify `repo.upsertSubmission` is called for the parent entity (`project`, `proj_456`).
       - Verify `EventBus.publish` is dispatched for both entities.

    AVOID: Diverting submission away from the child entity when sync_to_parent is enabled.
    USE: Atomic dual persistence ensuring both child and parent contexts retain submitted records.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/BidirectionalInheritance.test.ts && npx tsc --noEmit</verify>
  <done>Bidirectional inheritance updates both child and parent entities atomically and emits synchronization events, verified by unit tests.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] GetChecklistStatusUseCase returns isCurrentStageComplete and isCumulativeComplete.
- [ ] Virtual adjacent mine rules use genuine UUID chk_id with context_id in respondent_context.
- [ ] UpdateChecklistSubmissionUseCase saves both child and parent submissions on sync_to_parent.
- [ ] All unit tests pass (`npx vitest run tests/unit/core/checklist/`).
- [ ] TypeScript compilation has zero errors (`npx tsc --noEmit`).
</verification>

<success_criteria>
- [ ] All tasks verified with runnable commands.
- [ ] Must-haves confirmed against codebase.
- [ ] Zero TypeScript errors.
</success_criteria>
