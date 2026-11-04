# Phase 8 Plan 01: Summary

**Plan:** Configurable workflow mapping configuration and universal multi-tier routing service
**Status:** complete
**Wave:** 1

## Summary of Accomplishments

1. **Typed Workflow Mapping Configuration (`src/core/config/workflow-mapping.config.ts`)**:
   - Single authoritative typed configuration defining:
     - `ROUTING_TIERS` (`tier.unit_office`, `tier.area_office`, `tier.hq_office`, `tier.board`).
     - `CANONICAL_OPERATIONAL_ROLES` and `OPERATIONAL_ROLES` mapping display roles to canonical titles, tiers, and alias normalization.
     - `ROUTING_PATTERNS` (`UNIT_PEER`, `UNIT_TO_AREA`, `AREA_PEER`, `AREA_TO_HQ`, `CROSS_COLLIERY`, `RETURN`).
     - `WORKFLOW_CODE_TO_MODE`, `ACQ_MODE_ID_TO_MODE`, `CANONICAL_MODE_PREFIXES`, `WORKFLOW_STATE_TO_DOC_PHASE`, and `MULTI_TARGET_STATES`.
     - Typed helpers: `resolveTierForRole`, `resolveTierLevelForRole`, `resolveTierPermissionForRole`, `resolveCanonicalRoleTitle`, `isPeerTransition`, `isLevelUpTransition`, `isMultiTargetState`, `resolveModeFromWorkflowCode`, `resolveModeFromAcqModeId`, `extractModePrefix`, and `resolveDocumentPhase`.
     - Configurable `SIGNATURE_SEQUENCE_POLICY` (`'SUPERIOR_SUPREMACY'` default vs `'STRICT_SEQUENTIAL'`).

2. **Clean Architecture Adherence & Zero Raw SQL Elimination**:
   - Eliminated all raw SQL (`db.$queryRawUnsafe`) from `src/core/workflow/services/TransitionRouter.ts`.
   - Role tiers and scoping are computed through typed configuration lookups and Prisma ORM model relations (`model_has_role` joined with `user` and `user_org_scopes`).
   - Replaced all ad-hoc string slicing and mode guessing in `DocumentSignatureRequirementResolver.ts` and `src/app/api/document-engine/workspace/route.ts` with imports from `workflow-mapping.config.ts`.

3. **Universal Multi-Tier Routing Service (`TransitionRouter.ts`)**:
   - Implemented 5 multi-tier routing permutations:
     - **Unit <-> Unit Peer**: scoped to same `area_cd` + `mine_cd` (`SAME_TIER`).
     - **Unit -> Area Level-Up**: scopes to proposal `area_cd` (`LEVEL_UP`).
     - **Area <-> Area Peer**: supports `PEER_FORWARD` within `AreaVetting` (`SAME_TIER`).
     - **Area -> HQ Level-Up**: unscoped headquarters desks (`LEVEL_UP`).
     - **Cross-Colliery Dispatch**: multi-target routing to adjacent mines in `cross_colliery_cds` using real canonical role `Surveyor` filtered by `user_org_scopes` (`mine_cd == adjMineCd` and `area_cd == adjAreaCd`).
   - Implemented `validateConcurrenceReturnActor` to guarantee only an adjacent Area General Manager can return concurrence for adjacent mines (DEC-41).
   - Preserved `vacant: true` and `WAITING_ON_ASSIGNEE` warning semantics when no active user holds the desk role in scope.

4. **Configurable Upper-Level Signature Supremacy**:
   - In `DocumentSignatureRequirementResolver.ts` and `SignDocumentUseCase.ts`:
     - Default policy (`SUPERIOR_SUPREMACY`): Higher-level officers can sign without waiting for lower-level clerks, and preceding lower-level signatures become optional / satisfied for stage completion gates.
     - Strict policy (`STRICT_SEQUENTIAL`): Sequential signature order is strictly enforced when configured.

5. **Empirical Verification**:
   - `tests/unit/workflow/transition-router-multitier.test.ts`: 12/12 passed.
   - `tests/unit/workflow/transition-router.test.ts`: 10/10 passed.
   - `tests/unit/workflow/flows.test.ts`: 12/12 passed.
   - `tests/unit/core/document-requirement/DocumentSignatureRequirementResolver.test.ts`: 9/9 passed.
   - `npx tsc --noEmit`: 0 errors.

## Files Touched
- `src/core/config/workflow-mapping.config.ts` (created)
- `src/core/workflow/services/TransitionRouter.ts` (refactored)
- `src/core/workflow/flows/landAcquisition.flow.ts` (updated)
- `src/core/document-requirement/DocumentSignatureRequirementResolver.ts` (refactored)
- `src/modules/document-engine/application/use-cases/SignDocumentUseCase.ts` (refactored)
- `src/app/api/document-engine/workspace/route.ts` (refactored)
- `tests/unit/workflow/transition-router-multitier.test.ts` (created)

