---
phase: 16
plan: "07"
type: execute
wave: 4
depends_on:
  - "16.05"
  - "16.06"
files_modified:
  - src/shared/components/coalrr/views/EmploymentView.tsx
  - src/shared/components/coalrr/views/EmploymentWizardView.tsx
  - src/shared/components/coalrr/views/NominationView.tsx
  - src/modules/employment/components/details/NomineePoolDetailView.tsx
  - src/modules/employment/components/sections/PoolHeaderSection.tsx
  - src/modules/employment/components/sections/PoolProgressBar.tsx
  - src/shared/components/coalrr/StateBadge.tsx
  - src/app/citizen/components/NomineeDocumentCenterModal.tsx
  - src/app/citizen/components/NomineeDashboardView.tsx
  - prisma/seed/translations.seed.ts
  - prisma/seed/translations.bn.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "EmploymentView.tsx and StateBadge.tsx support the canonical Part B2 8-state workflow (FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED, plus REJECTED), render 9-Gate status (removing '8-Gate' copy & offline milestone tracking), remove hardcoded ?? 100 / ?? 50 fallbacks (:389, :393), capture optional advisory recommended_unit_cd / recommended_post_title / proposal_notes via ProposalDraftSchema (NO joining_date) at UNIT_VERIFICATION -> PROPOSAL_DRAFTED, retain post_title / unit_cd / joining_date via AppointNomineeSchema in GM_LRE's Appoint modal at WEBSITE_PUBLICATION -> APPOINTED (prefilled from proposal_details / project_mine.mine_cd + employmentConfig.defaultPostTitle 'General Mazdoor (Cat-I)', NEVER hardcoded 'UNIT-01'), and gate Appoint strictly via canonical <RoleGuard role='GM_LRE'> / usePermission."
    - "EmploymentWizardView.tsx replaces local EMPLOYMENT_THRESHOLD = 2.0 with employmentConfig.minPoolAcreage, binds Form-V + declaration cleanly in useForm({ resolver: zodResolver(...), mode: 'onTouched', reValidateMode: 'onChange' }) with <FormField>/<FormMessage>, and consumes pool.status === 'THRESHOLD_MET' && pool.apply_button_unlocked."
    - "NominationView.tsx, NomineePoolDetailView.tsx, PoolHeaderSection.tsx, PoolProgressBar.tsx, NomineeDocumentCenterModal.tsx, and NomineeDashboardView.tsx handle 'APPLICATION_SUBMITTED' pool status cleanly, fix NomineePoolDetailView.tsx:73 so poss_status === 'TAKEN' counts as possessed alongside 'SIGNED_LOCKED'/'COMPLETED'/'POSSESSION_TAKEN', replace THRESHOLD_ACRES = 2.0 with employmentConfig.minPoolAcreage, fix NomineeDocumentCenterModal.tsx:181-227 signed Form-A attach/remove rollback & contribution_id scoping (zero premature success toast or unrolled optimistic slot update on PATCH error), surface signed_form_a_count / active_contribution_count & all_form_a_uploaded badges ('Form-A Pending (1/2)' vs 'Form-A Complete') gating Form-V submission in NomineeDashboardView.tsx & NomineePoolDetailView.tsx, and eliminate DEC-62 forbidden numbered/non-semantic classes (bg-success-600, bg-muted400)."
    - "prisma/seed/translations.seed.ts (en/hi) and prisma/seed/translations.bn.ts (bn) seed all new workflow stage labels (ACCEPTED, PROPOSAL_DRAFTED, APPLICATION_SUBMITTED), Form-A completeness badges ('Form-A Pending ({signed}/{total})', 'Form-A Complete') & upload/remove rollback messages across citizen/document_center/employment/nomination namespaces, 9-Gate offline milestone labels, advisory proposal draft fields (recommended_unit_cd, recommended_post_title, proposal_notes), final Appoint posting fields (post_title, unit_cd, joining_date), and validation.* keys while preserving Bengali script integrity."
  artifacts:
    - "src/shared/components/coalrr/views/EmploymentView.tsx"
    - "src/shared/components/coalrr/views/EmploymentWizardView.tsx"
    - "src/shared/components/coalrr/views/NominationView.tsx"
    - "src/modules/employment/components/details/NomineePoolDetailView.tsx"
    - "src/modules/employment/components/sections/PoolHeaderSection.tsx"
    - "src/modules/employment/components/sections/PoolProgressBar.tsx"
    - "src/shared/components/coalrr/StateBadge.tsx"
    - "src/app/citizen/components/NomineeDocumentCenterModal.tsx"
    - "src/app/citizen/components/NomineeDashboardView.tsx"
    - "prisma/seed/translations.seed.ts"
    - "prisma/seed/translations.bn.ts"
  key_links:
    - "Unit DRAFT_PROPOSAL form in EmploymentView.tsx submits advisory ProposalDraftSchema payload via PATCH/advance to Container.advanceEmploymentWorkflowUseCase (Plans 16.05/16.06), and HQ GM_LRE Appoint modal reads advisory proposal_details / acquiring mine_cd + 'General Mazdoor (Cat-I)' defaults and submits AppointNomineeSchema (post_title, unit_cd, joining_date) + Idempotency-Key to POST /api/employment/[id]/appoint."
    - "NomineeDocumentCenterModal.tsx calls PATCH /api/claims/nomination-form-a (validated by AttachSignedFormASchema -> AttachSignedFormAUseCase in Plan 16.06) and rolls back slot state on error; NomineeDashboardView.tsx & NomineePoolDetailView.tsx consume signed_form_a_count/active_contribution_count/all_form_a_uploaded from GetNomineePoolsUseCase/DetailUseCase (Plan 16.05)."
    - "All new UI labels and Zod error keys in EmploymentView, EmploymentWizardView, NomineeDashboardView, NomineeDocumentCenterModal, and StateBadge match seeded keys in translations.seed.ts and translations.bn.ts."
---

# Plan 16.07: Frontend Employment/Nomination UI, Proposal Capture & i18n Alignment

<objective>
Synchronize all Employment and Nominee Pool frontend views, badges, progress bars, forms, and trilingual translation seeds (`en`/`hi`/`bn`) with the canonical Part B2 8-state machine (`FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED`), SOP Step 7.F split (Unit advisory `ProposalDraftSchema` without `joining_date` vs HQ `GM_LRE` Appoint modal `{post_title, unit_cd, joining_date}` prefilled from `recommended_unit_cd`/`mine_cd` + `'General Mazdoor (Cat-I)'`), fail-closed 9-gate readiness checks, `APPLICATION_SUBMITTED` pool lock state, `DEC-62` semantic styling tokens, and canonical `react-hook-form` + `validation.*` UX rules (`validation.md`).

Purpose: Eliminate stale "8-Gate", `'UNIT-01'`, and `2.0`/`50`/`100` client hardcodings, separate Unit advisory recommendation (`PROPOSAL_DRAFTED`) from HQ final appointment order issuance (`APPOINT`), fix the missing `'TAKEN'` possession status check, and guarantee full `en`/`hi`/`bn` i18n coverage.
Output: Realigned Employment & Nomination React views, semantic badges/bars, and synchronized translation seeds.
</objective>

<context>
Load these files for context:
- .gsd/phases/16/RESEARCH.md (Sections 3.3, 4.1, 4.2)
- .agents/rules/ui-consistency.md
- .agents/rules/validation.md
- .agents/rules/translations.md
- AGENTS.md (Role & Permission Verification, DEC-62 semantic classes)
- src/core/config/employment.config.ts (from Plan 16.02)
- src/shared/schemas/employment-application.schema.ts (from Plan 16.02)
- src/shared/components/coalrr/views/EmploymentView.tsx
- src/shared/components/coalrr/views/EmploymentWizardView.tsx
- src/shared/components/coalrr/views/NominationView.tsx
- src/modules/employment/components/details/NomineePoolDetailView.tsx
- src/modules/employment/components/sections/PoolHeaderSection.tsx
- src/modules/employment/components/sections/PoolProgressBar.tsx
- src/shared/components/coalrr/StateBadge.tsx
- prisma/seed/translations.seed.ts
- prisma/seed/translations.bn.ts
</context>

<tasks>

<task type="auto">
  <name>Align EmploymentView & StateBadge to 8 canonical states, 9-Gate UI, PROPOSAL_DRAFTED form & DEC-62 tokens</name>
  <files>
    src/shared/components/coalrr/views/EmploymentView.tsx
    src/shared/components/coalrr/StateBadge.tsx
  </files>
  <action>
    1. Update `src/shared/components/coalrr/StateBadge.tsx`:
       - Add styling & i18n badge mappings for `'ACCEPTED'`, `'PROPOSAL_DRAFTED'`, and `'APPLICATION_SUBMITTED'` using purely semantic Tailwind tokens (`bg-info/10 text-info`, `bg-warning/10 text-warning`, `bg-success/10 text-success`, etc. — NO numbered color utilities per `DEC-62`).
    2. Update `src/shared/components/coalrr/views/EmploymentView.tsx`:
       - Replace `"8-Gate"` static copy with translation keys reflecting `"9-Gate"` (`t('employment.nine_gate_title')`, showing Gate 9 offline statutory milestones: `SCREENING_COMMITTEE_CLEARANCE`, `GAZETTE_PUBLICATION`, `MEDICAL_FITNESS_CERTIFICATE`, `POLICE_VERIFICATION_CLEARANCE`, `DIRECTOR_PERSONNEL_SANCTION`, `CMD_SANCTION`, `BOARD_RESOLUTION` clearly as HQ L&RE-recorded offline milestones per `BR-55`).
       - Add `'ACCEPTED'` (intake accepted) and `'PROPOSAL_DRAFTED'` (Unit advisory recommendation) stages cleanly in canonical **Part B2 sequence** (`FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED`) to workflow steppers, filter tabs, and action buttons (`Accept` from `FORM_V_SUBMITTED`, `Start Unit Verification` from `ACCEPTED`, `Draft Proposal` from `UNIT_VERIFICATION`, `Appoint` from `WEBSITE_PUBLICATION`); remove `'POOLING'`/`'THRESHOLD_MET'` from application stage tabs.
       - Remove `:389, :393` hardcoded `?? 100` and `?? 50` quota/threshold fallbacks — display fail-closed `0` / explicit `'Not Sanctioned'` indicator when project quota is missing/zero.
       - Implement **Unit Advisory `DRAFT_PROPOSAL` (`UNIT_VERIFICATION -> PROPOSAL_DRAFTED`)** workspace modal/form wired via `useForm({ resolver: zodResolver(ProposalDraftSchema), mode: 'onTouched', reValidateMode: 'onChange' })` with `<FormField>` + `<FormMessage>` (`validation.md`) capturing optional advisory `recommended_unit_cd` (prefilled from acquiring `project_mine.mine_cd`), `recommended_post_title` (prefilled from `employmentConfig.defaultPostTitle`), and `proposal_notes` (**explicitly NO `joining_date` input!**).
       - Implement **HQ `GM_LRE` Appoint (`WEBSITE_PUBLICATION -> APPOINTED`)** modal wired via `useForm({ resolver: zodResolver(AppointNomineeSchema), mode: 'onTouched', reValidateMode: 'onChange' })` retaining **`post_title`**, **`unit_cd`**, and **`joining_date`** (`YYYY-MM-DD`), prefilled cleanly from `application.proposal_details?.recommended_post_title ?? employmentConfig.defaultPostTitle` (`'General Mazdoor (Cat-I)'`) and `application.proposal_details?.recommended_unit_cd ?? primaryProjectMineCode` (**remove hardcoded `'UNIT-01'` default!**), gated via `<RoleGuard role="GM_LRE">` / `hasRole('GM_LRE')` + `usePermission()` (`employment.appoint`), generating and sending a stable UUID `Idempotency-Key` header per submission attempt to `POST /api/employment/[id]/appoint`.
       - Replace every `DEC-62` violation (`bg-success-600`, numbered slate/emerald/amber classes) with semantic design tokens (`bg-success`, `text-success-foreground`, `bg-muted`, etc.).
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const ev=fs.readFileSync('src/shared/components/coalrr/views/EmploymentView.tsx','utf8'); const sb=fs.readFileSync('src/shared/components/coalrr/StateBadge.tsx','utf8'); if(ev.includes('8-Gate')||ev.includes('?? 50')||ev.includes('?? 100')||ev.includes('UNIT-01')||ev.includes('bg-success-600')||!ev.includes('ProposalDraftSchema')||!ev.includes('AppointNomineeSchema')||!sb.includes('PROPOSAL_DRAFTED')||!sb.includes('ACCEPTED')){process.exit(1);} console.log('EmploymentView & StateBadge verified');"` -> passes cleanly.
  </verify>
  <done>`EmploymentView` and `StateBadge` render Part B2 states (`ACCEPTED`, `PROPOSAL_DRAFTED`), `APPLICATION_SUBMITTED`, and 9-Gate offline milestone status via semantic `DEC-62` tokens, fail-closed quota displays, Unit advisory `ProposalDraftSchema` (no `joining_date`), and HQ `GM_LRE` `AppointNomineeSchema` (`post_title`, `unit_cd`, `joining_date` prefilled without `'UNIT-01'`).</done>
</task>

<task type="auto">
  <name>Align EmploymentWizardView, NominationView, Pool components, NomineeDocumentCenterModal & NomineeDashboardView</name>
  <files>
    src/shared/components/coalrr/views/EmploymentWizardView.tsx
    src/shared/components/coalrr/views/NominationView.tsx
    src/modules/employment/components/details/NomineePoolDetailView.tsx
    src/modules/employment/components/sections/PoolHeaderSection.tsx
    src/modules/employment/components/sections/PoolProgressBar.tsx
    src/app/citizen/components/NomineeDocumentCenterModal.tsx
    src/app/citizen/components/NomineeDashboardView.tsx
  </files>
  <action>
    1. Update `src/shared/components/coalrr/views/EmploymentWizardView.tsx`:
       - Replace `EMPLOYMENT_THRESHOLD = 2.0` with `employmentConfig.minPoolAcreage`.
       - Wire `FormV` bio-data fields AND `declaration` checkbox inside `useForm({ resolver: zodResolver(ApplyEmploymentSchema), mode: 'onTouched', reValidateMode: 'onChange', defaultValues: ... })` wrapped with shared `<FormField>`/`<FormMessage>` (`aria-invalid`, `aria-describedby`, `role="alert"`, `min-h-[1.25rem]`).
       - Gate submission CTA strictly on `pool.status === employmentConfig.poolStatuses.THRESHOLD_MET && Boolean(pool.apply_button_unlocked)` AND `Boolean(pool.all_form_a_uploaded)` (displaying clear disabled status for `APPLICATION_SUBMITTED`, `CONSUMED`, `FORMING`, or pending Form-A co-owner uploads).
    2. Update `src/shared/components/coalrr/views/NominationView.tsx`:
       - Replace `THRESHOLD_ACRES = 2.0` with `employmentConfig.minPoolAcreage`, clean up `DEC-62` numbered Tailwind utilities, and handle `'APPLICATION_SUBMITTED'` pool status badge cleanly.
    3. Update `src/modules/employment/components/details/NomineePoolDetailView.tsx`, `PoolHeaderSection.tsx`, and `PoolProgressBar.tsx`:
       - In `NomineePoolDetailView.tsx:73`, fix patta/possession readiness check so `'TAKEN'` is accepted alongside `'SIGNED_LOCKED'`, `'COMPLETED'`, and `'POSSESSION_TAKEN'` (eliminating UI contradiction with Gate 8!).
       - Surface Form-A completeness badge (`"Form-A Pending ({signed}/{total})"` vs `"Form-A Complete"` using `signed_form_a_count`, `active_contribution_count`, `all_form_a_uploaded`) and gate Form-V submit when `!all_form_a_uploaded`.
       - Replace `bg-success-600` (`:534`), `bg-success/10` / `bg-muted400` typos (`PoolProgressBar.tsx`), and any numbered color tokens with semantic Tailwind classes (`DEC-62`), and display `'APPLICATION_SUBMITTED'` state cleanly.
    4. Fix `src/app/citizen/components/NomineeDocumentCenterModal.tsx` (`:181–227`) & `src/app/citizen/components/NomineeDashboardView.tsx`:
       - In `NomineeDocumentCenterModal.tsx`: pass optional `contribution_id` cleanly on signed Form-A attach/remove; **await `PATCH /api/claims/nomination-form-a` BEFORE committing optimistic UI state or showing success toasts** — check `!res.ok` / parse JSON error, roll back `docSlots` to prior snapshot and show `toast.error(...)` on failure instead of `.catch(console.warn)` + `toast.success`/`toast.info`; send `{ pool_id, contribution_id, signed_form_a_doc_id: null, action: 'remove' }` cleanly for `:220` removal.
       - In `NomineeDashboardView.tsx`: render `signed_form_a_count / active_contribution_count` & `all_form_a_uploaded` completeness badges (`"Form-A Pending (1/2)"` vs `"Form-A Complete"` via i18n keys) per pool, and block opening/submitting Form-V (`NomineeApplicationWizardView`) when `!all_form_a_uploaded` (in addition to threshold lock).
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const w=fs.readFileSync('src/shared/components/coalrr/views/EmploymentWizardView.tsx','utf8'); const n=fs.readFileSync('src/shared/components/coalrr/views/NominationView.tsx','utf8'); const d=fs.readFileSync('src/modules/employment/components/details/NomineePoolDetailView.tsx','utf8'); const pb=fs.readFileSync('src/modules/employment/components/sections/PoolProgressBar.tsx','utf8'); const dm=fs.readFileSync('src/app/citizen/components/NomineeDocumentCenterModal.tsx','utf8'); const dv=fs.readFileSync('src/app/citizen/components/NomineeDashboardView.tsx','utf8'); if(w.includes('EMPLOYMENT_THRESHOLD = 2')||n.includes('THRESHOLD_ACRES = 2')||!d.includes(\"'TAKEN'\")||d.includes('bg-success-600')||pb.includes('bg-muted400')||dm.includes('console.warn')||!dm.includes('res.ok')||!dv.includes('all_form_a_uploaded')||!d.includes('all_form_a_uploaded')){process.exit(1);} console.log('Wizard, Pool & Citizen Document UI verified');"` -> passes cleanly.
  </verify>
  <done>`EmploymentWizardView`, `NominationView`, `NomineePoolDetailView`, `PoolHeaderSection`, `PoolProgressBar`, `NomineeDocumentCenterModal` (clean remove + rollback), and `NomineeDashboardView` (Form-A completeness badges + Form-V gate) use canonical config, `onTouched` validation, `'TAKEN'` parity, and `DEC-62` semantic styling.</done>
</task>

<task type="auto">
  <name>Add trilingual (en/hi/bn) translations for Phase 16 states, Form-A badges, 9 gates, proposal form & validation keys</name>
  <files>
    prisma/seed/translations.seed.ts
    prisma/seed/translations.bn.ts
  </files>
  <action>
    1. Locate the `employment`, `nomination`, `citizen`, `document_center`, `common`, and `validation` translation namespaces inside `prisma/seed/translations.seed.ts` and add complete English (`en`) and Hindi (`hi`) entries for:
       - Workflow & pool state labels: `ACCEPTED`, `PROPOSAL_DRAFTED`, `APPLICATION_SUBMITTED`.
       - Multi-landowner Form-A completeness & document modal error/rollback keys (`form_a_pending_ratio`: `"Form-A Pending ({signed}/{total})"`, `form_a_complete`: `"Form-A Complete"`, `form_a_all_required_before_apply`, `upload_sync_failed`, `remove_sync_failed`).
       - 9-Gate labels & Gate 9 offline milestone headings (`SCREENING_COMMITTEE_CLEARANCE`, `GAZETTE_PUBLICATION`, `MEDICAL_FITNESS_CERTIFICATE`, `POLICE_VERIFICATION_CLEARANCE`, `DIRECTOR_PERSONNEL_SANCTION`, `CMD_SANCTION`, `BOARD_RESOLUTION`, fail-closed zero quota message).
       - Unit advisory proposal draft fields & final HQ appointment posting fields (`recommended_unit_cd`, `recommended_post_title`, `proposal_notes`, `draft_proposal_title`, `post_title`, `unit_cd`, `joining_date`, `confirm_appoint_order`).
       - Any new `validation.*` keys introduced across Plan `16.02` & `16.06` (`ProposalDraftSchema` / `ApplyEmploymentSchema` / `PatchEmploymentApplicationSchema` / `AppointNomineeSchema` / `AttachSignedFormASchema` / `RevokeContributionSchema`).
    2. Add matching Bengali (`bn`) keys under identical `module` + `key` paths in `prisma/seed/translations.bn.ts`:
       - Verify strictly Bengali Unicode script (zero Devanagari characters), SOP-compliant domain terminology, and verbatim preservation of placeholders (`{signed}`, `{total}`, `{count}`, `{code}`, `{area}`, `{name}`).
    3. Explicitly remind/document whether DB translation seed needs re-running (`npx tsx prisma/seed/translations.seed.ts`) in Summary.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const ts=fs.readFileSync('prisma/seed/translations.seed.ts','utf8'); const bn=fs.readFileSync('prisma/seed/translations.bn.ts','utf8'); if(!ts.includes('PROPOSAL_DRAFTED')||!ts.includes('ACCEPTED')||!ts.includes('{signed}')||!bn.includes('PROPOSAL_DRAFTED')||!bn.includes('ACCEPTED')||!bn.includes('{signed}')||/[\u0900-\u097F]/.test(bn)){process.exit(1);} console.log('Trilingual translations verified');"` -> passes cleanly with zero Devanagari leakage into `translations.bn.ts`.
  </verify>
  <done>All new employment states, 9-gate milestone copy, proposal posting labels, and Zod validation keys are defined across `en`, `hi`, and `bn` translation seeds cleanly with zero TypeScript errors.</done>
</task>

</tasks>

<verification>
1. `npx tsc --noEmit` succeeds cleanly across all modified UI components and translation seeds.
2. Zero `'8-Gate'`, `?? 50`, `?? 100`, `bg-success-600`, `bg-muted400`, or hardcoded `2.0` thresholds remain in modified Employment/Nomination components.
</verification>

<success_criteria>
Frontend portals accurately drive the canonical Part B2 8-state workflow (`UNIT_VERIFICATION -> PROPOSAL_DRAFTED` advisory draft -> `WEBSITE_PUBLICATION -> APPOINTED` `GM_LRE` modal with `post_title`, `unit_cd`, `joining_date` prefilled without `'UNIT-01'` and `Idempotency-Key`), show 9-Gate offline milestone compliance, render `APPLICATION_SUBMITTED` pool lock & `'TAKEN'` patta possession consistently, and localize cleanly across English, Hindi, and Bengali.
</success_criteria>

<output>
After completion, create `.gsd/phases/16/16-07-SUMMARY.md`
</output>
