---
phase: 9
plan: "05"
wave: 3
depends_on: ["02"]
files_modified:
  - src/modules/claims/services/ShareMatchService.ts
  - src/domain/services/claims/ClaimTallyService.ts
  - src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts
  - tests/unit/claims/title-scrutiny-tally.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Title scrutiny tally engine evaluates hard keys (khatian_exact && acres_exact) as Tier 1 MATCH (tally_score = 1.0000); name similarity is informational triage only."
    - "Inherited claims (ownership_source = 'INHERITED') require registered legal heir succession certificate or BL&LRO genealogical authorization before title clearance."
    - "Approved title scrutiny atomically executes First-Write-Wins PAN backfill on master.land_owner without duplicating owner rows, and fails loud on conflicting PAN identity."
  artifacts:
    - "src/modules/claims/services/ShareMatchService.ts line 362 refactored to remove nameSimilarity as a hard blocking gate for Tier 1 MATCH."
    - "src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts enforces heir scrutiny and first-write-wins PAN backfill under BR-31."
    - "tests/unit/claims/title-scrutiny-tally.test.ts verifies tally triage tiers, heir clearance guards, and PAN backfill collision prevention."
---

# Plan 9.05: Title Scrutiny Tally Engine Remediation & First-Write-Wins Backfill

<objective>
Remediate the Title Scrutiny Tally Engine and enforce the First-Write-Wins PAN Backfill invariant (BR-31). In `ShareMatchService.ts:362`, remove the hard blocking dependency on `nameSimilarity >= 0.9` for Tier 1 MATCH: exact khatian number and exact acreage (`khatian_exact && acres_exact`) constitute an objective Tier 1 MATCH ($1.0000$), while name similarity serves as informational triage to prevent phonetic spelling variations in vernacular RoR transcriptions from stalling legitimate claims. When Legal Officers approve title scrutiny (`ApproveClaimUseCase`), enforce the statutory heir documentation guard for inherited claims, atomically backfill the claimant's verified PAN onto `master.land_owner` in place (failing loud on PAN conflicts), and materialize Case B Direct Purchase claims into `claims.share_register`.

Purpose: Eliminate false-negative claim stalls caused by vernacular name discrepancies while rigorously preventing identity theft, multiple jobs per PAN (BR-1), and unverified heir claims.
Output: Fixed `ShareMatchService.ts`, aligned `ClaimTallyService.ts`, hardened `ApproveClaimUseCase.ts`, and comprehensive test suite `tests/unit/claims/title-scrutiny-tally.test.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 9 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-6, DEC-17)
- .agent-memory/business-rules.md (BR-1, BR-14, BR-31)
- docs/module-data-contracts.md (Contract C4, C5, C7)
- src/modules/claims/services/ShareMatchService.ts (Line 362)
- src/domain/services/claims/ClaimTallyService.ts
- src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts
</context>

<tasks>

<task type="auto">
  <name>Fix ShareMatchService Line 362 and Align ClaimTallyService</name>
  <files>
    src/modules/claims/services/ShareMatchService.ts
    src/domain/services/claims/ClaimTallyService.ts
  </files>
  <action>
    1. In `src/modules/claims/services/ShareMatchService.ts`:
       - Refactor lines 360–375:
         - Change the Tier 1 MATCH condition from:
           `if (khatianExact && isExactArea && nameSimilarity >= 0.9 && !isInherited && !isPurchased)`
           to:
           `if (khatianExact && isExactArea && !isInherited && !isPurchased)`
         - Evaluate `nameSimilarity`:
           - If `nameSimilarity < 0.9`, add informational entry to `discrepancy_reasons`:
             `Name variation noted: claimant "${claimPlot.claimant_name}" vs recorded owner "${share.owner_name}" (similarity: ${roundedNameSimilarity}). Informational triage only; matched on hard keys.`
           - Set `tally_status = 'MATCH'`, `tier = 1`, `tally_score = 1.0000`.
         - Inherited claims (`isInherited === true`) or purchased claims (`isPurchased === true`) remain strictly Tier 2 `PENDING_REVIEW` with `tier = 2`.
         - Area mismatch or khatian mismatch remains Tier 3 `MISMATCH` or Tier 2 `PENDING_REVIEW` based on area tolerances.
       - Ensure Direct Purchase claims with missing khatians support deed-based matching (`share.deed_reg_no === claimPlot.deed_reg_no`).
    2. In `src/domain/services/claims/ClaimTallyService.ts`:
       - Align tally calculation methods to reflect hard keys as primary determinants of Tier 1 MATCH.

    AVOID: Treating minor phonetic name transliterations as fatal match errors.
    USE: Hard statutory keys (`khatian_no` + `share_acres`) as decisive identifiers with informational name similarity metrics.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `ShareMatchService.ts:362` is refactored, hard key matching produces Tier 1 MATCH, and TypeScript compiles cleanly.
  </done>
</task>

<task type="auto">
  <name>Harden ApproveClaimUseCase with Heir Scrutiny and First-Write-Wins Backfill</name>
  <files>
    src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts
    tests/unit/claims/title-scrutiny-tally.test.ts
  </files>
  <action>
    1. In `src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts`:
       - Heir Scrutiny Guard:
         - If `claim.ownership_source === 'INHERITED'`, verify that `claim.magistrate_affidavit_doc_id` or `claim.title_deed_doc_id` or `request.heir_verified` is present. If missing, fail loud with `ERR_HEIR_DOCUMENT_REQUIRED`.
       - First-Write-Wins PAN Backfill:
         - When `shareReg.owner_id` points to a recorded `land_owner`:
           - If recorded owner's `pan_hash` is present and does NOT match claimant's `panHash`, reject transaction with `ERR_IDENTITY_CONFLICT: Recorded owner already bound to verified PAN`.
           - If recorded owner's `pan_hash` is null, update `land_owner` in place with claimant's `pan_hash`, `pan_last4`, and verified personal details.
       - Case B Direct Purchase Materialization:
         - When `share_reg_id IS NULL` and `materializeClaimUseCase` is invoked:
           - Materializes `claims.share_register` with `khatian_id = NULL`, acres from deed, and `share_status = 'CLAIMED'`.
       - Transition claim state to `TitleCleared`.
    2. In `tests/unit/claims/title-scrutiny-tally.test.ts`:
       - Test exact khatian + exact acres with low name similarity (e.g. 0.72) -> asserts Tier 1 MATCH (1.0000).
       - Test inherited claim with exact khatian and acres -> asserts Tier 2 PENDING_REVIEW.
       - Test heir scrutiny rejection when succession documents are missing.
       - Test PAN backfill collision: existing owner with different PAN hash throws error.
       - Test successful first-write-wins backfill on virgin land owner row.

    AVOID: Minting duplicate `master.land_owner` rows on title verification.
    USE: In-place atomic update under database transaction.
  </action>
  <verify>
    npx vitest run tests/unit/claims/title-scrutiny-tally.test.ts
  </verify>
  <done>
    `tests/unit/claims/title-scrutiny-tally.test.ts` passes 100% of test assertions.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `ShareMatchService.ts:362` evaluates exact khatian and acres as Tier 1 MATCH.
- [ ] Inherited claims enforce legal heir succession documents before approval.
- [ ] First-write-wins PAN backfill updates `master.land_owner` and detects conflicting PANs.
- [ ] `npx vitest run tests/unit/claims/title-scrutiny-tally.test.ts` passes.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Title scrutiny tally engine and approval use case verified against statutory business rules.
</success_criteria>
