---
phase: 12
plan: "04"
wave: 3
depends_on: ["01", "02", "03"]
files_modified:
  - src/app/api/employment/documents/download-form-v/route.ts
  - src/app/api/employment/documents/download-form-vi/route.ts
  - tests/unit/employment/NomineeSubmissionSuccessDialog.test.tsx
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Statutory download endpoints /api/employment/documents/download-form-v and /download-form-vi strictly consume canonical MODULE_CODES.EMPLOYMENT_APP from module-codes.config.ts."
    - "Download endpoints resolve candidate bio-data, contributing plots, and witness details and convert Word buffer to immutable PDF."
    - "Unit test suite tests/unit/employment/NomineeSubmissionSuccessDialog.test.tsx covers dialog rendering, code copy, 4-step action guide, and action button callbacks."
    - "Full TypeScript compilation passes with zero errors (npx tsc --noEmit)."
  artifacts:
    - "src/app/api/employment/documents/download-form-v/route.ts updated with canonical module constants."
    - "src/app/api/employment/documents/download-form-vi/route.ts updated with canonical module constants."
    - "tests/unit/employment/NomineeSubmissionSuccessDialog.test.tsx created and passing 100%."
---

# Plan 12.04: Document Engine & Verification

<objective>
Harden statutory document generation endpoints (`/api/employment/documents/download-form-v` and `/api/employment/documents/download-form-vi`), ensuring clean resolution of applicant bio-data, ECL employee witnesses, and pooled land acreage with DocxGeneratorEngine & LibreOffice PDF conversion, strictly conforming to universal constant rules (`MODULE_CODES.EMPLOYMENT_APP` and `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION`). Build a comprehensive Vitest unit test suite `tests/unit/employment/NomineeSubmissionSuccessDialog.test.tsx` verifying dialog rendering, application code clipboard copy, 4-step statutory action guide, and action button callbacks. Verify 100% TypeScript compilation (`npx tsc --noEmit`).
</objective>

<context>
Load for context:
- src/app/api/employment/documents/download-form-v/route.ts
- src/app/api/employment/documents/download-form-vi/route.ts
- src/modules/document-engine/application/resolvers/FormVResolver.ts
- src/modules/document-engine/application/resolvers/FormVIResolver.ts
- src/core/config/module-codes.config.ts
- src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx
- tests/unit/claims/FormISubmissionSuccessDialog.test.tsx (if exists or similar dialog test)
</context>

<tasks>

<task type="auto">
  <name>Harden Form-V and Form-VI Download Endpoints with Canonical Constants</name>
  <files>
    src/app/api/employment/documents/download-form-v/route.ts
    src/app/api/employment/documents/download-form-vi/route.ts
  </files>
  <action>
    In `src/app/api/employment/documents/download-form-v/route.ts` and `src/app/api/employment/documents/download-form-vi/route.ts`:
    1. Import `MODULE_CODES` and `CHECKABLE_ENTITY_TYPES` from `@/core/config/module-codes.config`.
    2. Replace the hardcoded raw string `module: 'EMPLOYMENT_APPLICATION'` inside the `uploadFileUseCase.execute({ ... })` call with `MODULE_CODES.EMPLOYMENT_APP`.
    3. Ensure `entityType` strictly uses `app ? CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION : CHECKABLE_ENTITY_TYPES.NOMINEE_POOL`.
    4. Confirm that both endpoints accept either `pool_id` or `application_id` or `id` query parameter for maximum caller compatibility.
    5. Add defensive error wrapping around `PdfService.convertToPdf(docxBuffer)` to return a descriptive 500 error if PDF rendering fails, ensuring logs do not expose sensitive candidate data.

    USE: `MODULE_CODES.EMPLOYMENT_APP` and `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` / `CHECKABLE_ENTITY_TYPES.NOMINEE_POOL`.
    AVOID: Magic strings for module codes or entity types anywhere in the route handlers.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Both download endpoints use canonical `MODULE_CODES.EMPLOYMENT_APP` and compile cleanly with zero TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Create Unit Test Suite for NomineeSubmissionSuccessDialog</name>
  <files>
    tests/unit/employment/NomineeSubmissionSuccessDialog.test.tsx
  </files>
  <action>
    Create `tests/unit/employment/NomineeSubmissionSuccessDialog.test.tsx`:
    1. Setup Vitest and React Testing Library imports:
       `describe`, `it`, `expect`, `vi`, `render`, `screen`, `fireEvent`.
    2. Mock `navigator.clipboard.writeText` and `window.open`.
    3. Mock `@/localization/hooks/useAppTranslation` to return default fallback strings or identity.
    4. Test cases:
       - **Test 1**: Renders modal when `open={true}` with valid application data (Application Code e.g. `APP-EMP-2026-001`, Nominee Name e.g. `Rahul Soren`, Pooled Acreage `2.4500 Acres`, Colliery Project `Kottadih OCP`, and `SUBMITTED` status badge).
       - **Test 2**: Does not render modal when `open={false}` or `application={null}`.
       - **Test 3**: Renders the 4-step statutory action guide:
         - "1. Download Pre-filled Form-V & Form-VI"
         - "2. Print on legal bond paper"
         - "3. Wet-Ink Sign & Obtain 2 ECL Witness signatures"
         - "4. Upload Signed Documents"
       - **Test 4**: Clicking the copy code button writes the application code to clipboard and shows feedback.
       - **Test 5**: Clicking "Proceed to Upload Workspace" triggers `onProceedToUpload` callback with the application object.
       - **Test 6**: Clicking "Go to Dashboard" triggers `onClose` callback.
       - **Test 7**: Clicking "Download Pre-filled Form-V (PDF)" calls `window.open` with `/api/employment/documents/download-form-v?pool_id=...`.

    USE: Resilient queries (`screen.getByText`, `screen.getByRole`) and fake timers if needed for copied tooltip timeout.
    AVOID: Real network calls or unmocked DOM window APIs.
  </action>
  <verify>
    npx vitest run tests/unit/employment/NomineeSubmissionSuccessDialog.test.tsx && npx tsc --noEmit
  </verify>
  <done>
    Unit tests in `tests/unit/employment/NomineeSubmissionSuccessDialog.test.tsx` pass 100% and `npx tsc --noEmit` exits with 0 errors.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `download-form-v/route.ts` and `download-form-vi/route.ts` use canonical constants.
- [ ] `tests/unit/employment/NomineeSubmissionSuccessDialog.test.tsx` runs and passes.
- [ ] `npx tsc --noEmit` exits with 0 errors across entire workspace.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Must-haves confirmed.
- [ ] Document Engine routes and Success Dialog thoroughly tested and verified.
</success_criteria>
