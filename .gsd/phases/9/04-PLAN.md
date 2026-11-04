---
phase: 9
plan: "04"
wave: 3
depends_on: ["02", "03"]
files_modified:
  - src/shared/components/coalrr/claims/FormIWizardForm.tsx
  - src/shared/components/coalrr/claims/LandLoserKycStep.tsx
  - src/shared/schemas/claim.schema.ts
  - src/app/api/claims/plot-search/route.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Form-I intake wizard adapts plot discovery strictly by acquisition regime: CBA searches Section 9 Gazette, RFCTLARR searches Section 19 Notice, and Direct Purchase searches by registered deed number (deed_reg_no)."
    - "Statutory Question 15 (opted_monetary_in_lieu_of_employment) is declared per-plot to govern the irrevocable XOR burn invariant (BR-2)."
    - "Citizen claim submission enforces 5 distinct wizard steps with real-time Zod validation (mode: 'onTouched', reValidateMode: 'onChange')."
  artifacts:
    - "src/app/api/claims/plot-search/route.ts provides regime-aware plot and deed candidate lookup."
    - "src/shared/components/coalrr/claims/FormIWizardForm.tsx renders the complete 5-step Form-I wizard with mode-adaptive discovery."
    - "src/shared/schemas/claim.schema.ts defines per-plot Field 15 monetary election and statutory declarations."
---

# Plan 9.04: Form-I 5-Step Citizen Wizard & Mode-Aware Plot Discovery

<objective>
Deliver the complete, mode-aware Form-I Citizen Intake 5-Step Wizard (`FormIWizardForm.tsx`) with regime-adaptive plot and deed discovery. Displaced citizens discovering their notified land can search by Section 9 Gazette notification (CBA Act), Section 19 Notice (RFCTLARR), or Registered Sale Deed Number (`deed_reg_no` for Direct Purchase). Each plot selection supports statutory Field 15 declarations (`opted_monetary_in_lieu_of_employment`) to enforce the irrevocable Money $\oplus$ Job XOR burn invariant (BR-2). The wizard enforces strict step-by-step validation: Identity $\rightarrow$ Plot/Share Discovery $\rightarrow$ Bank Details (AES-256-GCM) $\rightarrow$ Statutory Documents $\rightarrow$ Review & Submit.

Purpose: Provide an accessible, statutory-compliant digital application experience for project-affected citizens, eliminating manual paperwork errors, ensuring clear title linkage, and capturing statutory employment elections.
Output: Search API route `/api/claims/plot-search/route.ts`, refactored `FormIWizardForm.tsx`, updated `LandLoserKycStep.tsx`, and aligned Zod schema `claim.schema.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 9 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-3, DEC-16, DEC-38)
- .agent-memory/business-rules.md (BR-2, BR-9, BR-14, BR-31)
- docs/module-data-contracts.md (Contract C4, C5)
- src/shared/components/coalrr/claims/FormIWizardForm.tsx
- src/shared/components/coalrr/claims/LandLoserKycStep.tsx
- src/shared/schemas/claim.schema.ts
</context>

<tasks>

<task type="auto">
  <name>Author Regime-Aware Plot & Deed Search API Route</name>
  <files>
    src/app/api/claims/plot-search/route.ts
    src/shared/schemas/claim.schema.ts
  </files>
  <action>
    1. Create `src/app/api/claims/plot-search/route.ts`:
       - Supports query parameters: `mode_id` (number), `query` (string), `proposal_id` (optional).
       - Mode-aware query logic:
         - **CBA (Mode 1)**: Search `acquisition.plot_schedule` where `del_ts IS NULL`, `acq_status = 'PUBLISHED'`, `annexure_state != 'B'`, joined with `acquisition.acq_proposal` where `gazette_s9_dt IS NOT NULL`. Match `plot_no` or `jl_no` or `mouza_name`. Include pre-populated slices from `claims.share_register`.
         - **RFCTLARR (Mode 2)**: Search `acquisition.plot_schedule` where `del_ts IS NULL`, `acq_status = 'PUBLISHED'`, `annexure_state != 'B'`, joined with `acquisition.acq_proposal` where `s19_notified_dt IS NOT NULL`. Match `plot_no` or `jl_no`. Include pre-populated slices from `claims.share_register`.
         - **Direct Purchase (Mode 6)**: Search `acquisition.plot_schedule` where `deed_reg_no ILIKE :query` or search registered deed metadata. Returns deed registration number, seller party name, declared deed acreage, and schedule ID.
       - Return formatted results: `schedule_id`, `plot_no`, `mouza_name`, `khatian_no`, `available_area`, `deed_reg_no`, `mode_id`.
    2. In `src/shared/schemas/claim.schema.ts`:
       - Update `submitClaimSchema`:
         - Enforce `plot_entries`: array of plots where each entry contains `plot_no`, `khatian_no`, `own_share_acres`, and mandatory boolean `opted_monetary_in_lieu_of_employment`.
         - Add optional `deed_reg_no`, `deed_date`, `deed_seller_name` for Direct Purchase claims.
         - Ensure error messages consume canonical translation keys (`validation.*`).

    AVOID: Returning Annexure B or dropped plots in search results.
    USE: Exact mode branching with constants from `module-codes.config.ts`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `/api/claims/plot-search/route.ts` is implemented and `submitClaimSchema` supports per-plot Field 15 and deed registration fields.
  </done>
</task>

<task type="auto">
  <name>Refactor FormIWizardForm and LandLoserKycStep for 5-Step Flow</name>
  <files>
    src/shared/components/coalrr/claims/FormIWizardForm.tsx
    src/shared/components/coalrr/claims/LandLoserKycStep.tsx
  </files>
  <action>
    1. In `src/shared/components/coalrr/claims/FormIWizardForm.tsx`:
       - Configure React Hook Form with `resolver: zodResolver(submitClaimSchema)`, `mode: 'onTouched'`, `reValidateMode: 'onChange'`.
       - Implement 5 steps with accessible stepper UI:
         - **Step 1: Identity & KYC**: Citizen PAN (with HMAC verification badge), claimant full name, father/husband name, DOB, mobile, Aadhaar last-4, and permanent address.
         - **Step 2: Mode-Aware Plot & Share Discovery**: Calls `/api/claims/plot-search`. If Direct Purchase: renders Deed Search input (`deed_reg_no`). If CBA/RFCTLARR: renders Mouza/Plot dropdown and Khatian slice selection.
         - **Step 3: Bank Account Verification**: Bank name, branch name, account number, IFSC code with instant branch resolution, and account holder confirmation.
         - **Step 4: Documents & Statutory Declarations**:
           - Document uploads: Identity proof, title deed / registered sale deed, bank passbook, and signed affidavit.
           - Statutory Declarations: Q9 (prior compensation), Q11 (prior employment), Q12 (disputes), Q13 (encumbrances), Q14 (possession capability).
           - **Field 15 (Per-Plot Monetary Election)**: Switch/checkbox for each selected plot: "Opt for One-Time Monetary Compensation in lieu of statutory employment (irrevocably burns job entitlement for this plot share per BR-2)".
         - **Step 5: Review & Submit**:
           - Calculates cumulative claim acres; displays Form-V Nominee Pool eligibility badge ($\ge 2.0000$ ac).
           - Summary of plots, bank details, and Field 15 selections.
           - Submit button calling `POST /api/claims` or `SubmitClaimUseCase`.
    2. In `src/shared/components/coalrr/claims/LandLoserKycStep.tsx`:
       - Align KYC step props and state with the 5-step wizard flow, preserving auto-fill capabilities from citizen authentication.

    AVOID: Unwrapped inputs without `<FormField>` / `<FormMessage>`.
    USE: Accessible form components with ARIA descriptions and translation helpers.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `FormIWizardForm.tsx` and `LandLoserKycStep.tsx` render the 5-step wizard with mode-aware discovery and compile cleanly.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] Plot discovery searches Section 9 for CBA, Section 19 for RFCTLARR, and `deed_reg_no` for Direct Purchase.
- [ ] Per-plot Field 15 (`opted_monetary_in_lieu_of_employment`) is captured.
- [ ] Form uses `mode: 'onTouched'` and `reValidateMode: 'onChange'`.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Form-I 5-step citizen intake wizard delivered and verified.
</success_criteria>
