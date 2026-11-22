# Phase 13.05: Multi-Landowner Separate Form-A Execution & Strict Citizen Portal Scoping Summary

## Objective
Implement statutory CIL R&R Policy 2012 multi-landowner separate Form-A deed execution, enterprise `<FileUploader>` integration, and strict record scoping & isolation between Nominated Candidates and Contributing Landowners in the Public Citizen Portal.

## Key Changes
1. **API Endpoints (`src/app/api/claims/nomination-form-a/route.ts`)**:
   - `GET`:
     - Added robust citizen identity resolution (decrypted PAN, `pan_hash`, `pan_last4`, and fallback `land_owner` lookup).
     - Hardened filtering in `submitted_nominations`:
       - **Nominated Candidate**: Allowed only if `pool.nominee_pan_hash` matches authenticated citizen's PAN hash (with fallback to `nominee_pan_last4` + full name match). `role_in_pool = 'NOMINEE'`.
       - **Contributing Landowner**: Allowed only if citizen created the pool (`owner_id` or `entry_by`) or contributed land via verified Form-I claims or share register (`c.entry_by`, `share_register.owner_id`, `claim.citizen_id_hash`, `claim.citizen_id`, `claim.owner_id`). `role_in_pool = 'LANDOWNER'`.
       - **Unrelated Citizen**: Excluded completely (`[]` returned).
     - Multi-landowner contribution mapping: `is_my_contribution` evaluates `true` strictly for that specific landowner's contribution, preventing cross-contribution overwrite in pooled applications.
   - `POST`:
     - Handled `nominee_pan_no` (and PAN format detection in `nominee_aadhaar_epic`) to compute and persist `nominee_pan_hash` and `nominee_pan_last4` on `employment_nominee_pool`.
     - Ensures candidate citizen can immediately discover their nomination upon logging into the Citizen Portal using PAN OTP.
   - `PATCH`:
     - Hardened contribution-level upload authorization: Landowner A can only upload their own contributed share's signed deed (`contribution_id: contrib-A`); attempts to overwrite Landowner B's deed are rejected with HTTP 400/403.
2. **Download Endpoint (`src/app/api/claims/nomination-form-a/download/route.ts`)**:
   - Mirror authorization gates for candidates, contributing landowners, and enterprise staff.
   - Rejects unrelated citizens with HTTP 401.
   - Rejects a contributing landowner attempting to download another landowner's pre-filled deed with HTTP 403.
3. **Citizen UI Component (`src/app/citizen/nomination/CitizenNominationView.tsx`)**:
   - Refactored upload dropzones to enterprise `<FileUploader>` (`tag="signed_form_a"`, real-time progress, token-safe).
   - Added automatic tab switching: when `plots.length === 0 && candidatePools.length > 0`, UI defaults directly to the `list` view so candidates without land claims immediately see their nominations.
   - Dynamic header identity badge: renders `"Verified Landowner"` when plots are held, `"Nominated Candidate"` when nominated in pools, and `"Verified Citizen"` as neutral fallback.
4. **Agent Memory & Invariants (`.agent-memory/business-rules.md`)**:
   - Ratified **BR-56**: Statutory Multi-Landowner Separate Form-A Deeds Execution Invariant.
   - Ratified **BR-57**: Citizen Portal Nomination Record Visibility & Scope Isolation Invariant.
5. **Empirical Verification**:
   - 13 comprehensive unit tests in `tests/unit/employment/MultiLandownerFormA.test.ts` (100% passing).
   - 15 test files in `tests/unit/employment/` (93/93 passing).
   - 3 test files in `tests/unit/citizen/` (34/34 passing).
   - TypeScript compilation check (`npx tsc --noEmit`): 0 errors.

## Git Commits
- `4880dd46`: feat(phase-13): multi-landowner separate Form-A deeds and FileUploader UI refactoring
- `c41ec85d`: docs(memory): record BR-56 multi-landowner separate Form-A deeds execution invariant
- `b94170ff`: fix(citizen): strict nomination visibility scoping for candidate and landowner
