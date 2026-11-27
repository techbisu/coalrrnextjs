---
phase: 14
plan: "07"
type: execute
wave: 5
depends_on:
  - "14.06"
files_modified:
  - src/modules/possession/components/SimplifiedPossessionFlow.tsx
  - src/modules/possession/components/DirectPossessionModal.tsx
  - src/shared/components/coalrr/views/PossessionWorkspaceView.tsx
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "SimplifiedPossessionFlow.tsx provides a tablet-friendly 4-step vertical guided stepper specifically for Direct Purchase (Mode 6) and RFCTLARR (Mode 2) without requiring an extra proposal: Step 1 PENDING Plot Selection + gate readout -> Step 2 Field Evidence Capture (GPS + >=2 real FileUploader photos + fail-closed structure demolition check) -> Step 3 Geotag & <=0.50m Geodesic Verification -> Step 4 Mode-Branched Sign & Lock (deed_reg_no + seller ack/refusal edge case + Manager sign ONLY for DP; Collector memo + proof PDF + Manager sign + Form-IV for RFCTLARR)."
    - "DirectPossessionModal.tsx wraps SimplifiedPossessionFlow in a clean modal for list/row quick launches, removing the broken 5-step fake-GPS / hardcoded-Collector implementation."
    - "PossessionWorkspaceView.tsx enforces strict entry-point bifurcation (CBA Mode 1 shows Formal 8-step CBA workspace + Proposal/Checklist/Dispatch tools; DP Mode 6 & RFCTLARR Mode 2 show SimplifiedPossessionFlow directly; unknown/loading mode shows skeleton or fail-closed banner, never defaulting silently to 1 or 6; Record Field Inspection hidden when no record exists; Record Collector Sign-off hidden for DP Mode 6)."
  artifacts:
    - "src/modules/possession/components/SimplifiedPossessionFlow.tsx"
    - "src/modules/possession/components/DirectPossessionModal.tsx"
    - "src/shared/components/coalrr/views/PossessionWorkspaceView.tsx"
---

# Plan 14.07: SimplifiedPossessionFlow 4-Step Stepper & PossessionWorkspaceView Mode Bifurcation

<objective>
Build the production `SimplifiedPossessionFlow` 4-step guided stepper for DP (Mode 6) & RFCTLARR (Mode 2) (`F8`, SOP §6 & §10.1), retire the fake 5-step `DirectPossessionModal` internals, and establish strict mode bifurcation in `PossessionWorkspaceView` eliminating silent mode defaults and impossible action buttons.
</objective>

<context>
Load these files for context:
- .agents/rules/validation.md (useForm mode:'onTouched', reValidateMode:'onChange', FormField, FormMessage)
- .agents/rules/security.md (usePermission / Can)
- src/core/config/module-codes.config.ts (ACQ_MODE_ID, MODULE_CODES, CHECKABLE_ENTITY_TYPES, WORKFLOW_STATES)
- src/shared/schemas/possession.schema.ts
- src/shared/components/coalrr/FileUploader.tsx (or Upload component pattern)
- src/modules/possession/components/DirectPossessionModal.tsx
- src/shared/components/coalrr/views/PossessionWorkspaceView.tsx
- docs/gap/M5_Physical_Possession_Production_Review_SOP.md (Sections 6, 10.1, 10.2)
</context>

<tasks>

<task type="auto">
  <name>Create SimplifiedPossessionFlow 4-step tablet-friendly vertical stepper for DP & RFCTLARR</name>
  <files>
    src/modules/possession/components/SimplifiedPossessionFlow.tsx
  </files>
  <action>
    Implement `src/modules/possession/components/SimplifiedPossessionFlow.tsx` (`'use client'`):
    1. Props: `{ proposalId: string; proposalCode: string; acqModeId: 2 | 6; onSuccess?: () => void; initialRecord?: any }`. Uses `useAppTranslation('possession')` for every visible label/button/error message (`t('possession.*')`), `useForm` with `zodResolver(...)`, `mode: 'onTouched'`, `reValidateMode: 'onChange'`, and `<FormField>`/`<FormMessage>` wrappers (no manual `<p>` validation tags).
    2. **Step 1 — Plot Selection & Mode Gate**:
       - Query `/api/possession?proposal_id=${proposalId}&action=plots` and `action=unlock_gate`.
       - Show only `PENDING` (`poss_status !== 'TAKEN'`) plots for selection with total selected acreage, and highlight already-`TAKEN` plots read-only.
       - For RFCTLARR (Mode 2), display §38 pre-possession payment/R&R settlement gate banner — block advancing if `SECTION_38_DEPOSIT_PENDING` (`ERR_RFCTLARR_PAYMENT_PREREQUISITE`) with link/guidance to M8 Disbursement.
       - For DP (Mode 6), verify `deed_reg_no` / `deed_executed` and display the pre-registered sale deed reference.
    3. **Step 2 — Field Evidence Capture (Draft-Resilient)**:
       - Perimeter GPS coordinates editor: Browser GPS geolocation button, KML/GeoJSON parser, and coordinate table (lat, lon, `accuracy_m`, pillar name) with live `<= 3.0m` accuracy badge.
       - Real photo upload via shared `FileUploader` (`entityType: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD`, `module: MODULE_CODES.POSSESSION` calling `/api/files/upload`) requiring `>= 2` real uploaded `file_id`s (zero `FILE-*` mock generation).
       - PAF census structure table (`DEMOLISHED | VACATED | STANDING | NOT_FOUND`). If ANY structure is `STANDING`, auto-flag fail-closed banner prompting `incomplete_reason` (`>= 20` chars) & `follow_up_date`, and submit draft-resilient save (`status: 'INCOMPLETE'`) via `POST /api/possession` (`action: 'web_field_capture'`) so field officers never lose captured GPS/photos!
    4. **Step 3 — Geotag & Geodesic Verification (`<= 0.50m`)**:
       - Call `POST /api/possession` (`action: 'verify_geotag'`) computing server-side geodesic closure error via `BoundaryDemarcationService`.
       - Render closure distance (`e.g. 0.24m / 0.50m limit`), polygon status badge, and active encroachment clearance readout.
       - If rejected (`REJECTED`), render closure error message + one-click `"Return to Step 2 & Re-Capture"` button.
    5. **Step 4 — Mode-Branched Sign & Lock**:
       - Mode 6 (DP): Pre-filled read-only/verified `deed_reference`, `handover_type = 'SYMBOLIC'` notice (no Form-IV certificate, no District Collector inputs!), seller acknowledgment toggle: checked -> `seller_signed_name` + date + optional proof upload via `FileUploader`; unchecked (Edge Case: seller untraceable/refused) -> mandatory `seller_refusal_remarks` (`>= 20` chars) + witness note; Mine Manager digital attestation & `"Sign & Lock Symbolic Possession"`.
       - Mode 2 (RFCTLARR): Collector possession memo no (`collector_memo_no`), District Collector name/designation/date (empty — NEVER pre-filled with `'Dr. A. Banerjee'`), real scanned Collector memo PDF upload via `FileUploader` (`collector_proof_file_id`), Mine Manager attestation, and `"Sign, Lock & Generate Form-IV"` button showing real downloadable Form-IV link upon success.
    6. Gate mutation actions behind `<Can permission="possession.sign_manager">` / `<Can permission="possession.capture">` appropriately.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `SimplifiedPossessionFlow.tsx` implements all 4 DP/RFCTLARR steps with real file uploads, draft-resilient `INCOMPLETE` handling, `<= 0.50m` verification feedback, DP seller refusal edge case, RFCTLARR §38 gate, and zero hardcoded mock names/IDs.
  </done>
</task>

<task type="auto">
  <name>Replace DirectPossessionModal 5-step fake wizard with thin SimplifiedPossessionFlow dialog wrapper</name>
  <files>
    src/modules/possession/components/DirectPossessionModal.tsx
  </files>
  <action>
    Refactor `src/modules/possession/components/DirectPossessionModal.tsx` (retaining its exported name & prop interface `open, onOpenChange, proposalId, proposalCode, acqModeId, onSuccess` so list views compile cleanly):
    1. Remove ALL legacy 5-step modal code, empty `gps_trace: []`, empty `photo_file_ids: []`, hardcoded Collector defaults (`'District Collector / ADM (LA)'`), and `setTimeout` / fake proof IDs.
    2. Render `<Dialog>` hosting `<SimplifiedPossessionFlow proposalId={proposalId} proposalCode={proposalCode} acqModeId={acqModeId === ACQ_MODE_ID.RFCTLARR ? ACQ_MODE_ID.RFCTLARR : ACQ_MODE_ID.DIRECT_PURCHASE} onSuccess={() => { onSuccess?.(); onOpenChange(false) }} />` (or error alert if non-{2,6} mode is accidentally passed — fail closed!).
    3. Wrap dialog title/description with `useAppTranslation('possession')`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `DirectPossessionModal.tsx` delegates 100% to `SimplifiedPossessionFlow.tsx`, with 0 legacy fake coordinates, 0 hardcoded officer names, and fail-closed mode validation.
  </done>
</task>

<task type="auto">
  <name>Enforce strict CBA vs Simplified DP/RFCTLARR bifurcation & action guards in PossessionWorkspaceView</name>
  <files>
    src/shared/components/coalrr/views/PossessionWorkspaceView.tsx
  </files>
  <action>
    Refactor `src/shared/components/coalrr/views/PossessionWorkspaceView.tsx`:
    1. **Eliminate Silent Mode Defaults**:
       - Read `acqModeId = gateStatus?.acq_mode_id`. While `gateLoading`, show clean skeleton state; if loaded and `acqModeId` is missing/unsupported, show an explicit fail-closed Alert card instead of `?? 1` or `?? ACQ_MODE_ID.DIRECT_PURCHASE`. Ensure `<SignLockPossessionModal>` and `<DirectPossessionModal>` strictly receive validated `acqModeId` (never `gateStatus?.acq_mode_id ?? 1`).
    2. **Strict Mode Bifurcation**:
       - If `acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE` (`6`) or `acqModeId === ACQ_MODE_ID.RFCTLARR` (`2`):
         - Render the streamlined 4-step `<SimplifiedPossessionFlow />` embedded directly as the primary operational workspace (alongside Overview/Documents/Structures tabs & record history) — do NOT render `"Create CBA Possession Proposal"`, `"CBA Verification Checklist"`, or `"Dispatch Field Team"`.
         - Hide `"Record Collector Paper Sign-off"` action for `acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE`.
       - If `acqModeId === ACQ_MODE_ID.CBA` (`1`):
         - Render the Formal 8-Step CBA Workspace: 7-point Unlock Gate banner (highlighting `S11_GAZETTE_NOT_PUBLISHED`, encroachments, freeze baseline), `"Create CBA Possession Proposal (PP)"` action, `"Open 8-Item CBA Checklist"` drawer button, `"Dispatch Field Team"`, and stage-gated buttons (`"Record Field Inspection"` ONLY visible/enabled when `latestRecord` exists in `DISPATCHED | INCOMPLETE | REJECTED` — NEVER when `latestRecord` is null!; `"Verify Geotag"` only in `CAPTURED`; `"Record Collector Sign-off"` only after `GEOTAG_VERIFIED`; `"Sign & Lock Form-IV"` only after Collector signed).
    3. Pass explicit canonical `currentStateCode={latestRecord?.status ?? WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH}` to `<StageProgressLine />`.
    4. Use `useAppTranslation('possession')` and `<Can permission="...">` across all new workspace controls.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `PossessionWorkspaceView` bifurcates cleanly between Formal CBA (Mode 1) and Simplified 4-Step DP/RFCTLARR (`SimplifiedPossessionFlow`), never falls back silently to wrong acquisition mode, and hides invalid stage actions cleanly.
  </done>
</task>

</tasks>

<verification>
- `npx tsc --noEmit` exits 0.
- Check zero occurrences of `Dr. A. Banerjee`, `District Collector / ADM`, `?? ACQ_MODE_ID.DIRECT_PURCHASE`, or fake `FILE-` prefixes across the 3 modified files.
</verification>

<success_criteria>
- DP (Mode 6) & RFCTLARR (Mode 2) users execute the streamlined 4-step workflow end-to-end without proposal overhead or fake bypasses.
- CBA (Mode 1) users follow strict stage-gated formal possession workspace with clean workflow progress.
</success_criteria>

<output>
After completion, create `.gsd/phases/14/07-SUMMARY.md`.
</output>
