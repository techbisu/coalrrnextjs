---
phase: 13
plan: "04"
wave: 3
depends_on:
  - "13.03"
files_modified:
  - tests/unit/claims/ClaimAcknowledgment.test.ts
  - tests/unit/employment/NomineeAcknowledgment.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Unit test suite for ClaimAcknowledgmentPdfService and /api/claims/[id]/acknowledgment passes 100% with tests for PDF buffer structure, plot schedule table, and dual-auth access control."
    - "Unit test suite for NomineeAcknowledgmentPdfService and /api/employment/documents/download-acknowledgment passes 100% with tests for candidate bio-data, pooled acreage quota, contributing plots schedule, relative declaration, and dual-auth access control."
    - "Full TypeScript type check (npx tsc --noEmit) passes with zero compilation errors."
    - "Schema memory freshness test passes with zero drift."
  artifacts:
    - "tests/unit/claims/ClaimAcknowledgment.test.ts comprehensive test suite."
    - "tests/unit/employment/NomineeAcknowledgment.test.ts comprehensive test suite."
---

# Plan 13.04: End-to-End Automated Test Suite & Empirical Verification

<objective>
Author and execute a comprehensive automated Vitest test suite for both Form-I Claim Acknowledgment and Form-V Nominee Employment Acknowledgment subsystems.

Validate PDF binary generation, data hydrations, itemized plot tables, QR code embedding, dual-auth access control (enterprise staff vs citizen vs unauthorized), and verify project-wide TypeScript compilation and agent memory freshness.
</objective>

<context>
Load for context:
- tests/unit/employment/FormVResolver.test.ts (reference test mocking pattern)
- tests/unit/memory/schema-memory-fresh.test.ts
- src/modules/claims/application/services/ClaimAcknowledgmentPdfService.ts
- src/modules/employment/application/services/NomineeAcknowledgmentPdfService.ts
- src/app/api/claims/[id]/acknowledgment/route.ts
- src/app/api/employment/documents/download-acknowledgment/route.ts
</context>

<tasks>

<task type="auto">
  <name>Author Form-I Claim Acknowledgment Unit Tests</name>
  <files>
    tests/unit/claims/ClaimAcknowledgment.test.ts
  </files>
  <action>
    Create `tests/unit/claims/ClaimAcknowledgment.test.ts` using Vitest:
    1. Test `ClaimAcknowledgmentPdfService`:
       - Provide mock `ClaimAcknowledgmentData` with sample claimant details, 3 plots, masked PAN, and verification URL.
       - Verify `ClaimAcknowledgmentPdfService.generate(data)` resolves to a non-empty `Buffer`.
       - Verify buffer starts with `%PDF-` signature (`pdfBuffer.slice(0, 5).toString() === '%PDF-'`).
       - Test edge case with 0 plots and 10+ plots (ensuring multi-page pagination works without error).
    2. Test `GET /api/claims/[id]/acknowledgment` route handler:
       - Mock `db.form_i_claim.findFirst`, `authorizeApi`, and `getCurrentCitizen`.
       - Test Case A: Enterprise staff with `claim.view` accesses claim -> returns 200 with `application/pdf` and `Content-Disposition`.
       - Test Case B: Citizen claimant matching `citizen_id_hash` accesses claim -> returns 200 with `application/pdf`.
       - Test Case C: Citizen claimant with non-matching PAN -> returns 403 Forbidden.
       - Test Case D: Unauthenticated request (neither staff nor citizen) -> returns 401/403.
       - Test Case E: Missing claim ID or nonexistent claim -> returns 400/404.
       - Test Case F: `inline=true` query param -> header `Content-Disposition` begins with `inline;`.
  </action>
  <verify>
    npx vitest run tests/unit/claims/ClaimAcknowledgment.test.ts
  </verify>
  <done>
    All Form-I Claim Acknowledgment unit tests execute and pass 100%.
  </done>
</task>

<task type="auto">
  <name>Author Form-V Nominee Acknowledgment Unit Tests</name>
  <files>
    tests/unit/employment/NomineeAcknowledgment.test.ts
  </files>
  <action>
    Create `tests/unit/employment/NomineeAcknowledgment.test.ts` using Vitest:
    1. Test `NomineeAcknowledgmentPdfService`:
       - Provide mock `NomineeAcknowledgmentData` with candidate details, 2 contributing landowners, pooled acreage $\ge 2.0000$, and relative declarations.
       - Verify `NomineeAcknowledgmentPdfService.generate(data)` resolves to a valid `Buffer` starting with `%PDF-`.
       - Test candidate with relative in ECL vs without relative in ECL.
    2. Test `GET /api/employment/documents/download-acknowledgment` route handler:
       - Mock `db.application.findFirst`, `db.employment_nominee_pool.findFirst`, `authorizeApi`, and `getCurrentCitizen`.
       - Test Case A: Enterprise staff with `employment.view` accesses via `application_id` -> returns 200 with `application/pdf`.
       - Test Case B: Citizen nominee matching candidate PAN hash -> returns 200 with `application/pdf`.
       - Test Case C: Contributing landowner in nomination pool -> returns 200 with `application/pdf`.
       - Test Case D: Unrelated citizen without access -> returns 401/403.
       - Test Case E: Missing `application_id` and `pool_id` -> returns 400 Bad Request.
       - Test Case F: Nonexistent application/pool -> returns 404 Not Found.
  </action>
  <verify>
    npx vitest run tests/unit/employment/NomineeAcknowledgment.test.ts
  </verify>
  <done>
    All Form-V Nominee Acknowledgment unit tests execute and pass 100%.
  </done>
</task>

<task type="auto">
  <name>Run TypeScript Compilation & Schema Memory Freshness Verification</name>
  <files>
    tests/unit/claims/ClaimAcknowledgment.test.ts
    tests/unit/employment/NomineeAcknowledgment.test.ts
  </files>
  <action>
    1. Run TypeScript compilation check across entire repository:
       `npx tsc --noEmit`
       Ensure 0 type errors.
    2. Run Schema Memory freshness test:
       `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`
       Ensure 100% passing.
    3. Run both new acknowledgment test suites together:
       `npx vitest run tests/unit/claims/ClaimAcknowledgment.test.ts tests/unit/employment/NomineeAcknowledgment.test.ts`
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/claims/ClaimAcknowledgment.test.ts tests/unit/employment/NomineeAcknowledgment.test.ts
  </verify>
  <done>
    TypeScript passes with 0 errors and all acknowledgment test suites pass 100%.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `tests/unit/claims/ClaimAcknowledgment.test.ts` passes with all test cases green.
- [ ] `tests/unit/employment/NomineeAcknowledgment.test.ts` passes with all test cases green.
- [ ] `npx tsc --noEmit` returns zero errors.
- [ ] `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` passes.
</verification>

<success_criteria>
- [ ] Automated tests comprehensively cover Form-I and Form-V acknowledgment receipt generation and download routing.
- [ ] Security access boundaries (enterprise vs citizen claimant vs unauthorized) are empirically asserted.
- [ ] Zero regressions in codebase type checking or schema memory integrity.
</success_criteria>
