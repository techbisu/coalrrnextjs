# Plan 02 Summary: Unique PAN-wise List View for Nomination Pooling & M10 Linkage

**Phase:** `m9-nominee-pooling`  
**Plan:** `02`  
**Status:** Completed  
**Execution Date:** 2026-11-06  

---

## 1. Objectives Accomplished
- **Filter-Aware Nominee Pools API Endpoint (`/api/nominee-pools`)**:
  - Implemented parameter parsing from `req.nextUrl.searchParams` for `proj_cd`, `status`, `search`, `page`, and `limit`.
  - Validated input queries via `NomineePoolQuerySchema.safeParse`.
  - Enforced server-side authorization via canonical `authorizeApi('pool.view')`.
  - Parameterized `GetNomineePoolsUseCase.execute(params)` to pass filter criteria down to the repository and apply safe in-memory filters for derived statuses (`APPLICATION_SUBMITTED`, `THRESHOLD_MET`).
  - Added enriched `m10_navigation_url: linkedApp ? \`/employment?id=\${linkedApp.application_id}\` : null` to pool items.
- **Modernized ECL PAN-wise Nominee Pool Monitor (`NominationView.tsx`)**:
  - Modernized `EclListView` into a complete enterprise monitoring console.
  - Header: "ERP-M9-01 Nominee Pool Directory" with dynamic total count badge.
  - Interactive Filter Bar: Search by nominee name/PAN with clear button, Status select (`All`, `FORMING`, `THRESHOLD_MET`, `APPLICATION_SUBMITTED`, `CONSUMED`), Project select with active project names and codes, and "Clear Filters" button.
  - 7-Column Enterprise `DataTable`:
    1. **Nominee**: Nominee name (bold), masked PAN (`****${nominee_pan_last4 || pan_hash.slice(-4)}`) with copy-to-clipboard button and tooltip.
    2. **Project**: Project display name with `proj_cd` badge.
    3. **Pooled Acreage Progress**: Live progress gauge vs statutory 2.0000 acres (`formatNumber(pooled, 4)} / 2.0000 ac`) with percentage indicator; color-coded (Emerald when >= 2.0000 ac, Amber when forming).
    4. **Contributions**: Count badge with `Layers` icon (`row.contribution_count`).
    5. **Pool Status**: Distinct badge for canonical statuses (`FORMING`, `THRESHOLD_MET`, `APPLICATION_SUBMITTED`, `CONSUMED`).
    6. **M10 Employment Link**: Live application `StateBadge` plus prominent 1-click button "Open in M10" navigating directly to `/employment?id=${row.application.application_id}`, or contextual status text (`Eligible to Apply` vs `Not Applied`).
    7. **Actions**: Button "Inspect Details" linking directly to `/nomination/${row.pool_id}`.
  - Zero inline role comparisons: Replaced legacy `user?.tenant_id === 'ecl'` with canonical `useRole` and `usePermission` hooks (`const isEcl = hasPermission('pool.view') || !hasRole('citizen')`).

---

## 2. Changes Made

### A. Repository & Use Case Layer
- `src/modules/employment/interfaces/INomineePoolRepository.ts`:
  - Added `m10_navigation_url: string | null` to `NomineePoolListItem`.
  - Parameterized `findAllPools(params?: { proj_cd?: string; status?: string; search?: string })`.
- `src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts`:
  - Applied query filters (`proj_cd`, nominee name / PAN search) directly in Prisma query construction.
- `src/application/use-cases/employment/GetNomineePoolsUseCase.ts`:
  - Accepted `GetNomineePoolsQuery`, derived status dynamically (`FORMING`, `THRESHOLD_MET`, `APPLICATION_SUBMITTED`, `CONSUMED`), computed `m10_navigation_url`, and filtered on derived status.

### B. API Route Layer
- `src/app/api/nominee-pools/route.ts`:
  - Accepts `NextRequest`, validates query params via `NomineePoolQuerySchema.safeParse`, invokes `getNomineePoolsUseCase.execute(parsed.data)`, and authorizes with `authorizeApi('pool.view')`.

### C. UI Component Layer
- `src/shared/components/coalrr/views/NominationView.tsx`:
  - Modernized `EclListView` with filters, copy PAN button, acreage progress bar, status badges, M10 jump button, and inspect details action.
  - Replaced inline role check with canonical `usePermission` and `useRole`.
  - Fixed TanStack Query typing in `PublicListView`.

### D. Unit Tests
- `tests/unit/employment/GetNomineePoolsUseCase.test.ts`:
  - Added test cases for `m10_navigation_url` generation and query parameter filtering.

---

## 3. Verification & Empirical Proof
- **Typecheck**: `npx tsc --noEmit` exited with code 0 (zero errors across entire codebase).
- **Unit Tests**:
  - `npx vitest run tests/unit/employment/GetNomineePoolsUseCase.test.ts`: 4/4 passed (100%).
- **Git Commits Landed**:
  - `6f26522`: `feat(phase-m9-nominee-pooling): filter-aware nominee pools api endpoint and use case parameterization`
  - `3f41aea`: `feat(phase-m9-nominee-pooling): modernize ecl pan-wise nominee pool monitor in nomination view`
  - `07d0b94`: `refactor(phase-m9): decouple presentation navigation url from repository and usecase`

---

## 4. Deviations & Out-of-Scope Discoveries
- None. All tasks completed in accordance with `02-PLAN.md`.
