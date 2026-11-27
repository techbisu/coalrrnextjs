---
phase: 14
plan: "08"
type: execute
wave: 5
depends_on:
  - "14.06"
files_modified:
  - src/modules/possession/components/PossessionChecklistDrawer.tsx
  - src/modules/possession/components/tabs/CbaChecklistTab.tsx
  - src/modules/possession/components/CreateCbaPossessionProposalModal.tsx
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "PossessionChecklistDrawer.tsx wraps /api/checklists/status + /api/checklists/submit for MODULE_CODES.POSSESSION and CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD, rendering all 8 Appendix C CBA checklist items with real-time SSE synchronization, read-only live-fact indicators for machine-verified items (02, 05, 06), and real FileUploader + attestation persistence for officer items."
    - "CbaChecklistTab.tsx displays the live 7-Point CBA Unlock Gate Console (S11 Gazette, Award, 21-day Form-III window & zero grievances, zero active encroachments, satellite freeze baseline, Form-II status, and Dispatch readiness) alongside embedding/launching PossessionChecklistDrawer — replacing legacy 9-item JSON draft storage."
    - "CreateCbaPossessionProposalModal.tsx uses react-hook-form + zodResolver (onTouched + onChange, FormField/FormMessage), filters strictly for Mode 1 CBA PENDING plots, surfaces S11 + unlock gate blockers upfront, and outputs PP/<projCd>/<seq> + initial AWAITING_DISPATCH record."
  artifacts:
    - "src/modules/possession/components/PossessionChecklistDrawer.tsx"
    - "src/modules/possession/components/tabs/CbaChecklistTab.tsx"
    - "src/modules/possession/components/CreateCbaPossessionProposalModal.tsx"
---

# Plan 14.08: CBA Formal Proposal Alignment, 7-Point Gate Console & PossessionChecklistDrawer

<objective>
Replace the legacy ad-hoc 9-item JSON CBA checklist with the canonical DB-backed 8-item verification checklist UI (`PossessionChecklistDrawer` + `CbaChecklistTab`), render the live 7-Point CBA Unlock Gate Console (`F3`, `F7`), and align `CreateCbaPossessionProposalModal` with `PP/<projCd>/<seq>` creation and project validation rules.
</objective>

<context>
Load these files for context:
- .agents/rules/validation.md (useForm mode:'onTouched', reValidateMode:'onChange', FormField, FormMessage)
- src/core/config/module-codes.config.ts (MODULE_CODES.POSSESSION, CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD, ACQ_MODE_ID)
- src/core/checklist/components/GenericChecklistWorkspace.tsx
- src/shared/components/coalrr/ChecklistActionDrawer.tsx
- src/modules/possession/components/tabs/CbaChecklistTab.tsx
- src/modules/possession/components/CreateCbaPossessionProposalModal.tsx
- src/shared/schemas/possession.schema.ts
- docs/gap/M5_Physical_Possession_Production_Review_SOP.md (Sections 7, 10.1, Appendix C)
</context>

<tasks>

<task type="auto">
  <name>Create canonical PossessionChecklistDrawer wired to /api/checklists/* (8 Appendix C items)</name>
  <files>
    src/modules/possession/components/PossessionChecklistDrawer.tsx
  </files>
  <action>
    Create `src/modules/possession/components/PossessionChecklistDrawer.tsx` (`'use client'`):
    1. Props: `{ open?: boolean; onOpenChange?: (open: boolean) => void; possessionId: string; proposalId: string; embedded?: boolean; onCompletedChange?: (isComplete: boolean) => void; onDispatchClick?: () => void }`.
    2. Use `GenericChecklistWorkspace` / `/api/checklists/status?moduleCode=${MODULE_CODES.POSSESSION}&checkableType=${CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD}&checkableId=${possessionId}` (and SSE pool subscription for `CHECKLIST_UPDATED`, `CHECKLIST_STAGE_SATISFIED`) inside a `<Sheet>`/`<Dialog>` drawer (when `embedded = false`) or direct card container (when `embedded = true`).
    3. Display progress bar (`X / 8 Mandatory Verification Items Cleared`), clearly badge machine-verified rules (`POSSESSION_CBA_CHK_02` Section 11 Gazette, `POSSESSION_CBA_CHK_05` Encroachment Clearance, `POSSESSION_CBA_CHK_06` Award + 21-day Form-III Window) as system-verified (`LOCKED BY LIVE DB STATE`) with live pass/fail reason if blocked, and allow officers with `possession.dispatch` / `possession.edit` permission (`<Can>`) to submit attestations & `FileUploader` proof uploads (`01, 03, 04, 07, 08`) via `/api/checklists/submit` / `updateChecklistSubmission`.
    4. Expose CTA footer button `"Proceed to Field Team Dispatch"` enabled exclusively when `isComplete === true` AND `unlockGate.can_dispatch === true`. Use `useAppTranslation('possession')` throughout.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `PossessionChecklistDrawer` renders the 8 Appendix C CBA rules from `master.checklist_requirement_rule` with live machine verification badges, officer file/attestation submission, SSE live refresh, and dispatch gating.
  </done>
</task>

<task type="auto">
  <name>Rework CbaChecklistTab with 7-Point Gate Console & canonical checklist integration</name>
  <files>
    src/modules/possession/components/tabs/CbaChecklistTab.tsx
  </files>
  <action>
    Replace the legacy 9-item local JSON implementation in `src/modules/possession/components/tabs/CbaChecklistTab.tsx`:
    1. Remove all references to hardcoded 9-item local array and `checklist_entity_context` ad-hoc mutations (`action: 'verify_cba_checklist'`).
    2. Render **Panel A: 7-Point CBA Statutory Unlock Gate Console** backed by live `GET /api/possession?proposal_id=${proposalId}&action=unlock_gate`:
       - Point 1: Compensation Award Published (`award_published`)
       - Point 2: Form-III 21-Day Statutory Window Cleared (`window_cleared`)
       - Point 3: Zero Unresolved Grievances (`active_grievance_count === 0`)
       - Point 4: Section 11 Gazette Published (`s11_notified` — hard blocker `S11_GAZETTE_NOT_PUBLISHED`)
       - Point 5: Form-II Land Use Certificate Verified (`form_ii_verified`)
       - Point 6: Zero Active Plot Encroachments (`active_encroachment_count === 0`)
       - Point 7: Satellite Freeze Baseline Captured (`freeze_baseline_captured`)
       Display exact remediation guidance & status badge (`PASSED` / `BLOCKED`) per point.
    3. Render **Panel B: 8-Item CBA Runtime Verification Checklist** using `<PossessionChecklistDrawer embedded possessionId={latestRecord.possession_id} proposalId={proposalId} ... />` when a CBA possession record/proposal exists, or show a clear prompt + `"Create CBA Possession Proposal"` button when no draft possession record exists yet.
    4. Use `useAppTranslation('possession')`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `CbaChecklistTab.tsx` displays the real 7-point gate status plus the canonical 8-item DB-backed checklist workspace with zero legacy 9-item JSON drafts remaining.
  </done>
</task>

<task type="auto">
  <name>Align CreateCbaPossessionProposalModal with RHF/Zod, PENDING plot selection & PP/<projCd>/<seq> output</name>
  <files>
    src/modules/possession/components/CreateCbaPossessionProposalModal.tsx
  </files>
  <action>
    Update `src/modules/possession/components/CreateCbaPossessionProposalModal.tsx`:
    1. Wire `useForm` + `zodResolver(CreateCbaProposalSchema)` (`mode: 'onTouched'`, `reValidateMode: 'onChange'`) and `<FormField>`/`<FormMessage>` wrapping proposal selection, `remarks`, and plot selection checkboxes (complying with `.agents/rules/validation.md`).
    2. Filter parent proposals strictly to CBA (`acq_mode_id === ACQ_MODE_ID.CBA`) having `pending_plots_count > 0`, and check `/api/possession?proposal_id=...&action=unlock_gate` on selection to display any `S11_GAZETTE_NOT_PUBLISHED` / 7-point gate warning upfront.
    3. Submit `POST /api/possession` with `action: 'create_cba_proposal'`; on success display generated canonical `PP/<projCd>/<seq>` reference number & initial `AWAITING_DISPATCH` `possession_id`, invalidate `['possession_records', proposalId]` + `['checklist', MODULE_CODES.POSSESSION]`, and navigate / invoke callback so user immediately sees the 8-item checklist!
    4. Replace all hardcoded English labels with `useAppTranslation('possession')`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `CreateCbaPossessionProposalModal.tsx` uses canonical RHF+Zod validation, enforces CBA Mode 1 `PENDING` plots, surfaces gate blockers, and cleanly opens the generated `PP/<projCd>/<seq>` proposal for 8-item verification.
  </done>
</task>

</tasks>

<verification>
- `npx tsc --noEmit` exits 0.
- Verify no legacy 9-item array or fake JSON checklist mutation remains in `CbaChecklistTab.tsx`.
</verification>

<success_criteria>
- CBA possession proposals mint canonical `PP/<projCd>/<seq>` records and feed seamlessly into the canonical 8-item runtime checklist and 7-point dispatch gate UI.
</success_criteria>

<output>
After completion, create `.gsd/phases/14/08-SUMMARY.md`.
</output>
