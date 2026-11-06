---
phase: m9-nominee-pooling
plan: "01"
wave: 1
depends_on: []
files_modified:
  - src/modules/employment/interfaces/INomineePoolRepository.ts
  - src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts
  - src/application/use-cases/employment/GetNomineePoolsUseCase.ts
  - src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts
  - tests/unit/employment/GetNomineePoolsUseCase.test.ts
  - tests/unit/employment/GetNomineePoolDetailUseCase.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "PrismaNomineePoolRepository.findAllPools queries employment_nominee_pool with project, application, and contribution counts without schema drift."
    - "PrismaNomineePoolRepository.findPoolDetail loads the complete relational graph: nominee pool, project, application, contributing plots with plot_no, khatian_no, mouza/village names, possession status, XOR monetary exhaustion status, and nominating PAF family info."
    - "GetNomineePoolsUseCase formats pooled acreage using exact decimals, correctly serializes BigInt epoch timestamps, and aggregates live status (FORMING, THRESHOLD_MET, APPLICATION_SUBMITTED, CONSUMED)."
    - "GetNomineePoolDetailUseCase returns complete DTO with nominee header, eligibility badges (BR-1 one job per PAN, BR-2 XOR status), contributing plots breakdown, PAF & landowner cards, and M10 application details."
  artifacts:
    - "src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts implements full relational graph queries for pool listings and detail drilldown."
    - "src/application/use-cases/employment/GetNomineePoolsUseCase.ts returns clean, serializable PAN-wise pool summaries."
    - "src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts produces enriched ECL colliery drilldown DTO."
    - "tests/unit/employment/GetNomineePoolsUseCase.test.ts passes 100% of unit tests."
    - "tests/unit/employment/GetNomineePoolDetailUseCase.test.ts passes 100% of unit tests."
---

# Plan 01: Backend Repository & Use Case Core Remediation

## Objective
Remediate the backend data layer and use cases for Module 9 Nominee Pooling. Fix schema mapping drift, BigInt serialization errors, and relation loading in `PrismaNomineePoolRepository`, `GetNomineePoolsUseCase`, and `GetNomineePoolDetailUseCase`. Ensure all nominee pool queries load the complete relational graph—including unique PAN aggregation, M10 application states, plot schedules (`poss_status`), khatian/mouza/village names, XOR entitlement ledger status, and nominating PAF family linkages—without runtime errors or hardcoded literals.

## Context
Load these files for context:
- .gsd/SPEC.md
- .agent-memory/schema-map.md
- .agent-memory/business-rules.md (BR-1, BR-2, BR-4)
- src/core/config/employment.config.ts
- src/core/config/module-codes.config.ts
- src/modules/employment/interfaces/INomineePoolRepository.ts
- src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts
- src/application/use-cases/employment/GetNomineePoolsUseCase.ts
- src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts

## Tasks

<task type="auto">
  <name>Enhance PrismaNomineePoolRepository with Full Relational Graph Queries</name>
  <files>
    src/modules/employment/interfaces/INomineePoolRepository.ts
    src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts
  </files>
  <action>
    1. In `src/modules/employment/interfaces/INomineePoolRepository.ts`:
       - Define typed interfaces for pool listing and rich pool detail:
         - `NomineePoolListItem`:
           - `pool_id: string`
           - `nominee_pan_hash: string`
           - `nominee_pan_last4: string | null`
           - `nominee_name: string`
           - `proj_cd: string`
           - `project_name: string`
           - `pooled_acreage: string`
           - `threshold_met: boolean`
           - `status: string`
           - `contribution_count: number`
           - `application: { application_id: string; application_code: string; state: string; job_serial_code?: string | null } | null`
           - `entry_ts: number`
         - `NomineePoolDetailDto`:
           - `pool_id: string`
           - `nominee_pan_hash: string`
           - `nominee_pan_last4: string | null`
           - `nominee_name: string`
           - `proj_cd: string`
           - `project_name: string`
           - `relationship_with_landloser: string | null`
           - `pooled_acreage: string`
           - `threshold_met: boolean`
           - `status: string`
           - `eligibility: { br1_clear: boolean; br1_message: string; br2_clear: boolean; br2_message: string }`
           - `contributing_plots: Array<{ contribution_id: string; plot_no: string; khata_no: string; mouza_name: string; village_name: string; share_acres: string; poss_status: string; xor_exhausted: boolean; status: string }>`
           - `nominating_pafs: Array<{ paf_id: string; family_head_name: string; village_name: string; claim_code: string; claimant_name: string; relationship: string }>`
           - `application: { application_id: string; application_code: string; state: string; job_serial_code?: string | null; job_serial_no?: number | null; entry_ts: number } | null`
           - `entry_ts: number`
           - `threshold_met_ts: number | null`

    2. In `src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts`:
       - In `findAllPools()`:
         - Query `db.employment_nominee_pool.findMany` with:
           - `include`:
             - `project: { select: { projCd: true, name: true } }`
             - `application: { select: { application_id: true, application_code: true, state: true, job_serial_code: true, job_serial_no: true } }`
             - `_count: { select: { nominee_pool_contribution: true } }`
           - Order by `entry_ts: 'desc'`.
         - AVOID: querying without `application` or using `p.id` (schema uses `pool_id`).
       - In `findPoolDetail(poolId: string)`:
         - Query `db.employment_nominee_pool.findUnique` by `pool_id: poolId`:
           - Include `project: true`
           - Include `land_owner: true`
           - Include `application: true`
           - Include `nominee_pool_contribution`:
             - `include`:
               - `share_register`: {
                   `include`: {
                     `khatian_share`: {
                       `include`: {
                         `khatian`: true,
                         `land_owner`: true,
                       }
                     }
                   }
                 }
         - If pool not found, return `null`.
         - For each contribution in the pool:
           - Fetch `plot_schedule` using `share_register.schedule_id` to obtain `poss_status`.
           - Fetch `land_plot` using `share_register.plot_id` (or `khatian_plot.plot_id`) to obtain `plot_no`.
           - Fetch `mouza` using `khatian.mouza_lgd` (or `plot_schedule.mouza_lgd`) to obtain `mouza_name`.
           - Fetch `village` using `mouza.village_lgd` to obtain `village_name`.
           - Check XOR status: Query `db.entitlement_ledger` for `delta_type = 'AREA_EXHAUSTED_MONETARY'` matching `share_reg_id` or `nominee_pan_hash`. Also check `form_i_claim_plot` for `opted_monetary_in_lieu = true`.
           - If `form_i_claim_id` is present, fetch `claims.form_i_claim` to obtain `claim_code` and claimant name.
           - Query `paf.paf_family` matching `owner_id` (or claimant's PAN hash) within `proj_cd` or `proposal_id` to extract `paf_id`, `family_head_name`, and village.
         - Check BR-1: Call `this.hasJobConsumed(pool.nominee_pan_hash)` and `this.hasAppointedApplication(pool.nominee_pan_hash)`.
         - Check BR-2: Check if any contributing share or nominee PAN has `AREA_EXHAUSTED_MONETARY` in ledger.
         - Return aggregated raw detail record.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    PrismaNomineePoolRepository implements full graph queries for pool listings and detail drilldown with zero TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Remediate GetNomineePoolsUseCase & GetNomineePoolDetailUseCase with Unit Tests</name>
  <files>
    src/application/use-cases/employment/GetNomineePoolsUseCase.ts
    src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts
    tests/unit/employment/GetNomineePoolsUseCase.test.ts
    tests/unit/employment/GetNomineePoolDetailUseCase.test.ts
  </files>
  <action>
    1. In `src/application/use-cases/employment/GetNomineePoolsUseCase.ts`:
       - Replace buggy accesses:
         - Use `p.pool_id` (NOT `p.id`).
         - Use `p.nominee_pan_hash` and `p.nominee_pan_last4` (NOT `nominee_aadhaar_hash`).
         - Safely serialize `p.entry_ts`: convert BigInt epoch seconds to number via `Number(p.entry_ts)` (or ISO string via `new Date(Number(p.entry_ts) * 1000).toISOString()`). AVOID: calling `.toISOString()` directly on BigInt which throws TypeError!
         - Read `p._count?.nominee_pool_contribution ?? 0` (NOT `p._count?.contributions`).
         - Derive live status:
           - If `p.application && p.application.length > 0`: `employmentConfig.poolStatuses.APPLICATION_SUBMITTED` ('APPLICATION_SUBMITTED').
           - Else if `p.threshold_met || Number(p.pooled_acreage) >= employmentConfig.minPoolAcreage`: `employmentConfig.poolStatuses.THRESHOLD_MET` ('THRESHOLD_MET').
           - Else if `p.status === 'CONSUMED'`: `employmentConfig.poolStatuses.CONSUMED` ('CONSUMED').
           - Else: `employmentConfig.poolStatuses.FORMING` ('FORMING').
         - Extract first application (if exists): `{ application_id, application_code, state, job_serial_code }`.
         - Return `Result.ok(result)`.

    2. In `src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts`:
       - Accept `{ id: string }` where `id` is the `pool_id`.
       - Call `this.poolRepository.findPoolDetail(request.id)`.
       - If not found, return `Result.fail('Nominee pool not found')`.
       - Build full `NomineePoolDetailDto`:
         - Nominee header: `pool_id`, `nominee_name`, `nominee_pan_hash`, `nominee_pan_last4`, `proj_cd`, `project_name`, `pooled_acreage`, `threshold_met`, `status`.
         - Eligibility evaluation:
           - BR-1: `br1_clear` (true if no job consumed and no appointed app), message.
           - BR-2: `br2_clear` (true if no plot share is monetary exhausted), message.
         - Contributing plots: map each plot schedule with `plot_no`, `khata_no`, `mouza_name`, `village_name`, `share_acres`, `poss_status`, `xor_exhausted`, `status`.
         - Nominating PAFs: map family head name, `paf_id`, village, `claim_code`, claimant name, relationship.
         - Application: map `application_id`, `application_code`, `state`, `job_serial_code`, `job_serial_no`.
         - Safely serialize all BigInt timestamps to numbers/ISO strings.
         - Return `Result.ok(dto)`.

    3. Author unit tests:
       - `tests/unit/employment/GetNomineePoolsUseCase.test.ts`:
         - Test 1: returns empty array when no pools exist.
         - Test 2: formats pooled acreage, safely handles BigInt `entry_ts`, derives `THRESHOLD_MET` when >= 2.0000 acres.
         - Test 3: derives `APPLICATION_SUBMITTED` when linked application exists and maps application details.
       - `tests/unit/employment/GetNomineePoolDetailUseCase.test.ts`:
         - Test 1: returns fail result when pool is not found.
         - Test 2: returns full detail DTO with contributing plots, PAF info, eligibility flags, and M10 application card data.
  </action>
  <verify>
    npx vitest run tests/unit/employment/GetNomineePoolsUseCase.test.ts tests/unit/employment/GetNomineePoolDetailUseCase.test.ts
  </verify>
  <done>
    Unit tests pass 100% and both use cases handle BigInt epoch timestamps, exact decimal acreage, and complete graph data.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `PrismaNomineePoolRepository` queries load `project`, `application`, plot schedules, and PAF linkages without errors.
- [ ] `GetNomineePoolsUseCase` and `GetNomineePoolDetailUseCase` return valid JSON-serializable payloads without BigInt serialization crashes.
- [ ] Unit tests in `tests/unit/employment/GetNomineePoolsUseCase.test.ts` and `tests/unit/employment/GetNomineePoolDetailUseCase.test.ts` pass 100%.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero TypeScript compilation errors (`npx tsc --noEmit`)
