---
phase: 10
plan: "04"
wave: 4
depends_on: ["01", "02", "03"]
files_modified:
  - tests/unit/employment/FormVResolver.test.ts
  - tests/unit/employment/FormVIResolver.test.ts
  - tests/unit/employment/citizen-employment-apply.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "FormVResolver unit tests prove that candidate bio-data, 20 statutory fields, and contributing plot schedule tables hydrate with 100% precision."
    - "FormVIResolver unit tests verify relationship text assembly, declaration flags, and permanent ECL employee witness slots."
    - "Citizen application tests empirically verify PAN hash validation, the 2.0000-acre threshold gate, single job per PAN (BR-1), and file_attachment associations."
    - "Vitest employment test suite and TypeScript compiler pass with 0 errors and zero regressions."
  artifacts:
    - "tests/unit/employment/FormVResolver.test.ts testing FormV document hydration with plot schedules."
    - "tests/unit/employment/FormVIResolver.test.ts testing FormVI relationship and witness hydration."
    - "tests/unit/employment/citizen-employment-apply.test.ts testing application use case gates and candidate authentication."
---

# Plan 10.04: Automated Unit Testing, Gate Verification & TypeScript Hygiene

<objective>
Deliver comprehensive, automated unit test coverage for the post-nomination pooling candidate application lifecycle and statutory document generation engine.

This plan guarantees:
1. `FormVResolver.test.ts` validates that all 20 fields of Form-V (candidate bio-data, identification marks, EPIC, PAN, and contributing plot table) hydrate correctly from database entities.
2. `FormVIResolver.test.ts` verifies relationship declaration text, XOR mutual exclusivity declarations, and the two permanent ECL employee witness sections.
3. `citizen-employment-apply.test.ts` verifies candidate authentication, PAN hash matching, statutory threshold enforcement ($\ge 2.0000$ acres), single job per PAN lifetime invariant (BR-1), and application creation.
4. Comprehensive verification via `npx vitest run tests/unit/employment/` and `npx tsc --noEmit`.
</objective>

<context>
Load for context:
- tests/unit/employment/pool-threshold.test.ts (reference Vitest mocking patterns)
- src/modules/document-engine/application/resolvers/FormVResolver.ts
- src/modules/document-engine/application/resolvers/FormVIResolver.ts
- src/application/use-cases/employment/ApplyEmploymentUseCase.ts
- src/shared/schemas/employment-application.schema.ts
- .agent-memory/business-rules.md (BR-1, BR-2)
- .agents/rules/empirical-validation.md
</context>

<tasks>

<task type="auto">
  <name>Author Unit Tests for FormVResolver & FormVIResolver</name>
  <files>
    tests/unit/employment/FormVResolver.test.ts
    tests/unit/employment/FormVIResolver.test.ts
  </files>
  <action>
    1. Create `tests/unit/employment/FormVResolver.test.ts`:
       - Mock `@/lib/db` returning structured pool, application, contributions, claims, and plot schedules.
       - Test Case 1: Hydrates all 20 bio-data fields from `employment.application` and `form_v_data`.
       - Test Case 2: Resolves contributing plot schedule table (`LandScheduleTable`), verifying columns (`Mouza`, `JLNo`, `KhatianNo`, `PlotNo`, `TotalAreaAcres`, `ContributedAreaAcres`, `ShareRatio`, `LandownerName`).
       - Test Case 3: Accurately calculates summary metrics: `TotalContributedAcres` (summing to $\ge 2.0000$), `TotalPlotsCount`, and `LandownersCount`.
       - Test Case 4: Graceful fallbacks when optional fields (technical qualifications, relative in ECL) are null or empty.
    2. Create `tests/unit/employment/FormVIResolver.test.ts`:
       - Test Case 1: Hydrates candidate self-declaration and relationship narrative with landowners.
       - Test Case 2: Formats `NeverEmployedDeclaration` and `XorMutualExclusivityAcknowledgment` text.
       - Test Case 3: Hydrates the 2 permanent ECL employee witness sections (Name, Designation, UM No., Place of Posting).
       - Test Case 4: Inserts legible underline placeholders for physical signature execution when witness fields are pending.
  </action>
  <verify>
    npx vitest run tests/unit/employment/FormVResolver.test.ts tests/unit/employment/FormVIResolver.test.ts
  </verify>
  <done>
    Unit tests for FormV and FormVI resolvers pass with 100% assertion success.
  </done>
</task>

<task type="auto">
  <name>Author Unit Tests for Citizen Employment Application Submission</name>
  <files>
    tests/unit/employment/citizen-employment-apply.test.ts
  </files>
  <action>
    1. Create `tests/unit/employment/citizen-employment-apply.test.ts`:
       - Mock `@/lib/db` and `IEmploymentRepository`.
       - Test Case 1 (Threshold Gate): Rejects submission if pool acreage $< 2.0000$ acres or status is not `THRESHOLD_MET`.
       - Test Case 2 (Candidate Identity Gate): Rejects submission if authenticated citizen PAN hash does not match `pool.nominee_pan_hash`.
       - Test Case 3 (Single Job per PAN Invariant BR-1): Rejects submission if nominee has an existing appointed or active employment record.
       - Test Case 4 (Success Path): Atomically creates `employment.application` with state `SUBMITTED`, allocates code `EMP/<projCd>/<seq>`, and updates pool status.
       - Test Case 5 (Schema Validation): Confirms `CitizenEmploymentApplySchema` rejects malformed PAN, missing identification marks, or unacknowledged declarations.
  </action>
  <verify>
    npx vitest run tests/unit/employment/citizen-employment-apply.test.ts
  </verify>
  <done>
    Citizen employment intake use-case tests pass, validating statutory gates and business invariants.
  </done>
</task>

<task type="auto">
  <name>Execute Full Employment Test Suite & TypeScript Verification</name>
  <files>
    tests/unit/employment/
  </files>
  <action>
    1. Run the entire employment unit test suite:
       `npx vitest run tests/unit/employment/`
    2. Run project-wide TypeScript type check:
       `npx tsc --noEmit`
    3. Ensure zero failures, zero warnings, and zero type drift across all modified and newly created files.
  </action>
  <verify>
    npx vitest run tests/unit/employment/ && npx tsc --noEmit
  </verify>
  <done>
    All unit tests pass and TypeScript compiler verifies zero errors across the codebase.
  </done>
</task>

</tasks>

<verification>
After all tasks complete:
- [ ] `FormVResolver.test.ts` verifies all 20 Form-V fields and plot tables.
- [ ] `FormVIResolver.test.ts` verifies relationship and ECL employee witness hydrations.
- [ ] `citizen-employment-apply.test.ts` tests threshold gates, PAN match, and BR-1 single job invariant.
- [ ] `npx vitest run tests/unit/employment/` runs cleanly with all tests green.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] Complete automated verification for Phase 10 implementations.
- [ ] Empirical proof of all statutory gates and invariants.
- [ ] Clean test results with zero regressions.
</success_criteria>
