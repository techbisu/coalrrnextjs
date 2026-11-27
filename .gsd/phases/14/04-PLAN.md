---
phase: 14
plan: "04"
type: execute
wave: 3
depends_on:
  - "14.02"
  - "14.03"
files_modified:
  - src/application/use-cases/possession/GenerateFormIvCertificateUseCase.ts
  - src/application/use-cases/possession/LockPossessionUseCase.ts
  - src/core/jobs/handlers/processDomainEvent.job.ts
  - tests/unit/possession/lock-possession.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "GenerateFormIvCertificateUseCase generates an actual FORM_IV_POSSESSION DOCX via DocumentGenerator + FormIVPossessionResolver and persists downloadable file_record + document_instance entries for CBA (Mode 1) and RFCTLARR (Mode 2), failing closed on generator/template errors instead of emitting fake DOC-FORM-IV-* IDs."
    - "Direct Purchase (Mode 6) sets handover_type = 'SYMBOLIC', validates registered sale deed reference (deed_reference), and explicitly skips FORM_IV_POSSESSION certificate generation."
    - "LockPossessionUseCase seals SIGNED_LOCKED conditionally via GenerateFormIvCertificateUseCase (CBA/RFCTLARR) or DP symbolic path and publishes POSSESSION_VERIFIED to EventBus carrying proposal_id, possession_id, acq_mode_id, schedule_ids, handover_type."
    - "processDomainEvent.job.ts POSSESSION_VERIFIED handler records POSSESSION_TAKEN milestone without swallowing errors or blocking DP proposals."
  artifacts:
    - "src/application/use-cases/possession/GenerateFormIvCertificateUseCase.ts"
    - "src/application/use-cases/possession/LockPossessionUseCase.ts"
    - "src/core/jobs/handlers/processDomainEvent.job.ts"
    - "tests/unit/possession/lock-possession.test.ts"
---

# Plan 14.04: Real Form-IV Certificate Generation, Conditional DP Skip & POSSESSION_VERIFIED EventBus Wiring

<objective>
Wire the real `GenerateFormIvCertificateUseCase` (`F6`) into `LockPossessionUseCase` with conditional Direct Purchase `SYMBOLIC` bypass (`F2`), remove all `DOC-FORM-IV-*` mock fallbacks, publish `POSSESSION_VERIFIED` to `EventBus` (`F4`), and ensure `processDomainEvent.job.ts` persists the milestone reliably across all modes.
</objective>

<context>
Load these files for context:
- .agent-memory/business-rules.md (BR-4, BR-33)
- src/core/config/module-codes.config.ts (ACQ_MODE_ID, MODULE_CODES, CHECKABLE_ENTITY_TYPES)
- src/application/use-cases/possession/GenerateFormIvCertificateUseCase.ts
- src/application/use-cases/possession/LockPossessionUseCase.ts
- src/modules/document-engine/application/resolvers/FormIVPossessionResolver.ts
- src/lib/engines/docx/generator.ts
- src/core/notifications/EventBus.ts
- src/core/jobs/handlers/processDomainEvent.job.ts
- tests/unit/possession/lock-possession.test.ts
</context>

<tasks>

<task type="auto">
  <name>Harden GenerateFormIvCertificateUseCase to generate & persist real DOCX artifact or symbolic DP bypass</name>
  <files>
    src/application/use-cases/possession/GenerateFormIvCertificateUseCase.ts
  </files>
  <action>
    Update `GenerateFormIvCertificateUseCase.ts`:
    1. Inject/accept clean Clean Architecture dependencies (`IPossessionRepository`, optional document template repository, document instance repository, `FormIVPossessionResolver`, `UploadFileUseCase` — with dynamic/DI-injected fallback resolved via Container helper if omitted so Wave 4 `possession.di.ts` passes explicit singletons cleanly without circular imports).
    2. Branch on mode (`acq_mode_id` resolved from proposal/possession record):
       - If `acq_mode_id === ACQ_MODE_ID.DIRECT_PURCHASE` (`6`) or `handoverType === 'SYMBOLIC'`: validate `deed_reference` / proposal `deed_reg_no` exists, and return `Ok({ skipped: true, handoverType: 'SYMBOLIC', instanceId: null, fileId: null, templateCode: null })` — do NOT generate Form-IV for Direct Purchase!
       - If CBA (`1`) or RFCTLARR (`2`):
         - Load active template `'FORM_IV_POSSESSION'` from documentTemplateRepository; fail closed (`Fail('FORM_IV_POSSESSION template missing or inactive')`) if absent — NEVER mint `DOC-FORM-IV-${Date.now()}`.
         - Resolve merge data cleanly using `FormIVPossessionResolver` (map plot schedule, khatian/mouza, GPS pillar summary, closure error, Manager & Collector attestation names/dates/memo).
         - Render real DOCX buffer via `DocumentGenerator` (`src/lib/engines/docx/generator.ts`).
         - Store buffer via `UploadFileUseCase` (DEC-18 partitioned storage, `module: MODULE_CODES.POSSESSION`, `entityType: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD`, `entityId: possessionId`) and create/update `public.document_instance` (`application_id: record.proposal_id`, `context_id: possessionId`, `context_type: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD`, `status: 'SIGNED_AND_LOCKED'`, `generated_docx_id: fileId`, `pdf_file_id` if PDF generated) so `/api/files/[fileId]/download` downloads a real Form-IV DOCX/PDF!
         - Also update `possession.record.form_iv_instance_id = documentInstance.id`.
    3. Remove every `catch` block that swallows errors and returns mock `DOC-FORM-IV-*` IDs.

    AVOID: Direct `db.*` queries inside the UseCase or `catch` blocks fabricating stub document IDs.
    USE: `DocumentGenerator`, `FormIVPossessionResolver`, `UploadFileUseCase`, and `documentInstanceRepository`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `GenerateFormIvCertificateUseCase` produces real `file_id` + `document_instance` IDs on CBA/RFCTLARR, fails closed on missing template/render error, and cleanly skips Form-IV for Direct Purchase `SYMBOLIC` handover.
  </done>
</task>

<task type="auto">
  <name>Wire GenerateFormIvCertificateUseCase & POSSESSION_VERIFIED EventBus publication in LockPossessionUseCase</name>
  <files>
    src/application/use-cases/possession/LockPossessionUseCase.ts
  </files>
  <action>
    Refactor `LockPossessionUseCase.ts`:
    1. Accept `constructor(private repo: IPossessionRepository, private generateFormIvUseCase?: GenerateFormIvCertificateUseCase)` (lazy-resolving container instance when not injected until Wave 4 wires `possession.di.ts` explicitly).
    2. Inspect `acq_mode_id` via `this.repo.findProposalById(record.proposal_id)` (fail closed if missing):
       - **Direct Purchase (`ACQ_MODE_ID.DIRECT_PURCHASE`)**:
         - Verify registered sale deed reference (`request.deed_reference ?? record.deed_reference ?? proposal.deed_reg_no`) exists (fail if absent).
         - Allow seller acknowledgment (`seller_acknowledged`, `seller_signed_name`, `seller_signed_date`, `seller_proof_file_id`) OR documented refusal/unavailability edge case (require remarks/justification `>= 20` chars per BR-29 + witness/officer note when `seller_acknowledged === false`).
         - Set `handover_type: 'SYMBOLIC'`, bypass Collector signature and Form-IV generation (`form_iv_instance_id: null`).
       - **CBA (`1`) & RFCTLARR (`2`)**:
         - Verify `record.collector_signed === true` and `collector_proof_file_id` + `collector_memo_no` (for RFCTLARR / Collector handover order) exist.
         - Invoke `generateFormIvUseCase.execute({ possessionId, actorId, handoverType: 'PHYSICAL', managerSignatureText, collectorName, surveyorName })`; fail closed if `!res.isSuccess` — never lock without valid Form-IV instance!
    3. Seal record via `this.repo.lockRecord(...)` updating `status: 'SIGNED_LOCKED'` (leaving `plot_schedule.poss_status = 'TAKEN'` strictly to DB trigger `possession.on_possession_locked()` per BR-33!).
    4. Publish domain event on `EventBus.publish(...)`:
       - `event_name: 'POSSESSION_VERIFIED'`
       - `module: MODULE_CODES.POSSESSION`
       - `entity_id: locked.possession_id`
       - `user_id: actorId`
       - `data: { proposal_id: locked.proposal_id, possession_id: locked.possession_id, acq_mode_id, schedule_ids: locked.schedule_ids.map(String), handover_type: locked.handover_type, form_iv_instance_id: locked.form_iv_instance_id, deed_reference: locked.deed_reference, collector_memo_no: locked.collector_memo_no }`
    5. Dispatch Audit log (`Audit.logCustomAction`) recording actor, mode, handover type, Form-IV/deed reference.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `LockPossessionUseCase` executes real Form-IV generation for CBA/RFCTLARR, enforces DP `SYMBOLIC` + `deed_reference` bypass, locks without touching `plot_schedule`, and publishes `POSSESSION_VERIFIED` to `EventBus`.
  </done>
</task>

<task type="auto">
  <name>Fix POSSESSION_VERIFIED domain event handler & update lock-possession unit tests</name>
  <files>
    src/core/jobs/handlers/processDomainEvent.job.ts
    tests/unit/possession/lock-possession.test.ts
  </files>
  <action>
    1. Update `POSSESSION_VERIFIED` handler in `src/core/jobs/handlers/processDomainEvent.job.ts` (around lines 484-499):
       - Resolve `proposalId` cleanly (`String(payload.data?.proposal_id || payload.entity_id || '')`). If empty, log warning and return handled=false instead of silent fail.
       - Call `manualMilestoneService.recordMilestone({ entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, entity_id: proposalId, milestone_type: 'POSSESSION_TAKEN', reference_no: payload.data?.deed_reference || payload.data?.collector_memo_no || payload.data?.form_iv_instance_id || undefined, milestone_date: new Date(), outcome: 'COMPLETED', remarks: ..., user_id: actor })`.
       - Log explicit console/Audit warning if `recordMilestone` returns `!res.isSuccess` instead of swallowing via `catch {}`.
    2. Expand `tests/unit/possession/lock-possession.test.ts`:
       - Mock `GenerateFormIvCertificateUseCase` + `EventBus.publish` (`vi.spyOn`).
       - Test CBA/RFCTLARR lock triggers real `GenerateFormIvCertificateUseCase`, blocks lock if Form-IV generation fails, locks to `SIGNED_LOCKED`, and publishes `POSSESSION_VERIFIED` with `proposal_id` + `acq_mode_id`.
       - Test Direct Purchase (Mode 6) skips Form-IV (`generateFormIvUseCase.execute` not called / returns `SYMBOLIC` skip), enforces `deed_reference`, supports documented seller refusal with `>= 20` char note, and publishes `POSSESSION_VERIFIED`.
  </action>
  <verify>
    npx vitest run tests/unit/possession/lock-possession.test.ts
  </verify>
  <done>
    All tests in `lock-possession.test.ts` pass, confirming Form-IV generation, DP symbolic skip, fail-closed checks, `EventBus.publish('POSSESSION_VERIFIED')`, and milestone sync.
  </done>
</task>

</tasks>

<verification>
- `npx tsc --noEmit` passes.
- `npx vitest run tests/unit/possession/lock-possession.test.ts` passes cleanly.
</verification>

<success_criteria>
- `GenerateFormIvCertificateUseCase` produces genuine downloadable Form-IV DOCX files for CBA & RFCTLARR (never fake `DOC-FORM-IV-*` IDs) and skips DP (`SYMBOLIC`).
- `POSSESSION_VERIFIED` event flows from `LockPossessionUseCase` -> `EventBus` -> `processDomainEvent.job.ts` -> `ManualMilestoneService` cleanly.
</success_criteria>

<output>
After completion, create `.gsd/phases/14/04-SUMMARY.md`.
</output>
