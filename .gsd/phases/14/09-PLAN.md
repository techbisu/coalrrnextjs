---
phase: 14
plan: "09"
type: execute
wave: 6
depends_on:
  - "14.07"
  - "14.08"
files_modified:
  - src/shared/components/coalrr/views/StateBadge.tsx
  - src/modules/possession/components/MobileFieldCaptureModal.tsx
  - src/modules/possession/components/PossessionListView.tsx
  - src/modules/possession/components/tabs/PossessionOverviewTab.tsx
  - src/modules/possession/components/tabs/PossessionStructuresTab.tsx
  - src/modules/possession/components/tabs/PossessionDocumentsTab.tsx
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "StateBadge.tsx includes distinct semantic colors and labels for all 7 canonical possession lifecycle states (AWAITING_DISPATCH, DISPATCHED, CAPTURED, GEOTAG_VERIFIED, SIGNED_LOCKED, INCOMPLETE, REJECTED) plus plot possession statuses (PENDING, TAKEN)."
    - "MobileFieldCaptureModal.tsx (dead hardcoded GPS/officer/device mock) is deleted/retired cleanly with zero remaining imports anywhere in src/."
    - "PossessionListView.tsx opens selected row proposals/records accurately instead of hardcoding rows[0]."
    - "PossessionOverviewTab.tsx handles empty plot arrays cleanly instead of stuck 'Loading plot records...', PossessionStructuresTab.tsx formats real taken_ts/locked_ts/follow_up_date instead of '15 Jan 2026', and PossessionDocumentsTab.tsx displays live Form-II, Form-III, Form-IV status & real /api/files/[fileId]/download links (zero fake green cards or PUB-FORM-III-CBA-TRANSPARENCY fallback)."
  artifacts:
    - "src/shared/components/coalrr/views/StateBadge.tsx"
    - "src/modules/possession/components/PossessionListView.tsx"
    - "src/modules/possession/components/tabs/PossessionOverviewTab.tsx"
    - "src/modules/possession/components/tabs/PossessionStructuresTab.tsx"
    - "src/modules/possession/components/tabs/PossessionDocumentsTab.tsx"
---

# Plan 14.09: StateBadge Lifecycle Colours, Retire Mobile Mock & Purge List/Tab Stubs

<objective>
Add full color semantics for the 7-state Possession lifecycle to `StateBadge`, delete the dead mock `MobileFieldCaptureModal`, and clean up all hardcoded stubs (`rows[0]`, stuck loading spinner, `'15 Jan 2026'`, fake green document cards, fallback `'PUB-FORM-III-CBA-TRANSPARENCY'`) across the M5 list view and overview/structures/documents tabs (`F6`, `F8`, SOP §10.3 & §10.5).
</objective>

<context>
Load these files for context:
- src/core/workflow/config/workflow-states.config.ts (WORKFLOW_STATES.POSSESSION)
- src/lib/utils/formatters.ts (formatDate)
- src/shared/components/coalrr/views/StateBadge.tsx
- src/modules/possession/components/MobileFieldCaptureModal.tsx
- src/modules/possession/components/PossessionListView.tsx
- src/modules/possession/components/tabs/PossessionOverviewTab.tsx
- src/modules/possession/components/tabs/PossessionStructuresTab.tsx
- src/modules/possession/components/tabs/PossessionDocumentsTab.tsx
- docs/gap/M5_Physical_Possession_Production_Review_SOP.md (Sections 10.3, 10.5)
</context>

<tasks>

<task type="auto">
  <name>Add 7 possession lifecycle + plot possession colors to StateBadge & retire MobileFieldCaptureModal</name>
  <files>
    src/shared/components/coalrr/views/StateBadge.tsx
    src/modules/possession/components/MobileFieldCaptureModal.tsx
  </files>
  <action>
    1. Inspect `src/shared/components/coalrr/views/StateBadge.tsx` and add semantic styling entries (supporting light + dark mode Tailwind classes matching existing badges) for every M5 state from SOP §10.3:
       - `AWAITING_DISPATCH` (slate/neutral)
       - `DISPATCHED` (blue/info)
       - `CAPTURED` (amber/yellow)
       - `GEOTAG_VERIFIED` (indigo/cyan)
       - `SIGNED_LOCKED` (emerald/green verified lock)
       - `INCOMPLETE` (orange warning)
       - `REJECTED` (red destructive)
       - `PENDING` (slate/amber plot unpossessed) and `TAKEN` (emerald plot possessed)
       Add normalized uppercase lookup so minor casing variance never falls back to blank gray badges.
    2. Delete `src/modules/possession/components/MobileFieldCaptureModal.tsx` (or check zero imports via codebase-memory `search_code` across `src/` so removal leaves zero dangling references).
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    All 7 possession lifecycle states and `PENDING`/`TAKEN` plot states render distinct semantic badges in `StateBadge.tsx`, and `MobileFieldCaptureModal.tsx` is deleted with zero broken imports.
  </done>
</task>

<task type="auto">
  <name>Fix rows[0] selection bug in PossessionListView & empty/date stubs in Overview/Structures tabs</name>
  <files>
    src/modules/possession/components/PossessionListView.tsx
    src/modules/possession/components/tabs/PossessionOverviewTab.tsx
    src/modules/possession/components/tabs/PossessionStructuresTab.tsx
  </files>
  <action>
    1. Fix `src/modules/possession/components/PossessionListView.tsx`:
       - Locate hardcoded `rows[0]` usage when invoking modal/direct action and bind strictly to the user's clicked/selected row (`selectedProposalForDirect`), disabling row quick-actions cleanly if proposal metadata or `acq_mode_id` is missing, and rendering localized labels via `useAppTranslation('possession')`.
       - Ensure `<DirectPossessionModal>` receives the row's real `acq_mode_id` (no silent DP/CBA override).
    2. Fix `src/modules/possession/components/tabs/PossessionOverviewTab.tsx`:
       - Distinguish `isLoading` (spinner) from loaded empty state (`plots.length === 0`) so empty proposals render a clear informative EmptyState message (`t('possession.no_plots_title', ...)`) instead of being permanently stuck displaying `'Loading plot records...'`.
    3. Fix `src/modules/possession/components/tabs/PossessionStructuresTab.tsx`:
       - Remove the hardcoded `'15 Jan 2026'` follow-up/inspection date string; read real `record.follow_up_date`, `record.taken_ts`, or `record.locked_ts` and format via `@/lib/utils/formatters` (`formatDate`) + `useAppTranslation('possession')`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `PossessionListView`, `PossessionOverviewTab`, and `PossessionStructuresTab` use real row/record state with zero `rows[0]`, stuck loading messages, or `'15 Jan 2026'` literals.
  </done>
</task>

<task type="auto">
  <name>Replace hardcoded Form-II/III/IV cards & fallback IDs in PossessionDocumentsTab with live artifacts</name>
  <files>
    src/modules/possession/components/tabs/PossessionDocumentsTab.tsx
  </files>
  <action>
    Refactor `src/modules/possession/components/tabs/PossessionDocumentsTab.tsx`:
    1. Remove all hardcoded green `"VERIFIED / AVAILABLE"` Form-II & Form-III static cards and delete fallback constant `'PUB-FORM-III-CBA-TRANSPARENCY'`.
    2. Query real statutory document status for the proposal/record (`form_ii_instance_id`, `form_iii_publication_id` / `window_cleared` from unlock gate, and `form_iv_instance_id` / `deed_reference` + `collector_proof_file_id` from `record`).
    3. Render mode-aware status cards:
       - Form-II (CBA prerequisite): live status badge (`Verified` / `Pending Generation`), instance code & download/view button via `/api/files/[fileId]/download` when generated.
       - Form-III Public Notice & 21-Day Transparency Window (CBA/RFCTLARR): live publication ref & grievance countdown from DB — never `'PUB-FORM-III-CBA-TRANSPARENCY'`.
       - Form-IV Handing/Taking Certificate (CBA & RFCTLARR): live status, file size/timestamp, real `/api/files/[fileId]/download?format=pdf` (and DOCX) download buttons; for Direct Purchase (`acq_mode_id === 6`), clearly display `"Symbolic Handover via Registered Sale Deed (${record.deed_reference}) — Form-IV Not Required (BR-4)"` instead of a broken certificate placeholder.
       - Collector Paper Proof PDF & Boundary Field Photos: live thumbnail/download links from `record.collector_proof_file_id`, `record.seller_proof_file_id`, and `record.photo_file_ids`.
    4. Use `useAppTranslation('possession')` throughout.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `PossessionDocumentsTab.tsx` displays exclusively live DB-backed document status and authentic `/api/files/[fileId]/download` links with zero hardcoded green cards or fallback strings.
  </done>
</task>

</tasks>

<verification>
- `npx tsc --noEmit` exits 0.
- `MobileFieldCaptureModal.tsx` absent and zero `'15 Jan 2026'` / `'PUB-FORM-III-CBA-TRANSPARENCY'` strings in `src/modules/possession/`.
</verification>

<success_criteria>
- All 7 Possession lifecycle states render consistently in `StateBadge`, `MobileFieldCaptureModal` is retired, and overview/list/structures/documents tabs show live DB state accurately.
</success_criteria>

<output>
After completion, create `.gsd/phases/14/09-SUMMARY.md`.
</output>
