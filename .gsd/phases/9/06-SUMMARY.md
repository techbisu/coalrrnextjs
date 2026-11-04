# Phase 9 Plan 06 Summary: Form-II Digital Signature & Form-III 21-Day Publication Window

## Objective
Implement statutory certification and public notice publication ceremonies for Form-II and Form-III:
1. Unit Manager digitally signs Form-II (`/api/claims/form-ii`) validating tenant ownership and recommending award compensation entitlement, gated by BR-29 (≥20 character justification) and requiring `TitleCleared` claim state.
2. Interactive review dialog `FormIIReviewAndSignDialog.tsx` allows Unit Managers to preview resolved parcels, 13-point inquest answers, and execute digital signing ceremonies.
3. Area Land Officer / Area General Manager publishes Form-III notice (`/api/claims/publish-form-iii`), initiating the mandatory 21-day public notice window (`claims.notification_publication`, `is_window_clear = false`), atomically placing dual workflow freezes (`PAYOUT_FROZEN` and `POSSESSION_FROZEN` on `disbursement.workflow_freeze`), advancing claim state to `Published`, and dispatching `FORM_III_PUBLISHED` to EventBus outbox.

## Changes Completed

### Task 1: Form-II Digital Signature Route & Interactive Review Dialog
- **`src/app/api/claims/form-ii/route.ts`**:
  - Gated POST via canonical guards `authorizeApi(['claim.sign_form_ii', 'claim.edit', '*'])` and `hasAnyRole(user, ['UnitManager', 'Admin', 'Super Administrator'])`.
  - Enforced statutory precondition: claim must be in `TitleCleared` state.
  - Enforced BR-29: justification remarks must contain at least 20 non-whitespace characters.
  - Generated and upserted `document_instance` with `template_code = 'CLAIM_FORM_II'`, `status = 'COMPLETED'`, and attached digital signature object (`signer`, `signer_id`, `role: 'UNIT_MANAGER'`, `signed_at`, `remarks`).
  - Transitioned claim state to `FormIISigned`.
  - In GET, returned resolved data from `FormIIResolver`, claimant particulars, total acreage, recommended compensation from `compensation_payroll_line.total_award`, and signed status.
- **`src/shared/components/coalrr/claims/FormIIReviewAndSignDialog.tsx`**:
  - Authored modal dialog rendering Form-II particulars (Claimant Name, Colliery/Unit, Total Approved Acreage, Recommended Award).
  - Included scheduled land parcels table (Mouza, Plot No, Khatian No, Approved Area, Purpose of Possession).
  - Displayed 13-point statutory inquest abstract (Questions 3 to 13 verification).
  - Provided interactive justification input with live character counter (min. 20 chars per BR-29).
  - Included statutory certification declaration checkbox and signature action calling `POST /api/claims/form-ii`.
- **Commit**: `8466e23` (`feat(phase-9): author Form-II digital signature route and interactive review dialog`).

### Task 2: Form-III 21-Day Publication Route & Dual Workflow Freezes
- **`src/app/api/claims/publish-form-iii/route.ts`**:
  - Gated POST with `authorizeApi(['claim.publish_form_iii', 'claim.edit', '*'])` and `hasAnyRole(user, ['AreaLandOfficer', 'AreaGeneralManager', 'Admin', 'Super Administrator'])`.
  - Validated claim state: must be `FormIISigned`.
  - Validated that Form-II document instance exists and has been signed/certified.
  - Computed 21-day statutory notice window (`publishedAt = new Date()`, `expiresAt = new Date(publishedAt.getTime() + 21 * 86400000)`).
  - Inserted publication notice record into `claims.notification_publication` with `publication_type = 'FORM_III'`, `window_days = 21`, `is_window_clear = false`.
  - Inserted dual workflow freezes into `disbursement.workflow_freeze`:
    - `freeze_type = 'PAYOUT_FROZEN'`, `entity_type = 'FORM_I_CLAIM'`, `reason = 'Statutory 21-day Form-III public objection period active'`, `status = 'ACTIVE'`.
    - `freeze_type = 'POSSESSION_FROZEN'`, `entity_type = 'FORM_I_CLAIM'`, `reason = 'Statutory 21-day Form-III notice window active'`, `status = 'ACTIVE'`.
  - Transitioned claim state to `Published`.
  - Dispatched `FORM_III_PUBLISHED` event with canonical `EventPayload` format (`event_name`, `module: MODULE_CODES.FORM_I_CLAIM`, `entity_id: claim.id`, `data`) to EventBus outbox.
- **`tests/unit/claims/form-ii-and-iii-publication.test.ts`**:
  - 10 unit tests verifying:
    1. Form-II unauthenticated rejection (401).
    2. Form-II role guard rejection for non-UnitManager/Admin (403).
    3. Form-II remarks length rejection (<20 chars under BR-29) (400).
    4. Form-II rejection if claim is not in `TitleCleared` state (400).
    5. Form-II successful endorsement, `document_instance` creation, and `FormIISigned` transition.
    6. Form-II GET preview endpoint.
    7. Form-III role guard rejection for non-AreaLandOfficer/Admin (403).
    8. Form-III rejection if claim is not in `FormIISigned` state (400).
    9. Form-III rejection if Form-II document has not been signed (400).
    10. Form-III publication establishing 21-day notice, dual workflow freezes (`PAYOUT_FROZEN` & `POSSESSION_FROZEN`), `Published` state, and `FORM_III_PUBLISHED` EventBus event.

## Verification Evidence
- `npx vitest run tests/unit/claims/form-ii-and-iii-publication.test.ts`: 10 passed (100%).
- `npx vitest run tests/unit/claims/`: 4 test files, 31 tests passed (100%).
- `npx tsc --noEmit`: 0 TypeScript compiler errors.

## Git Commits
- `8466e23`: `feat(phase-9): author Form-II digital signature route and interactive review dialog`
