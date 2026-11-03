---
updated: 2026-11-03T15:02:00+05:30
---

# Project State

## Current Position

**Milestone:** module-3-claims-and-share-register
**Phase:** 9 - Module 3 Claims & Share Register: Statutory Trigger from M2, Mode-Aware Population, Citizen Intake, Title Scrutiny, Publication & Payroll Read
**Status:** in_progress
**Plan:** Plans 9.01, 9.02, and 9.03 executed and verified; Plans 9.04 through 9.08 ready

## Last Action

Plan 9.05 executed: Title Scrutiny Tally Engine Remediation & First-Write-Wins Backfill.
- `src/modules/claims/services/ShareMatchService.ts`: Refactored lines 360–375 to evaluate exact hard statutory keys (`khatianExact && isExactArea && !isInherited && !isPurchased`) as Tier 1 MATCH (`tally_score = 1.0000`). Removed `nameSimilarity >= 0.9` as a hard blocking gate; recorded minor name variations (< 0.90) as informational triage notes. Inherited and purchased claims remain strictly Tier 2 `PENDING_REVIEW`. Direct Purchase claims support registered deed matching.
- `src/domain/services/claims/ClaimTallyService.ts`: Aligned domain service to reflect hard keys as primary determinants of Tier 1 MATCH with informational name similarity metrics.
- `src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts`: Enforced statutory legal heir documentation guard for `INHERITED` claims with `ERR_HEIR_DOCUMENT_REQUIRED`. Enforced First-Write-Wins PAN backfill under BR-31 on `master.land_owner` in place without duplicate entity creation, and failing loud on PAN collisions with `ERR_IDENTITY_CONFLICT`.
- `src/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase.ts`: Ensured `khatian_id = NULL` on materialized `claims.share_register` and `claims.form_i_claim_plot` rows for Direct Purchase (`mode_id = 6`).
- Verification:
  - `tests/unit/claims/title-scrutiny-tally.test.ts`: 10/10 passed.
  - `tests/unit/domain/services/ClaimTallyService.test.ts`: 4/4 passed.
  - `tests/unit/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.test.ts`: 5/5 passed.
  - `tests/unit/claims/plot-search-route.test.ts`: 3/3 passed.
  - `tests/unit/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.test.ts`: 2/2 passed.
  - TypeScript compilation: 0 errors across modified files.

## Next Steps

1. Execute Plan 9.06: Claims Scrutiny & Objections Workbench with Real-Time Mutation Invariants.

## Active Decisions

Decisions made that affect current work:

| Decision | Choice | Made | Affects |
|----------|--------|------|---------|
| DEC-1 | develop-on: do not run prisma migrate dev without explicit approval | Ratified | Database migrations |
| DEC-2 | Clean Architecture: zero raw SQL outside repositories | Ratified | UseCase and Service architecture |
| DEC-3 | Cryptographic & Architectural Separation of Citizen and Enterprise Realms | Ratified | Citizen vs Employee auth |
| DEC-6 | Universal Naming & FK Name Identity (UUID chk_id) | Ratified | Multi-target context & submissions |
| DEC-9 | Dossier Seal Invariant (CR4) blocks mutations post-sanction | Ratified | GeneratedDocumentChecklistAdapter auto-complete gate |
| DEC-16 | Strict 4-Tier Clean Architecture Layering for API Routes | Ratified | Document Engine API routes & Use Cases |
| DEC-22 | Transactional Outbox for all domain events | Ratified | EventBus outbox events for document review, void, & return |
| DEC-38 | Form-I Citizen Intake vs Internal ECL Registry Boundary (`allowApply={false}`) | Ratified | Internal dashboard registry review mode |
| DEC-40 | Code-Defined Typed Workflow Spine with Derived Projections | Ratified | Universal single-writer workflow spine across all 10 modules |
| DEC-50 | Terminal M2 to M3 Hand-off Gate & Automatic Share Register Lock | Ratified | ReleasePlotsToM3UseCase, claims.share_register, and publication hooks |

## Blockers

None.

## Concerns

None.

## Session Context

Plan 9.05 executed with atomic git commits (`5efa760`, `ab1831f`).
Plan 9.04 executed with atomic git commit (`0e74f9d`).
Plan 9.03 executed with atomic git commits (`2b76a7b`, `55bc9be`).
Plan 9.02 executed with atomic git commits (`86576da`, `71b29a2`).
Plan 9.01 executed with atomic git commit (`0e74f9d`).
