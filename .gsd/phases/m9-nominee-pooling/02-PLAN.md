---
phase: m9-nominee-pooling
plan: "02"
wave: 2
depends_on:
  - "01"
files_modified:
  - src/app/api/nominee-pools/route.ts
  - src/application/use-cases/employment/GetNomineePoolsUseCase.ts
  - src/shared/components/coalrr/views/NominationView.tsx
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "GET /api/nominee-pools parses and applies query filters (proj_cd, status, search) and returns enriched nominee pool summaries."
    - "ECL list view in NominationView displays a unique PAN-wise list with nominee name, masked PAN, project, live pooled acreage gauge vs 2.0000 acres, and pooling status."
    - "When an application exists in M10 for a pool, its live state is reflected in the list, accompanied by a 1-click button jumping directly to M10 employment verification (/employment?id=...)."
    - "Each pool row includes a direct navigation action jumping to the dedicated ECL details page (/nomination/[id])."
  artifacts:
    - "src/app/api/nominee-pools/route.ts accepts query parameters validated via NomineePoolQuerySchema and passes them to GetNomineePoolsUseCase."
    - "src/shared/components/coalrr/views/NominationView.tsx renders the modernized PAN-wise nominee pool monitor with threshold gauge, M10 link, and zero inline role comparisons."
---

# Plan 02: Unique PAN-wise List View for Nomination Pooling & M10 Linkage

## Objective
Deliver a modernized, production-grade Unique PAN-wise List View for Nomination Pooling in `NominationView.tsx` and the supporting `/api/nominee-pools` endpoint. Enable ECL colliery and land officers to monitor nominee pools aggregated by unique nominee PAN (`nominee_pan_hash`), nominee name, and project; observe live pooling status (`FORMING`, `THRESHOLD_MET`, `APPLICATION_SUBMITTED`, `CONSUMED`) and acreage progress vs the statutory 2.0000-acre threshold; and immediately identify pools with submitted M10 employment applications with 1-click navigation to the M10 verification console (`/employment?id=${application_id}`).

## Context
Load these files for context:
- .gsd/SPEC.md
- src/core/config/employment.config.ts
- src/core/config/module-codes.config.ts
- src/shared/schemas/nominee-pool.schema.ts
- src/app/api/nominee-pools/route.ts
- src/application/use-cases/employment/GetNomineePoolsUseCase.ts
- src/shared/components/coalrr/views/NominationView.tsx

## Tasks

<task type="auto">
  <name>Filter-Aware Nominee Pools API Endpoint & Use Case Parameterization</name>
  <files>
    src/app/api/nominee-pools/route.ts
    src/application/use-cases/employment/GetNomineePoolsUseCase.ts
  </files>
  <action>
    1. In `src/application/use-cases/employment/GetNomineePoolsUseCase.ts`:
       - Update `execute(params?: { proj_cd?: string; status?: string; search?: string })` to accept optional query filters.
       - Pass filters to `this.poolRepository.findAllPools(params)` (or filter the retrieved collection if repository interface is shared).
       - Ensure output mapping computes:
         - `pool_id: p.pool_id`
         - `nominee_pan_hash: p.nominee_pan_hash`
         - `nominee_pan_last4: p.nominee_pan_last4`
         - `nominee_name: p.nominee_name`
         - `proj_cd: p.proj_cd`
         - `project_name: p.project?.name ?? p.proj_cd`
         - `pooled_acreage: dec(p.pooled_acreage)`
         - `threshold_met: p.threshold_met || Number(p.pooled_acreage) >= employmentConfig.minPoolAcreage`
         - `status: derivedStatus` (FORMING, THRESHOLD_MET, APPLICATION_SUBMITTED, CONSUMED)
         - `contribution_count: p._count?.nominee_pool_contribution ?? 0`
         - `application: linkedApp ? { application_id: linkedApp.application_id, application_code: linkedApp.application_code, state: linkedApp.state, job_serial_code: linkedApp.job_serial_code } : null`
         - `m10_navigation_url: linkedApp ? `/employment?id=${linkedApp.application_id}` : null`
         - `entry_ts: typeof p.entry_ts === 'bigint' ? Number(p.entry_ts) : p.entry_ts`

    2. In `src/app/api/nominee-pools/route.ts`:
       - Parse search params from `req.nextUrl.searchParams`: `proj_cd`, `status`, `search`.
       - Validate using `NomineePoolQuerySchema.safeParse`.
       - Authorize using canonical `authorizeApi('pool.view')`.
       - Invoke `getNomineePoolsUseCase.execute(parsedParams)`.
       - Return `ok(result.value)`.
  </action>
  <verify>
    npx vitest run tests/unit/employment/GetNomineePoolsUseCase.test.ts
  </verify>
  <done>
    /api/nominee-pools accepts query filters and returns enriched PAN-wise pool summaries with linked M10 application details.
  </done>
</task>

<task type="auto">
  <name>Modernize ECL PAN-wise Nominee Pool Monitor in NominationView</name>
  <files>
    src/shared/components/coalrr/views/NominationView.tsx
  </files>
  <action>
    1. In `src/shared/components/coalrr/views/NominationView.tsx`:
       - Refactor `EclListView` to provide a complete enterprise monitoring console:
         - Header: "ERP-M9-01 Nominee Pool Directory" with badge showing total pool count.
         - Filters bar:
           - Search input (searches nominee name or PAN hash).
           - Status dropdown: `All`, `FORMING`, `THRESHOLD_MET`, `APPLICATION_SUBMITTED`, `CONSUMED`.
           - Project selector (or clearable filter).
         - Data Table Columns:
           a. **Nominee**: Nominee name (bold), masked PAN (`****${nominee_pan_last4 || pan_hash.slice(-4)}`) with copy PAN button, and relationship with landloser if available.
           b. **Project**: Project name with badge showing `proj_cd`.
           c. **Pooled Acreage Progress**:
              - Progress bar vs statutory 2.0000 acres (`formatNumber(row.pooled_acreage, 4)} / 2.0000 ac`).
              - Percentage indicator.
              - Visual cues: Emerald when >= 2.0000 ac, Amber/Blue when forming.
           d. **Contributions**: Count badge with icon (`row.contribution_count`).
           e. **Pool Status**: Distinct badge using canonical statuses:
              - `FORMING` (Amber)
              - `THRESHOLD_MET` (Blue/Indigo)
              - `APPLICATION_SUBMITTED` (Purple/Teal)
              - `CONSUMED` (Green/Emerald)
           f. **M10 Employment Link**:
              - If `row.application` exists:
                - Render StateBadge for application state (`row.application.state`, e.g. `UNIT_VERIFICATION`, `APPOINTED`).
                - Render a prominent 1-click button: `<Button size="sm" variant="outline" className="gap-1.5" onClick={() => router.push(row.m10_navigation_url)}><Briefcase className="h-3.5 w-3.5 text-brand" /> Open in M10 <ExternalLink className="h-3 w-3 opacity-60" /></Button>`.
              - If no application: render muted text `Not Applied` (or if threshold met, `Eligible to Apply`).
           g. **Actions**:
              - Primary button "Inspect Details" linking to `/nomination/${row.pool_id}` (or row click).
       - Ensure zero inline role checks: use canonical `useRole` / `usePermission` from `@/core/authorization/hooks` instead of `user?.tenant_id === 'ecl'`.
       - Use i18n keys and shared formatters (`formatNumber`, `formatDate`).
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    EclListView in NominationView displays unique PAN-wise nominee pools, live acreage gauge vs 2.0000 acres, M10 application badges, and direct navigation.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `/api/nominee-pools` supports query parameters and returns enriched pool summaries with application linkage.
- [ ] Unique PAN-wise list renders in `NominationView` with live 2.0000-acre threshold progress bar.
- [ ] 1-click button "Open in M10" directs the user to `/employment?id=${application_id}`.
- [ ] Zero inline role comparisons (`=== 'admin'`, `=== 'ecl'`).

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero TypeScript compilation errors (`npx tsc --noEmit`)
