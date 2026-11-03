# Plan 9.05: Title Scrutiny Tally Engine Remediation & First-Write-Wins Backfill — Summary

## Execution Overview

Executed Plan 9.05 to remediate the Title Scrutiny Tally Engine and enforce the First-Write-Wins PAN Backfill invariant (BR-31). Phonetic and vernacular transliteration variations in citizen names no longer hard-block claims matching exact statutory hard keys (`khatian_exact && acres_exact`). Approved title scrutiny atomically updates unverified recorded owner records on `master.land_owner` in place with verified PAN identity (detecting identity conflicts), enforces legal heir succession document guards for inherited claims, and ensures `khatian_id = NULL` on materialized share register rows for Direct Purchase claims.

## Tasks Completed

| Task | Name | Files Touched | Commit |
|------|------|---------------|--------|
| 1 | Fix ShareMatchService Line 362 and Align ClaimTallyService | `src/modules/claims/services/ShareMatchService.ts`, `src/domain/services/claims/ClaimTallyService.ts` | `5efa760` |
| 2 | Harden ApproveClaimUseCase with Heir Scrutiny and First-Write-Wins Backfill | `src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts`, `src/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase.ts`, `tests/unit/claims/title-scrutiny-tally.test.ts` | `ab1831f` |

## Key Architectural & Domain Implementations

1. **ShareMatchService Line 362 Remediated**:
   - Refactored Tier 1 MATCH condition to evaluate hard statutory keys (`khatianExact && isExactArea && !isInherited && !isPurchased`).
   - Removed `nameSimilarity >= 0.9` as a hard blocking gate for Tier 1 MATCH.
   - Evaluated `nameSimilarity`: when `< 0.9`, appended informational triage note to `discrepancy_reasons`: `Name variation noted: claimant "${claimPlot.claimant_name}" vs recorded owner "${share.owner_name}" (similarity: ${roundedNameSimilarity}). Informational triage only; matched on hard keys.`
   - Set `tally_status = 'MATCH'`, `tier = 1`, `tally_score = 1.0000`.
   - Inherited claims (`isInherited === true`) and purchased claims (`isPurchased === true`) remain strictly Tier 2 `PENDING_REVIEW` with `tier = 2`.
   - Direct Purchase claims with missing khatians support registered deed matching (`share.deed_reg_no === claimPlot.deed_reg_no`).

2. **ClaimTallyService Aligned**:
   - Aligned pure domain service to treat hard keys as primary determinants of Tier 1 MATCH, capturing name similarity divergence in `match_detail.notes` as informational reference without downgrading tally score.

3. **Heir Scrutiny Guard Hardened**:
   - In `ApproveClaimUseCase`: if `(claim.ownership_source || '').toUpperCase() === 'INHERITED'`, requires either `claim.magistrate_affidavit_doc_id` or `claim.title_deed_doc_id` or `request.heir_verified`. Fails loud with `ERR_HEIR_DOCUMENT_REQUIRED` if unfulfilled.

4. **First-Write-Wins Identity Backfill (BR-31)**:
   - In `ApproveClaimUseCase`: atomically updates unverified recorded `master.land_owner` entity with claimant's verified `pan_hash`, `pan_last4`, and verified personal demographic details without minting duplicate owner entities.
   - Fails loud with `ERR_IDENTITY_CONFLICT` if the recorded owner is already bound to a different verified PAN hash.

5. **Case B Direct Purchase Materialization (Contract C4)**:
   - In `MaterializeClaimUseCase`: when `acq_mode_id = 6` (Direct Purchase), sets `khatian_id = NULL` on the materialized `claims.share_register` and `claims.form_i_claim_plot` rows.

## Verification Evidence

- `tests/unit/claims/title-scrutiny-tally.test.ts`: 10/10 tests passed (120ms).
- `tests/unit/domain/services/ClaimTallyService.test.ts`: 4/4 tests passed (12ms).
- `tests/unit/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.test.ts`: 5/5 tests passed (33ms).
- `tests/unit/claims/plot-search-route.test.ts`: 3/3 tests passed (47ms).
- `tests/unit/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.test.ts`: 2/2 tests passed (35ms).
- TypeScript verification: 0 compiler errors across modified services, use cases, and tests.

## Deviations & Notes

- Extended `MaterializeClaimUseCase.ts` to ensure `khatian_id = NULL` on materialized share register rows for Direct Purchase (`acq_mode_id = 6`), maintaining strict consistency with Contract C4 and the plan's Case B specification.
- Ensured error messages retain backward-compatible substrings for existing unit tests while guaranteeing canonical `ERR_HEIR_DOCUMENT_REQUIRED` and `ERR_IDENTITY_CONFLICT` error prefixes.
