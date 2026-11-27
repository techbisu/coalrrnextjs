---
phase: 14
plan: "06"
type: execute
wave: 4
depends_on:
  - "14.04"
  - "14.05"
files_modified:
  - src/shared/schemas/possession.schema.ts
  - src/application/use-cases/possession/VerifyGeotagUseCase.ts
  - src/application/use-cases/possession/RecordWebFieldInspectionUseCase.ts
  - src/application/use-cases/possession/ExecuteDirectPossessionUseCase.ts
  - src/infrastructure/di/modules/possession.di.ts
  - src/app/api/possession/route.ts
  - tests/unit/possession/m5-usecases.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "src/shared/schemas/possession.schema.ts exports unified Zod schemas for all 4 streamlined DP/RFCTLARR steps and CBA actions using translation keys (validation.*) and enforcing gps_trace/pillars accuracy <= 3.0m, >= 2 real photo_file_ids, DP deed_reference, and RFCTLARR collector_memo_no + collector_proof_file_id."
    - "VerifyGeotagUseCase computes BoundaryDemarcationService.verifyPillarSequence() strictly enforcing <= 0.50m closure tolerance and <= 3.0m GPS accuracy, rejecting empty/invalid traces into REJECTED instead of passing manual empty entry as geofence_valid: true."
    - "RecordWebFieldInspectionUseCase handles STANDING structures fail-closed by persisting draft-resilient INCOMPLETE records with follow-up dates, checking freeze_diff and active encroachments."
    - "ExecuteDirectPossessionUseCase enforces Mode 2 §38 checkUnlockGate (throwing ERR_RFCTLARR_PAYMENT_PREREQUISITE when unpaid), DP deed check with documented seller-refusal edge case, geodesic <= 0.50m closure, real Form-IV generation for RFCTLARR / symbolic lock for DP, and publishes POSSESSION_VERIFIED to EventBus."
    - "possession.di.ts wires generateFormIvCertificateUseCase, checklistVerificationService, and encroachmentRepository into LockPossessionUseCase, DispatchPossessionUseCase, ExecuteDirectPossessionUseCase, and RecordWebFieldInspectionUseCase; /api/possession/route.ts exposes live registered devices, Form-IV download link/metadata, and 4-step actions behind authorizeApi + Zod.safeParse()."
  artifacts:
    - "src/shared/schemas/possession.schema.ts"
    - "src/application/use-cases/possession/VerifyGeotagUseCase.ts"
    - "src/application/use-cases/possession/RecordWebFieldInspectionUseCase.ts"
    - "src/application/use-cases/possession/ExecuteDirectPossessionUseCase.ts"
    - "src/infrastructure/di/modules/possession.di.ts"
    - "src/app/api/possession/route.ts"
    - "tests/unit/possession/m5-usecases.test.ts"
---

# Plan 14.06: Streamlined 4-Step DP/RFCTLARR Use Cases, Shared Schemas, Geodesic Verification, DI & API

<objective>
Unify the backend pipeline for the 4-step DP (Mode 6) & RFCTLARR (Mode 2) possession flow (`F1`, `F2`, `F4`, `F6`), enforce real `<= 0.50m` geodesic verification (`BR-45`), eliminate fake defaults and unsafe shortcuts in `VerifyGeotagUseCase` / `ExecuteDirectPossessionUseCase`, wire updated DI singletons in `possession.di.ts`, and expose clean Zod-validated REST actions in `src/app/api/possession/route.ts`.
</objective>

<context>
Load these files for context:
- .agent-memory/business-rules.md (BR-4, BR-29, BR-33, BR-45, BR-47)
- .agents/rules/validation.md (translation keys validation.*, safeParse() ban on parse())
- src/domain/services/possession/BoundaryDemarcationService.ts
- src/shared/schemas/possession.schema.ts
- src/application/use-cases/possession/VerifyGeotagUseCase.ts
- src/application/use-cases/possession/RecordWebFieldInspectionUseCase.ts
- src/application/use-cases/possession/ExecuteDirectPossessionUseCase.ts
- src/infrastructure/di/modules/possession.di.ts
- src/infrastructure/di/modules/document-engine.di.ts
- src/infrastructure/di/modules/file.di.ts
- src/infrastructure/di/modules/core.di.ts
- src/app/api/possession/route.ts
- docs/gap/M5_Physical_Possession_Production_Review_SOP.md (Section 6, edge cases 1-8)
</context>

<tasks>

<task type="auto">
  <name>Update shared possession Zod schemas with translation keys & 4-step mode-aware rules</name>
  <files>
    src/shared/schemas/possession.schema.ts
  </files>
  <action>
    Update `src/shared/schemas/possession.schema.ts` (shared client+server validation per `.agents/rules/validation.md`):
    1. Replace raw English error strings with i18n keys (`validation.required`, `validation.min_length`, `validation.invalid_gps`, `validation.geofence_photo_min`, `validation.deed_ref_required`, `validation.collector_memo_required`, `validation.incomplete_reason_required`, etc.).
    2. Define/tighten schemas for the 4 streamlined DP/RFCTLARR steps and CBA actions:
       - `StartSimplifiedPossessionSchema`: `proposal_id` (uuid), `schedule_ids` (`bigint`/numeric string array `min(1)`), `acq_mode_id` (literal 2 or 6), `officer_user_id`.
       - `FieldEvidenceCaptureSchema` (replaces loose inspection schema): `possession_id` optional, `proposal_id`, `schedule_ids`, `gps_trace` / `pillars` (min 3 vertices for closed parcel check when not flagged incomplete early, valid WGS84 lat/lon + `accuracy_m <= 15` warn / `<= 3.0` target), `photo_file_ids` (non-stub UUIDs, require `>= 2` when proceeding to verify), `structure_check` (`DEMOLISHED | VACATED | STANDING | NOT_FOUND`), and conditional enforcement when `STANDING` structures exist requiring `incomplete_reason` (`>= 20` chars) & `follow_up_date`.
       - `VerifyGeotagSchema`: `possession_id`, `verified_by`, `force_override` (optional, if `true` requires `justification >= 20` chars per BR-29).
       - `DirectPossessionInputSchema` (4-step Step 4 finalization & direct API): enforce strict `acq_mode_id` (`ACQ_MODE_ID.DIRECT_PURCHASE` or `ACQ_MODE_ID.RFCTLARR`), `pillars` / `gps_trace`, `photo_file_ids` min 2:
         - Mode 6 (DP): require `deed_reference` non-empty (`deed_reg_no`), `handover_type: 'SYMBOLIC'`; allow `seller_acknowledged: true` (`seller_signed_name` required) OR `seller_acknowledged: false` (`seller_refusal_remarks >= 20` chars + witness/officer note — edge case 4 in SOP §6.3!).
         - Mode 2 (RFCTLARR): require `collector_memo_no`, `collector_signed_name`, `collector_signed_designation`, `collector_signed_date`, `collector_proof_file_id` (real uploaded UUID, rejecting `PROOF-` / `FILE-` prefixes!), `handover_type: 'PHYSICAL'`.
    3. Remove any hardcoded placeholder constants or fake officer lists.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `src/shared/schemas/possession.schema.ts` enforces mode-aware DP (`deed_reference` + seller ack/refusal edge case) and RFCTLARR (`collector_memo_no` + real `collector_proof_file_id`) validation with `validation.*` keys and zero `.parse()` assumptions.
  </done>
</task>

<task type="auto">
  <name>Enforce <=0.50m geodesic closure, fail-closed demolition & §38 execution across M5 use cases</name>
  <files>
    src/application/use-cases/possession/VerifyGeotagUseCase.ts
    src/application/use-cases/possession/RecordWebFieldInspectionUseCase.ts
    src/application/use-cases/possession/ExecuteDirectPossessionUseCase.ts
  </files>
  <action>
    1. **Harden `VerifyGeotagUseCase.ts`**:
       - Require non-empty `pillars` or `gps_trace` (fail-closed: REMOVE `else { geofenceValid = true }`).
       - Call `BoundaryDemarcationService.verifyPillarSequence(pillars)` enforcing vertex count >= 3, GPS `accuracy_m <= 3.0m`, and geodesic closure error `<= 0.50m` (`DEC-35` / `BR-45`).
       - Also check project boundary spatial containment via `this.repo.validateGeofence(gps_trace, boundaryGeoJson)`.
       - If geodesic closure `> 0.50m` or boundary check fails (and no valid `force_override` with `>= 20` char justification), persist `status: 'REJECTED'`, `geofence_valid: false`, `closure_error_meters`, and clear `rejection_reason` so officer sees exact closure error and can re-capture in Step 2; return `Fail(...)` cleanly.
       - On pass, store `geofence_valid: true`, `closure_error_meters: verification.closureErrorMeters`, `pillars`, and advance `status: 'GEOTAG_VERIFIED'`.
    2. **Harden `RecordWebFieldInspectionUseCase.ts`**:
       - Accept `encroachmentRepo?: IEncroachmentRepository` so active encroachments on selected plots are surfaced/blocked.
       - Support draft-resilient capture: if `structure_check` contains any `STANDING` structure, force `status: 'INCOMPLETE'` (never `CAPTURED`/`GEOTAG_VERIFIED`), require `incomplete_reason` + `follow_up_date`, persist captured GPS/photos so officer can resume at Step 2 later without re-entering evidence.
       - Verify uploaded `photo_file_ids` are non-empty and reject fake `FILE-`/`PROOF-` prefixes; compute satellite `freeze_diff` via `this.repo`.
    3. **Refactor `ExecuteDirectPossessionUseCase.ts`**:
       - Accept optional `generateFormIvUseCase?: GenerateFormIvCertificateUseCase` and `encroachmentRepo?: IEncroachmentRepository`.
       - Strictly reject non-`{2, 6}` modes.
       - Call `this.repo.checkUnlockGate(input.proposal_id)`:
         - For `ACQ_MODE_ID.RFCTLARR` (`2`): if `blockers.includes('SECTION_38_DEPOSIT_PENDING')` return `Fail('ERR_RFCTLARR_PAYMENT_PREREQUISITE: Payment/R&R settlement must complete prior to possession')`; fail on `!can_dispatch`.
         - For `ACQ_MODE_ID.DIRECT_PURCHASE` (`6`): verify `deed_executed` and zero unresolved grievances.
       - Check selected plots are `PENDING` (`poss_status !== 'TAKEN'`, not `DROPPED`) and `encroachmentRepo.findActiveByPlotIds` is empty (fail closed on active encroachments).
       - Run `BoundaryDemarcationService.verifyPillarSequence(pillars)` enforcing `<= 0.50m` closure error (unless valid justified override or flag, failing closed on empty GPS).
       - Run fail-closed `STANDING` structure check (`-> INCOMPLETE`, never silent pass).
       - Persist locked `possession.record` (`SIGNED_LOCKED` via repository WITHOUT direct `plot_schedule` write per BR-33!), invoke `generateFormIvUseCase` for Mode 2 (`RFCTLARR`) and skip for Mode 6 (`DP` `SYMBOLIC`), and publish `POSSESSION_VERIFIED` to `EventBus.publish(...)`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    All 3 use cases enforce `<= 0.50m` geodesic closure, fail-closed `STANDING` -> `INCOMPLETE`, active encroachment checks, Mode 2 `ERR_RFCTLARR_PAYMENT_PREREQUISITE`, DP symbolic skip with seller-refusal support, and `POSSESSION_VERIFIED` EventBus emission.
  </done>
</task>

<task type="auto">
  <name>Wire full DI container in possession.di.ts, harden /api/possession route & update m5-usecases tests</name>
  <files>
    src/infrastructure/di/modules/possession.di.ts
    src/app/api/possession/route.ts
    tests/unit/possession/m5-usecases.test.ts
  </files>
  <action>
    1. Wire `src/infrastructure/di/modules/possession.di.ts`:
       - Import `checklistVerificationService` from `./core.di` (or construct with repo/core DI), `documentInstanceRepository`, `documentTemplateRepository`, `resolverRegistry` from `./document-engine.di`, `uploadFileUseCase` from `./file.di`.
       - Export `generateFormIvCertificateUseCase = new GenerateFormIvCertificateUseCase(...)`.
       - Pass `generateFormIvCertificateUseCase` to `LockPossessionUseCase` & `ExecuteDirectPossessionUseCase`.
       - Pass `checklistVerificationService` + `encroachmentRepository` to `DispatchPossessionUseCase`, `RecordWebFieldInspectionUseCase`, and `ExecuteDirectPossessionUseCase`.
    2. Upgrade `src/app/api/possession/route.ts`:
       - `GET`: add `?action=devices` (returns `await possessionRepository.findRegisteredMobileDevices()` — replacing hardcoded `MOBILE-A1923` in UI!) and `?action=download_form_iv&possession_id=...` (returns real `form_iv_instance_id` + `/api/files/${fileId}/download` metadata); ensure `?action=unlock_gate` returns full 7-point + §38 gate payload cleanly. Enforce `authorizeApi('possession.view')`.
       - `POST`: keep strict `authorizeApi(...)` checks per action (`possession.dispatch`, `possession.capture`, `possession.verify_geotag`, `possession.sign_manager`, `possession.record_collector`), parse every payload via `schema.safeParse()` (`400` with validation details, `422` for `ERR_RFCTLARR_PAYMENT_PREREQUISITE` / statutory gate errors), zero direct `db.*` calls!
    3. Update & expand `tests/unit/possession/m5-usecases.test.ts`:
       - Update existing mocks for updated `DispatchPossessionUseCase`, `VerifyGeotagUseCase`, `RecordWebFieldInspectionUseCase`, `ExecuteDirectPossessionUseCase`, and `CreateCbaPossessionProposalUseCase`.
       - Add tests proving: `VerifyGeotagUseCase` rejects empty trace & `> 0.50m` closure to `REJECTED`; `DispatchPossessionUseCase` blocks CBA when S11 missing or checklist incomplete; `ExecuteDirectPossessionUseCase` throws `ERR_RFCTLARR_PAYMENT_PREREQUISITE` for unpaid Mode 2, supports DP seller refusal edge case with `>= 20` char remarks, skips Form-IV for DP, and publishes `POSSESSION_VERIFIED`.
  </action>
  <verify>
    npx vitest run tests/unit/possession/m5-usecases.test.ts tests/unit/possession/lock-possession.test.ts tests/unit/possession/unlock-gate-and-convergence.test.ts && npx tsc --noEmit
  </verify>
  <done>
    DI singletons wired cleanly, `/api/possession` passes Zod + RBAC guards with live `devices` & `download_form_iv` endpoints, and all M5 unit test suites pass 100%.
  </done>
</task>

</tasks>

<verification>
- `npx tsc --noEmit` exits 0.
- `npx vitest run tests/unit/possession` passes 100%.
</verification>

<success_criteria>
- All 4-step DP/RFCTLARR backend use cases, geodesic checks (`<= 0.50m`), Form-IV/EventBus DI wiring, and `/api/possession` API actions are complete and verified.
</success_criteria>

<output>
After completion, create `.gsd/phases/14/06-SUMMARY.md`.
</output>
