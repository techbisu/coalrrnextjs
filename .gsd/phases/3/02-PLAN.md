---
phase: 3
plan: 2
wave: 2
gap_closure: false
depends_on:
  - "01"
files_modified:
  - src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
  - src/modules/document-engine/application/use-cases/GetDocumentInstancesUseCase.ts
  - src/shared/schemas/document-instance.schema.ts
  - src/app/api/document-engine/instances/route.ts
  - src/core/document-requirement/DocumentSignatureRequirementResolver.ts
  - src/shared/schemas/dynamic-form.schema.ts
  - src/modules/document-engine/application/use-cases/SaveDocumentFormUseCase.ts
  - src/modules/document-engine/application/utils/validation.ts
  - tests/unit/core/checklist/MultiTargetContextAdapter.test.ts
  - tests/unit/core/document-requirement/DocumentSignatureRequirementResolver.test.ts
  - tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Multi-target contextId is strictly persisted to document_instance.context_id and checklist_submission.respondent_context for multi-colliery Form-VII dockets (D2)."
    - "DocumentSignatureRequirementResolver eliminates fuzzy STATE_ALIASES and matches exact canonical state_code values from public.workflow_states per DEC-21 (D3)."
    - "SaveDocumentFormUseCase builds dynamic Zod schema from document_template_field at runtime, runs safeParse(), and rejects invalid payloads with translation keys per validation.md (D4)."
  artifacts:
    - "src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts preserves contextId in respondent_context on auto-complete"
    - "src/modules/document-engine/application/use-cases/GetDocumentInstancesUseCase.ts accepts contextId in DTO"
    - "src/core/document-requirement/DocumentSignatureRequirementResolver.ts removes fuzzy STATE_ALIASES"
    - "src/shared/schemas/dynamic-form.schema.ts exports buildDynamicFormSchema using translation-key zod errors"
    - "src/modules/document-engine/application/use-cases/SaveDocumentFormUseCase.ts enforces strict validation failures via safeParse"
    - "tests/unit/core/checklist/MultiTargetContextAdapter.test.ts verifies multi-colliery context isolation"
    - "tests/unit/core/document-requirement/DocumentSignatureRequirementResolver.test.ts verifies canonical state matching"
    - "tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts verifies dynamic form validation"
  key_links:
    - "GeneratedDocumentChecklistAdapter passes contextId to repository queries and submission respondent_context"
    - "DocumentSignatureRequirementResolver matches template signature workflow_state against canonical FSM state codes"
    - "SaveDocumentFormUseCase resolves runtime template fields into Zod schema and enforces safeParse"
---

# Plan 3.2: Multi-Target Context & Dynamic Signature Rules

<objective>
Enable robust multi-target context isolation for adjacent-mine Form-VII document instances and submissions (D2), refactor `DocumentSignatureRequirementResolver` to match exact canonical `state_code` values from `public.workflow_states` instead of heuristic `STATE_ALIASES` (D3), and implement dynamic runtime Zod schema validation in `SaveDocumentFormUseCase` adhering to `validation.md` (D4).

Purpose: Prevents data cross-contamination between colliery dockets, eliminates state naming divergence in digital signature requirements, and enforces strict server-side validation on document forms.
Output: Context-aware document instance management, database-driven canonical signature resolver, and shared dynamic Zod schema validator.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- AGENTS.md
- src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
- src/modules/document-engine/application/use-cases/GetDocumentInstancesUseCase.ts
- src/shared/schemas/document-instance.schema.ts
- src/core/document-requirement/DocumentSignatureRequirementResolver.ts
- src/modules/document-engine/application/use-cases/SaveDocumentFormUseCase.ts
- src/modules/document-engine/application/utils/validation.ts
</context>

<tasks>

<task type="auto">
  <name>Propagate multi-target contextId through document instances and checklist submissions (D2)</name>
  <files>
    src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts
    src/modules/document-engine/application/use-cases/GetDocumentInstancesUseCase.ts
    src/shared/schemas/document-instance.schema.ts
    src/app/api/document-engine/instances/route.ts
    tests/unit/core/checklist/MultiTargetContextAdapter.test.ts
  </files>
  <action>
    Ensure multi-colliery adjacent mine contexts (e.g. Form-VII dockets) maintain strict context isolation:
    1. In `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`:
       - When auto-completing a checklist submission in `resolveStatusWithContext` (line 255):
         Ensure `respondent_context` is populated when `contextId` is present:
         ```ts
         respondent_context: contextId ? { context_id: contextId, contextId } : undefined
         ```
       - Ensure `findLatestByTemplateAndApplication(templateCode, checkableId, contextId)` correctly retrieves the exact instance scoped to `context_id`.
    2. In `src/modules/document-engine/application/use-cases/GetDocumentInstancesUseCase.ts`:
       - Extend `GetDocumentInstancesDTO` with `contextId?: string`.
       - When `contextId` is provided, filter or query document instances where `context_id === contextId`.
    3. In `src/shared/schemas/document-instance.schema.ts`:
       - Add optional `context_id: z.string().optional()` to `getDocumentInstancesQuerySchema`.
    4. In `src/app/api/document-engine/instances/route.ts`:
       - Extract `context_id` from parsed query params and forward to `getDocumentInstancesUseCase.execute({ templateCode, applicationId, contextId })`.
    5. In `tests/unit/core/checklist/MultiTargetContextAdapter.test.ts`:
       - Test: Multiple adjacent colliery dockets (Mine-01 and Mine-02) maintain isolated document instances and submissions for the same proposal.
       - Test: Auto-completing Mine-01 does not mark Mine-02 complete until Mine-02's document instance is also generated and signed.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/MultiTargetContextAdapter.test.ts && npx tsc --noEmit</verify>
  <done>Multi-target contextId cleanly routes and persists across document instances and checklist submissions; test suite passes.</done>
</task>

<task type="auto">
  <name>Refactor DocumentSignatureRequirementResolver to exact canonical state_code matching (D3)</name>
  <files>
    src/core/document-requirement/DocumentSignatureRequirementResolver.ts
    tests/unit/core/document-requirement/DocumentSignatureRequirementResolver.test.ts
  </files>
  <action>
    Eliminate fuzzy state aliases and bind signature requirements strictly to canonical state codes:
    1. In `src/core/document-requirement/DocumentSignatureRequirementResolver.ts`:
       - Delete the fuzzy `STATE_ALIASES` dictionary (lines 213-220+).
       - Per DEC-21, align state evaluation with canonical `state_code` identifiers from `public.workflow_states` / `src/core/workflow/config/workflow-states.config.ts`.
       - In `resolve(templateCode, signatureDataJson, currentState, fallbackRules)`:
         - A rule applies to the current stage if:
           1. `rule.workflow_state === null` (universal signature rule), OR
           2. `rule.workflow_state.trim().toLowerCase() === currentState.trim().toLowerCase()` (exact canonical state match).
         - Mode-affinity resolution:
           - Extract canonical mode prefix from `currentState` (`CBA_`, `DP_`, `RFCTLARR_`, `POSS_`, `COMP_PAYROLL_`, `RNR_PAYROLL_`).
           - Rank candidate rules: rank 0 (exact state match), rank 1 (same mode prefix), rank 2 (universal null), rank 3 (foreign mode).
           - Sort ties by `display_order`.
    2. Create `tests/unit/core/document-requirement/DocumentSignatureRequirementResolver.test.ts`:
       - Test: exact state code matching (`CBA_PREPARATION` matches rule with `workflow_state: 'CBA_PREPARATION'`).
       - Test: rejection of mismatched states (rule for `CBA_UNIT_VERIFICATION` does not apply during `CBA_PREPARATION`).
       - Test: universal rules (`workflow_state: null`) apply across all states.
       - Test: verify zero fuzzy alias leaks (e.g. 'drafting' does not accidentally activate non-canonical states).
  </action>
  <verify>npx vitest run tests/unit/core/document-requirement/DocumentSignatureRequirementResolver.test.ts && npx tsc --noEmit</verify>
  <done>DocumentSignatureRequirementResolver enforces exact canonical workflow state matching without fuzzy aliases; tests pass.</done>
</task>

<task type="auto">
  <name>Implement dynamic Zod schema validation in SaveDocumentFormUseCase (D4)</name>
  <files>
    src/shared/schemas/dynamic-form.schema.ts
    src/modules/document-engine/application/use-cases/SaveDocumentFormUseCase.ts
    src/modules/document-engine/application/utils/validation.ts
    tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts
  </files>
  <action>
    Implement strict runtime dynamic form validation adhering to `validation.md`:
    1. Create `src/shared/schemas/dynamic-form.schema.ts`:
       - Define `DynamicFormFieldDefinition`: `{ field_key: string; label: string; field_type: string; is_required: boolean; show_if?: any; options?: any; }`.
       - Implement `buildDynamicFormSchema(fields: DynamicFormFieldDefinition[], currentFormData?: Record<string, any>): z.ZodObject<any>`:
         - Support field types: `text`, `textarea`, `number`, `select`, `date`, `checkbox`, `file`.
         - Evaluate `show_if` conditions: if condition is false in current form data, mark field optional; if true and `is_required === true`, apply mandatory constraints.
         - Use translation keys for error messages: `'validation.required'`, `'validation.invalid_number'`, `'validation.invalid_date'`, `'validation.file_required'`.
         - Ban `.parse()` — callers must use `.safeParse()`.
    2. In `src/modules/document-engine/application/use-cases/SaveDocumentFormUseCase.ts`:
       - Replace legacy schema construction with `buildDynamicFormSchema(template.fields, formData)`.
       - Run `const parseResult = schema.safeParse(formData)`.
       - CRITICAL FIX: If `!parseResult.success`, DO NOT silently proceed! Return:
         `return Fail(parseResult.error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', '))`.
       - If valid, use `parseResult.data` to detect content changes and invalidate prior signatures if mutated (BR-27).
    3. In `src/modules/document-engine/application/utils/validation.ts`:
       - Re-export `buildDynamicFormSchema` and `evaluateConditions` to maintain backward compatibility.
    4. Create `tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts`:
       - Test: valid form payload saves successfully.
       - Test: missing required field returns Fail with `'validation.required'`.
       - Test: show_if condition hiding field makes it optional.
       - Test: invalid number format fails validation.
       - Test: content modification invalidates existing signatures and marks pdf_status 'STALE'.
  </action>
  <verify>npx vitest run tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts && npx tsc --noEmit</verify>
  <done>Dynamic Zod validation runs on server via safeParse, rejects invalid form submissions loudly, and invalidates signatures on content change.</done>
</task>

</tasks>
