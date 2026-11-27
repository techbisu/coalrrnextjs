---
phase: 14
plan: "05"
type: execute
wave: 3
depends_on:
  - "14.02"
  - "14.03"
files_modified:
  - src/core/checklist/services/PossessionChecklistContextResolver.ts
  - src/infrastructure/di/modules/core.di.ts
  - src/core/flags/adapters/PossessionFactAdapter.ts
  - src/core/checklist/services/ChecklistVerificationService.ts
  - src/application/use-cases/possession/CreateCbaPossessionProposalUseCase.ts
  - src/application/use-cases/possession/DispatchPossessionUseCase.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "CreateCbaPossessionProposalUseCase validates PENDING plots for acq_mode_id === 1, creates a canonical PP/<projCd>/<seq> record in possession.possession_proposal + initial AWAITING_DISPATCH record without touching acquisition.acq_proposal or writing ad-hoc JSON checklist drafts."
    - "PossessionChecklistContextResolver registered in core.di.ts + enhanced PossessionFactAdapter resolve authoritative DB facts (acq_mode_id, s11_notified, award_published, window_cleared, is_form_iii_cleared, no_active_encroachments, is_form_ii_verified, freeze_baseline_captured) from either possession_id or proposal_id."
    - "ChecklistVerificationService evaluates MODULE_CODES.POSSESSION against the 8 CBA checklist rules (POSSESSION_CBA_CHK_01..08), automatically treating machine-verified items (02 Section 11 Gazette, 05 zero active encroachments, 06 Award + 21-day Form-III clearance) as satisfied strictly when authoritative DB facts are true."
    - "DispatchPossessionUseCase enforces Mode 1 unlock gate (s11_notified + 7-point gate), active encroachment block, AND ChecklistVerificationService mandatory completion of all 8 CBA checklist items before transitioning AWAITING_DISPATCH -> DISPATCHED."
  artifacts:
    - "src/core/checklist/services/PossessionChecklistContextResolver.ts"
    - "src/infrastructure/di/modules/core.di.ts"
    - "src/core/flags/adapters/PossessionFactAdapter.ts"
    - "src/core/checklist/services/ChecklistVerificationService.ts"
    - "src/application/use-cases/possession/CreateCbaPossessionProposalUseCase.ts"
    - "src/application/use-cases/possession/DispatchPossessionUseCase.ts"
---

# Plan 14.05: CBA Possession Proposal (PP/<projCd>/<seq>) & 8-Item Runtime Verification Checklist Dispatch Gate

<objective>
Implement canonical CBA Possession Proposal creation (`PP/<projCd>/<seq>` in `possession.possession_proposal`) and integrate the 8-item `master.checklist_requirement_rule` verification engine (`F7`) into `DispatchPossessionUseCase` with automatic machine-verified fact checks for Section 11 Gazette, encroachments, and Form-III/Award window clearance.
</objective>

<context>
Load these files for context:
- src/core/config/module-codes.config.ts (MODULE_CODES.POSSESSION, CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD, ACQ_MODE_ID)
- src/core/flags/adapters/PossessionFactAdapter.ts
- src/core/checklist/registry/ChecklistContextRegistry.ts
- src/core/checklist/services/ChecklistVerificationService.ts
- src/infrastructure/di/modules/core.di.ts
- src/application/use-cases/possession/CreateCbaPossessionProposalUseCase.ts
- src/application/use-cases/possession/DispatchPossessionUseCase.ts
- src/modules/possession/interfaces/IEncroachmentRepository.ts
- docs/gap/M5_Physical_Possession_Production_Review_SOP.md (Section 7, Appendix C)
</context>

<tasks>

<task type="auto">
  <name>Refactor CreateCbaPossessionProposalUseCase to use PP/<projCd>/<seq> & AWAITING_DISPATCH draft record</name>
  <files>
    src/application/use-cases/possession/CreateCbaPossessionProposalUseCase.ts
  </files>
  <action>
    Update `CreateCbaPossessionProposalUseCase.ts`:
    1. Confirm source proposal exists and strictly belongs to CBA (`acq_mode_id === ACQ_MODE_ID.CBA`, rejecting non-CBA proposals with explicit error `'Possession Proposals are strictly applicable to CBA Act 1957 (Mode 1); use Direct Simplified Possession for DP and RFCTLARR'`).
    2. Validate selected `schedule_ids`: every plot must belong to `source_proposal_id`, must not be `DROPPED`, and must have `poss_status !== 'TAKEN'` (only `PENDING` / unpossessed plots).
    3. Call `this.repo.checkUnlockGate(source_proposal_id)` and include gate snapshot / pre-flight check (`s11_notified`, `award_published`, `window_cleared`, `active_encroachment_count === 0`, `freeze_baseline_captured`) — optionally allow drafting CBA Possession Proposal (`AWAITING_DISPATCH`) for checklist preparation while surfacing unmet unlock gate warnings, OR enforce S11/award as prerequisites before dispatch; verify per SOP §7.2 Step 2 ("Prerequisite Gate Check & CBA Possession Proposal Creation") that S11 + award check status is validated cleanly.
    4. Call `this.repo.createCbaPossessionProposal(...)` (from Plan 14.02) to create the `PP/<projCd>/<seq>` `possession.possession_proposal` + linked initial `possession.record` (`status: 'AWAITING_DISPATCH'`) and return `{ poss_proposal_id, poss_proposal_ref, possession_id, status: 'AWAITING_DISPATCH', unlock_gate }` (delete all ad-hoc JSON writes to `checklist_entity_context`!).
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `CreateCbaPossessionProposalUseCase` generates canonical `PP/<projCd>/<seq>` proposals on `possession.possession_proposal` paired with an `AWAITING_DISPATCH` `possession.record` and zero `acq_proposal` duplication or JSON checklist blobs.
  </done>
</task>

<task type="auto">
  <name>Create PossessionChecklistContextResolver, enhance PossessionFactAdapter & machine-verified Checklist checks</name>
  <files>
    src/core/checklist/services/PossessionChecklistContextResolver.ts
    src/infrastructure/di/modules/core.di.ts
    src/core/flags/adapters/PossessionFactAdapter.ts
    src/core/checklist/services/ChecklistVerificationService.ts
  </files>
  <action>
    1. Enhance `src/core/flags/adapters/PossessionFactAdapter.ts`:
       - Support lookup by `possession_id` OR fallback by `proposal_id` (UUID regex match -> latest non-superseded `possession.record` or proposal directly) so checklist evaluation works seamlessly on both `possession_id` and `proposal_id`.
       - Expose full facts from `possession.check_unlock_gate` and `possession.record`: `acq_mode_id`, `s11_notified`, `award_published`, `window_cleared`, `active_grievance_count`, `active_encroachment_count`, `no_active_encroachments: activeEncroachmentCount === 0`, `freeze_baseline_captured`, `form_ii_verified`, `is_form_ii_verified`, `is_form_iii_cleared`, `rr_payment_cleared`.
       - Register `PossessionFactAdapter` into `FactResolver` inside `core.di.ts` if not already registered for `CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD` and `MODULE_CODES.POSSESSION`.
    2. Create `src/core/checklist/services/PossessionChecklistContextResolver.ts` implementing `IChecklistContextResolver`:
       - Delegates to `PossessionFactAdapter` / `ConditionContextBuilder` and returns the normalized context object (`acq_mode_id`, `s11_notified`, `no_active_encroachments`, `is_form_iii_cleared`, `is_form_ii_verified`, `freeze_baseline_captured`, `schedule_count`, etc.).
       - Register `checklistRegistry.register(MODULE_CODES.POSSESSION, new PossessionChecklistContextResolver(...))` inside `src/infrastructure/di/modules/core.di.ts`.
    3. Update `src/core/checklist/services/ChecklistVerificationService.ts`:
       - When verifying `MODULE_CODES.POSSESSION` / `CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD`, recognize rules whose `input_schema.machine_verified === true` (e.g. `POSSESSION_CBA_CHK_02` checking `s11_notified`, `POSSESSION_CBA_CHK_05` checking `no_active_encroachments`, `POSSESSION_CBA_CHK_06` checking `is_form_iii_cleared`) and treat them as `isSatisfied: true` when the corresponding live DB fact resolved via `PossessionFactAdapter` is `true` — and `isSatisfied: false` otherwise (even if someone tampered with an attestation). Also allow `GetChecklistStatusUseCase` fallback consistency.

    AVOID: Duplicating checklist evaluation queries inside `PossessionChecklistTab` or `DispatchPossessionUseCase`; route everything through `ChecklistVerificationService` + `GetChecklistStatusUseCase`.
    USE: `MODULE_CODES.POSSESSION` and `CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `PossessionChecklistContextResolver` + `PossessionFactAdapter` + `ChecklistVerificationService` auto-evaluate the 3 live machine-verified gates (`02`, `05`, `06`) and read the remaining 5 officer-attested/uploaded `checklist_submission` records cleanly.
  </done>
</task>

<task type="auto">
  <name>Gate DispatchPossessionUseCase on 7-point S11 unlock gate, encroachments & 8-item CBA checklist completion</name>
  <files>
    src/application/use-cases/possession/DispatchPossessionUseCase.ts
  </files>
  <action>
    Refactor `src/application/use-cases/possession/DispatchPossessionUseCase.ts`:
    1. Accept optional `checklistService?: ChecklistVerificationService` and `encroachmentRepo?: IEncroachmentRepository` in constructor (lazy-resolving defaults safely until Wave 4 wires them explicitly in `possession.di.ts`).
    2. Enforce Mode-aware Unlock Gate via `this.repo.checkUnlockGate(input.proposal_id)`:
       - For CBA (`acq_mode_id === 1`): fail closed if `!gate.can_dispatch` (surfacing `S11_GAZETTE_NOT_PUBLISHED`, `AWARD_NOT_PUBLISHED`, `GRIEVANCE_WINDOW_ACTIVE`, `UNRESOLVED_GRIEVANCES_PRESENT`, `ACTIVE_ENCROACHMENT_PRESENT`, `FREEZE_BASELINE_MISSING`).
       - For RFCTLARR (`acq_mode_id === 2`): fail closed if `blockers.includes('SECTION_38_DEPOSIT_PENDING')` returning code/message `'ERR_RFCTLARR_PAYMENT_PREREQUISITE: RFCTLARR §38 compensation/R&R settlement must complete prior to possession dispatch'`.
    3. Enforce active encroachment check across selected `schedule_ids` / `plot_ids` via `encroachmentRepo.findActiveByPlotIds(...)`.
    4. For CBA (`acq_mode_id === 1`): invoke `checklistService.verifyMandatoryItems(CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD, targetRecordOrProposalId, 'OPERATIONAL', 'DISPATCH')`. Fail closed if `!verification.isSatisfied`, returning explicit list of `verification.missingItems` (telling user which of the 8 CBA checklist items are incomplete before field team dispatch!).
    5. Require existing `form_ii_instance_id` (or generated Form-II verification for CBA) before marking `DISPATCHED` when `gate.acq_mode_id === 1`.
    6. Advance existing `AWAITING_DISPATCH` record (`possession_id` from proposal creation) -> `DISPATCHED` (or create one if missing for non-proposal paths), persist audit log via `Audit.logCustomAction`, and dispatch `JobDispatcherService` notification.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `DispatchPossessionUseCase` rejects dispatch whenever S11 Gazette, active encroachments, freeze baseline, RFCTLARR §38 deposit, or any of the 8 mandatory CBA checklist items fail.
  </done>
</task>

</tasks>

<verification>
- `npx tsc --noEmit` exits 0.
- Verify no JSON blob writes remain in `CreateCbaPossessionProposalUseCase.ts`.
</verification>

<success_criteria>
- Canonical `PP/<projCd>/<seq>` CBA proposals use `possession.possession_proposal` + `master.checklist_requirement_rule` + `public.checklist_submission`.
- `DispatchPossessionUseCase` blocks CBA dispatch unless unlock gate (incl. S11 + 7 points) AND all 8 checklist items pass.
</success_criteria>

<output>
After completion, create `.gsd/phases/14/05-SUMMARY.md`.
</output>
