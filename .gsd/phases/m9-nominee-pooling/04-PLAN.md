---
phase: m9-nominee-pooling
plan: "04"
wave: 4
depends_on:
  - "01"
  - "02"
  - "03"
files_modified:
  - tests/integration/employment/nominee-pooling-flow.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "Comprehensive integration test suite validates PAN-wise pool directory, detail expansion, contributing plots breakdown, XOR clearance, and M10 application synchronization."
    - "TypeScript compilation reports zero errors across the entire codebase (npx tsc --noEmit)."
    - "Agent schema memory remains 100% fresh and cryptographically compliant."
    - "Zero inline role or permission checks exist across all newly written or edited files."
  artifacts:
    - "tests/integration/employment/nominee-pooling-flow.test.ts executes integration scenarios covering listing, detail drilldown, and M9-M10 cross-navigation."
---

# Plan 04: Integration Testing, E2E Verification & Type Conformance

## Objective
Author a comprehensive integration test suite `tests/integration/employment/nominee-pooling-flow.test.ts` covering the end-to-end lifecycle of M9 Nominee Pooling and M10 Employment Workflow integration. Validate unique PAN-wise list retrieval, complete relational drill-down (contributing plots, possession status, XOR entitlement clearance, nominating PAF families), and bi-directional deep linking between M9 and M10. Execute full TypeScript compilation and schema memory verification to ensure zero regressions.

## Context
Load these files for context:
- .gsd/SPEC.md
- .agent-memory/schema-map.md
- .agent-memory/business-rules.md (BR-1, BR-2, BR-4, BR-7)
- src/core/config/employment.config.ts
- src/core/config/module-codes.config.ts
- src/modules/employment/interfaces/INomineePoolRepository.ts
- src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts
- src/application/use-cases/employment/GetNomineePoolsUseCase.ts
- src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts
- tests/integration/employment/nominee-pooling-flow.test.ts

## Tasks

<task type="auto">
  <name>Author Comprehensive Integration Test Suite for Nominee Pooling Flow</name>
  <files>
    tests/integration/employment/nominee-pooling-flow.test.ts
  </files>
  <action>
    1. Create `tests/integration/employment/nominee-pooling-flow.test.ts`:
       - Use Vitest (`describe`, `it`, `expect`, `vi`, `beforeEach`).
       - Test Suite 1: **Unique PAN-wise Nominee Pool Directory**:
         - Test: Retrieves pools aggregated by unique nominee PAN and project.
         - Test: Formats pooled acreage with exact decimals and computes threshold percentage vs 2.0000 acres.
         - Test: Maps live status: `FORMING` when < 2.0000 ac, `THRESHOLD_MET` when >= 2.0000 ac, `APPLICATION_SUBMITTED` when M10 application is present, `CONSUMED` when appointed.
         - Test: Serializes BigInt epoch timestamps safely without throw.
       - Test Suite 2: **ECL Colliery Inspection & Detail Drilldown**:
         - Test: Returns full relational detail for a nominee pool.
         - Test: Evaluates statutory invariants (BR-1 One Job per PAN clear/consumed, BR-2 XOR clear/monetary exhausted).
         - Test: Populates contributing plots breakdown with plot numbers, khatian numbers, mouza, village, share acreage, and `poss_status`.
         - Test: Associates nominating PAF families with family head name, village, and Form-I claim reference.
       - Test Suite 3: **M9 to M10 Bi-directional Synchronization & Navigation**:
         - Test: When an application is created or submitted in M10, pool detail includes the application card (`application_id`, `application_code`, `state`, `job_serial_code`).
         - Test: Navigation URLs `/employment?id=${application_id}` and reciprocal `/nomination/${pool_id}` match canonical routing patterns.
       - Test Suite 4: **RBAC & Authorization Guarding**:
         - Test: Confirms API route returns 401 Unauthorized when unauthenticated and 403 Forbidden when caller lacks `pool.view`.
  </action>
  <verify>
    npx vitest run tests/integration/employment/nominee-pooling-flow.test.ts
  </verify>
  <done>
    Integration tests pass 100% verifying end-to-end data flow, relational lookups, and bi-directional M9/M10 navigation.
  </done>
</task>

<task type="auto">
  <name>Execute Full Codebase Verification, Schema Memory Check & Zero Regressions Gate</name>
  <files>
    tests/integration/employment/nominee-pooling-flow.test.ts
  </files>
  <action>
    1. Run TypeScript compiler across the entire codebase:
       - Command: `npx tsc --noEmit`
       - Assert: 0 errors.

    2. Run schema memory freshness check:
       - Command: `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`
       - Assert: Pass (100% structural and cryptographic compliance).

    3. Run all unit and integration tests for employment:
       - Command: `npx vitest run tests/unit/employment/ tests/integration/employment/`
       - Assert: 100% passing tests.

    4. Verify zero inline role or permission checks:
       - Verify that all newly created or edited components and use cases use `hasRole`, `hasPermission`, `useRole`, `usePermission`, `<Can>`, or `<RoleGuard>` — zero inline checks (`user.role === ...` or `user?.tenant_id === ...`).
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/memory/schema-memory-fresh.test.ts
  </verify>
  <done>
    Zero TypeScript errors, 100% schema memory compliance, passing tests, and zero inline role check violations.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] Integration tests in `tests/integration/employment/nominee-pooling-flow.test.ts` pass 100%.
- [ ] `npx tsc --noEmit` outputs zero errors.
- [ ] `tests/unit/memory/schema-memory-fresh.test.ts` passes with fresh checksum.
- [ ] Zero inline role/permission check violations across modified files.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero regressions across codebase
