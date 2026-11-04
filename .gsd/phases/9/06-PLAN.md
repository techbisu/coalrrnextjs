---
phase: 9
plan: "06"
wave: 4
depends_on: ["04", "05"]
files_modified:
  - src/app/api/claims/form-ii/route.ts
  - src/app/api/claims/publish-form-iii/route.ts
  - src/shared/components/coalrr/claims/FormIIReviewAndSignDialog.tsx
  - tests/unit/claims/form-ii-and-iii-publication.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Unit Manager digitally signs Form-II (Inquiry Notice & Preliminary Award Recommendation) via authenticated canonical role guard (claim.sign_form_ii)."
    - "Publishing Form-III notice activates the statutory 21-day public objection window and applies dual workflow freezes (PAYOUT_FROZEN and POSSESSION_FROZEN) on disbursement.workflow_freeze."
    - "Premature compensation disbursement or physical possession dispatch is strictly blocked while Form-III publication notice is active."
  artifacts:
    - "src/app/api/claims/form-ii/route.ts enforces canonical role guards and appends digital signatures to Form-II document instances."
    - "src/shared/components/coalrr/claims/FormIIReviewAndSignDialog.tsx provides interactive preview and signing ceremony for Unit Managers."
    - "src/app/api/claims/publish-form-iii/route.ts creates notification publication records and inserts dual freezes into disbursement.workflow_freeze."
    - "tests/unit/claims/form-ii-and-iii-publication.test.ts verifies Form-II signing and Form-III dual-freeze insertion."
---

# Plan 9.06: Form-II Digital Signature & Form-III 21-Day Publication Window

<objective>
Implement the statutory certification and public notice publication ceremonies for Form-II and Form-III. Once title scrutiny is cleared, the Colliery/Unit Manager reviews and digitally endorses Form-II (`/api/claims/form-ii`), validating tenant ownership and recommending compensation entitlement. Subsequently, the Area Land Officer publishes the statutory Form-III notice (`/api/claims/publish-form-iii`), initiating the mandatory 21-day public transparency window. Publishing Form-III atomically places dual workflow freezes (`PAYOUT_FROZEN` and `POSSESSION_FROZEN`) on `disbursement.workflow_freeze` to prevent premature disbursement or physical eviction during the statutory objection period (BR-8).

Purpose: Guarantee public due process, enforce Colliery Manager accountability, and maintain cryptographic and workflow locks against premature financial release.
Output: Guarded API routes `/api/claims/form-ii` and `/api/claims/publish-form-iii`, interactive UI dialog `FormIIReviewAndSignDialog.tsx`, and unit tests in `tests/unit/claims/form-ii-and-iii-publication.test.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 9 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-6, DEC-16)
- .agent-memory/business-rules.md (BR-8, BR-28, BR-34)
- docs/module-data-contracts.md (Contract C6, C8)
- src/app/api/claims/form-ii/route.ts
- src/app/api/claims/publish-form-iii/route.ts
- src/modules/document-engine/application/resolvers/FormIIResolver.ts
</context>

<tasks>

<task type="auto">
  <name>Author Form-II Digital Signature Route and Interactive Review Dialog</name>
  <files>
    src/app/api/claims/form-ii/route.ts
    src/shared/components/coalrr/claims/FormIIReviewAndSignDialog.tsx
  </files>
  <action>
    1. In `src/app/api/claims/form-ii/route.ts`:
       - Guard POST with `authorizeApi(['claim.sign_form_ii', 'claim.edit', '*'])` and `hasAnyRole(user, ['UnitManager', 'Admin', 'Super Administrator'])`.
       - Verify claim state: claim must be in `TitleCleared` state.
       - Use `FormIIResolver` to compile tenant data, land schedule metrics, and recommended award amounts.
       - Create or update `document_instance` with `template_code = 'CLAIM_FORM_II'`, `status = 'COMPLETED'`, attaching digital signature object:
         `{ signer: user.name, signer_id: user.id, role: 'UNIT_MANAGER', signed_at: new Date().toISOString(), remarks: body.remarks }`.
       - Transition claim state to `FormIISigned`.
    2. Create `src/shared/components/coalrr/claims/FormIIReviewAndSignDialog.tsx`:
       - Props: `claimId: string`, `claimCode: string`, `claimantName: string`, `open: boolean`, `onOpenChange: (open: boolean) => void`, `onSuccess: () => void`.
       - Previews Form-II resolved particulars (claimant details, plot acreage, recommended compensation).
       - Remarks input field (`min 20 characters` per BR-29).
       - "Digitally Sign & Certify Form-II" button with signature confirmation.
       - Calls `POST /api/claims/form-ii` and notifies user via toast.

    AVOID: Allowing unsigned Form-II documents to progress to Form-III publication.
    USE: Canonical `authorizeApi` and strict state preconditions.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Form-II signing route and dialog are implemented with canonical role guards and compile cleanly.
  </done>
</task>

<task type="auto">
  <name>Author Form-III 21-Day Publication Route with Dual Workflow Freezes and Test Suite</name>
  <files>
    src/app/api/claims/publish-form-iii/route.ts
    tests/unit/claims/form-ii-and-iii-publication.test.ts
  </files>
  <action>
    1. In `src/app/api/claims/publish-form-iii/route.ts`:
       - Guard with `authorizeApi(['claim.publish_form_iii', 'claim.edit', '*'])` and `hasAnyRole(user, ['AreaLandOfficer', 'AreaGeneralManager', 'Admin'])`.
       - Validate claim state: must be `FormIISigned`.
       - Calculate 21-day statutory public notice window: `publishedAt = new Date()`, `expiresAt = new Date(publishedAt.getTime() + 21 * 86400000)`.
       - Record publication notice in `claims.notification_publication`:
         - `notice_type = 'FORM_III_PUBLIC_NOTICE'`, `published_at = publishedAt`, `expires_at = expiresAt`, `is_window_clear = false`.
       - Apply dual workflow freezes to `disbursement.workflow_freeze`:
         a. Freeze 1: `freeze_type = 'PAYOUT_FROZEN'`, `entity_type = 'FORM_I_CLAIM'`, `entity_id = claim.id`, `reason = 'Statutory 21-day Form-III public objection period active'`, `is_active = true`.
         b. Freeze 2: `freeze_type = 'POSSESSION_FROZEN'`, `entity_type = 'FORM_I_CLAIM'`, `entity_id = claim.id`, `reason = 'Statutory 21-day Form-III notice window active'`, `is_active = true`.
       - Transition claim state to `Published`.
       - Publish `FORM_III_PUBLISHED` event to EventBus outbox.
    2. In `tests/unit/claims/form-ii-and-iii-publication.test.ts`:
       - Test Form-II signing requires Unit Manager role/permission.
       - Test Form-III publication sets 21-day expiration timestamp.
       - Test that both `PAYOUT_FROZEN` and `POSSESSION_FROZEN` rows are created in `workflow_freeze`.
       - Test rejection if Form-II has not been signed.

    AVOID: Omitting either of the dual freezes (`PAYOUT_FROZEN` or `POSSESSION_FROZEN`).
    USE: Atomic database transaction for publication record and freeze insertions.
  </action>
  <verify>
    npx vitest run tests/unit/claims/form-ii-and-iii-publication.test.ts
  </verify>
  <done>
    `tests/unit/claims/form-ii-and-iii-publication.test.ts` passes 100% of test assertions.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] Form-II requires Unit Manager signature with BR-29 remarks.
- [ ] Form-III publication establishes 21-day window and dual workflow freezes.
- [ ] `npx vitest run tests/unit/claims/form-ii-and-iii-publication.test.ts` passes.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Form-II signing and Form-III publication ceremonies operational.
</success_criteria>
