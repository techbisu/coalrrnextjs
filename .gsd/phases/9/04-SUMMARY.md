# Phase 9 Plan 04 Summary: Form-I 5-Step Citizen Wizard & Mode-Aware Plot Discovery

## Overview
Plan 9.04 delivers the complete, mode-aware Form-I Citizen Intake 5-Step Wizard (`FormIWizardForm.tsx`) with regime-adaptive plot and deed discovery, statutory per-plot Field 15 declarations (`opted_monetary_in_lieu_of_employment`) enforcing the irrevocable Money $\oplus$ Job XOR burn invariant (BR-2), and Form-V Nominee Pool eligibility determination ($\ge 2.0000$ ac cumulative share).

## Key Accomplishments

### 1. Regime-Aware Plot & Deed Search Endpoint (`src/app/api/claims/plot-search/route.ts`)
- Implemented `/api/claims/plot-search` with strict mode branching:
  - **CBA (Mode 1)**: Filters Section 9 Gazette published plots (`acq_proposal.gazette_s9_dt IS NOT NULL`), `acq_status = 'PUBLISHED'`, `del_ts IS NULL`, `annexure_state != 'B'`, and `available_area > 0`. Includes pre-populated slices from `claims.share_register`.
  - **RFCTLARR (Mode 2)**: Filters Section 19 Notice published plots (`acq_proposal.s19_notified_dt IS NOT NULL`), `acq_status = 'PUBLISHED'`, `del_ts IS NULL`, `annexure_state != 'B'`, and `available_area > 0`. Includes pre-populated slices from `claims.share_register`.
  - **Direct Purchase (Mode 6)**: Registered sale deed lookup (`deed_reg_no`), returning seller name, deed date, declared acreage, and schedule ID.
- BigInt serialization handled cleanly with `.toString()` for `schedule_id`, `state_lgd`, `mouza_lgd`, etc.
- Guarded with `authorizeApi(['claim.view', 'project.view', '*'])`.

### 2. Form-I Claim Zod Validation Schema (`src/shared/schemas/claim.schema.ts`)
- Added per-plot Field 15: `opted_monetary_in_lieu_of_employment: z.boolean().default(false)`.
- Added Direct Purchase metadata fields: `deed_reg_no`, `deed_date`, `deed_seller_name`.
- Enforces internationalized translation keys (`validation.*`) for field error messages.

### 3. Citizen Auto-KYC Component Refactoring (`src/shared/components/coalrr/claims/LandLoserKycStep.tsx`)
- Rendered HMAC-SHA256 verification badge alongside DPDP Act 2023 statutory consent notice and DEC-3 isolated realm badge.
- Added demographic summary card auto-populating from citizen profile / lookup.
- ARIA-describedby accessibility error wrappers adhering to `validation.md`.

### 4. 5-Step Form-I Citizen Intake Wizard (`src/shared/components/coalrr/claims/FormIWizardForm.tsx`)
- Rebuilt into strict 5-step flow with React Hook Form `mode: 'onTouched'` and `reValidateMode: 'onChange'`:
  - **Step 0: Personal & KYC** (Step 1 of 5): Profile, PAN HMAC verification, address and demographics.
  - **Step 1: Plot & Share Discovery** (Step 2 of 5): Mode selector (CBA Section 9, RFCTLARR Section 19, Direct Purchase Registered Deed) calling `/api/claims/plot-search`, schedule table, slice selection.
  - **Step 2: Financial & Bank Details** (Step 3 of 5): Bank account number, IFSC code with instant routing to Next step.
  - **Step 3: Documents & Statutory Declarations** (Step 4 of 5):
    - Category-based document uploader (Passport Photo, Magistrate Affidavit, Bank Passbook, Title Deed, Dispute doc).
    - Statutory Declarations: Q9 (prior compensation), Q11 (prior employment in ECL), Q12 (disputes/court cases + doc attachment), Q13 (encumbrances), Q14 (handover capability).
    - **Field 15 (Per-Plot Monetary Election)**: Card/toggle per plot enforcing statutory BR-2 XOR burn invariant ("Opt for Cash Payout" extinguishes employment nomination for that plot share).
    - Optional nomination preference reason field (`monetary_opt_reason`).
  - **Step 4: Review & Submit** (Step 5 of 5):
    - Profile, plots, bank, and declarations summary with deep jump links back to steps 0-3.
    - Form-V Nominee Pool eligibility badge ($\ge 2.0000$ ac green badge; $< 2.0000$ ac amber badge).
    - Statutory certification checkbox unlocking final submission.

## Files Touched
- `src/app/api/claims/plot-search/route.ts` (created)
- `src/shared/schemas/claim.schema.ts` (modified)
- `src/shared/components/coalrr/claims/LandLoserKycStep.tsx` (modified)
- `src/shared/components/coalrr/claims/FormIWizardForm.tsx` (modified)
- `tests/unit/claims/plot-search-route.test.ts` (created)

## Empirical Verification
1. **Plot Search Route Unit Tests (`tests/unit/claims/plot-search-route.test.ts`)**:
   - `npx vitest run tests/unit/claims/plot-search-route.test.ts`
   - Result: 3 passed (3/3), duration 3.29s. Verifies CBA (Mode 1) Section 9 Gazette search, RFCTLARR (Mode 2) Section 19 Notice search, Direct Purchase (Mode 6) deed lookup, and Contract C3/BR-9 constraints (`del_ts IS NULL`, `acq_status = 'PUBLISHED'`, `annexure_state != 'B'`, `available_area > 0`).
2. **Submit Claim Use Case Tests (`tests/unit/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.test.ts`)**:
   - `npx vitest run tests/unit/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.test.ts`
   - Result: 2 passed (2/2), duration 3.31s. Verifies claim submission and validation logic.
3. **TypeScript Compilation**:
   - `node ./node_modules/typescript/bin/tsc --noEmit`
   - Result: Zero errors across all modified files (`FormIWizardForm.tsx`, `LandLoserKycStep.tsx`, `claim.schema.ts`, `plot-search/route.ts`, and test files).
