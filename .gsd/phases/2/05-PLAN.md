---
phase: 2
plan: 5
wave: 4
gap_closure: true
---

# Plan 2.5: Application Layer Clean Architecture Layering & Repository Decoupling

## Objective
Eliminate direct Prisma (`db.`) calls from `src/application/` use cases and query services (e.g., `AppointNomineeUseCase`, `CreateNomineePoolUseCase`, `SubmitClaimUseCase`, `GetClaimsUseCase`) by introducing or extending repository methods in `src/infrastructure/persistence/repositories/`, satisfying the strict AGENTS.md rule: "Clean Architecture layering: 0 direct Prisma calls outside `src/infrastructure/persistence/repositories/`".

## Context
Load these files for context:
- `src/application/use-cases/employment/AppointNomineeUseCase.ts`
- `src/application/use-cases/employment/CreateNomineePoolUseCase.ts`
- `src/application/use-cases/land-acquisition/claims/GetClaimsUseCase.ts`
- `src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts`
- `src/application/use-cases/rnr-payrolls/AddRnrPayrollLineUseCase.ts`
- `src/infrastructure/persistence/repositories/`

## Tasks

<task type="auto">
  <name>Extract employment and nominee pool queries into PrismaNomineePoolRepository / PrismaEmploymentRepository</name>
  <files>
    src/application/use-cases/employment/AppointNomineeUseCase.ts
    src/application/use-cases/employment/CreateNomineePoolUseCase.ts
    src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts
    src/infrastructure/persistence/repositories/PrismaEmploymentRepository.ts
  </files>
  <action>
    1. In `AppointNomineeUseCase.ts`, eliminate raw SQL `db.$queryRawUnsafe` and replace with a domain repository method.
    2. In `CreateNomineePoolUseCase.ts`, replace direct calls to `db.entitlement_ledger`, `db.application`, `db.paf_family_member`, `db.share_register`, and `db.$transaction` with repository abstraction methods.
  </action>
  <verify>
    npx vitest run tests/unit/modules/employment/ tests/unit/application/use-cases/employment/
  </verify>
  <done>
    0 direct Prisma calls in employment use cases and all tests pass.
  </done>
</task>

<task type="auto">
  <name>Extract claims and rnr-payrolls queries into PrismaClaimRepository / PrismaRnrPayrollRepository</name>
  <files>
    src/application/use-cases/land-acquisition/claims/GetClaimsUseCase.ts
    src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts
    src/application/use-cases/rnr-payrolls/AddRnrPayrollLineUseCase.ts
    src/infrastructure/persistence/repositories/PrismaClaimRepository.ts
    src/infrastructure/persistence/repositories/PrismaRnrPayrollRepository.ts
  </files>
  <action>
    1. In `GetClaimsUseCase.ts` and `SubmitClaimUseCase.ts`, route all plot, owner, account, and share register lookups through `IClaimRepository`.
    2. In `AddRnrPayrollLineUseCase.ts`, route PAF asset and family lookups through `IRnrPayrollRepository`.
  </action>
  <verify>
    npx vitest run tests/unit/application/use-cases/land-acquisition/claims tests/unit/rnr-payrolls/
  </verify>
  <done>
    0 direct Prisma calls in claims and R&R payroll use cases and all tests pass.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] Grep for `db.` across `src/application/` yields 0 matches.
- [ ] `npx tsc --noEmit` exits with 0 errors.
- [ ] All unit test suites pass.
