# Phase m9-nominee-pooling — Plan 03 Summary

## Executive Summary
Plan 03 authoring and integration for **Dedicated Nominee Pooling Details View Page for ECL** is complete.
We created the dedicated App Router route `/nomination/[id]` and authored the rich `NomineePoolDetailView` inspection console for ECL colliery officers. Furthermore, we wired bidirectional deep linking between Module 9 (Nominee Pooling) and Module 10 (Employment Verification), enabling 1-click navigation with URL autofocus and reverse navigation back to the pool dossier.

---

## Changes Implemented

### Task 1: Dedicated Route & `NomineePoolDetailView` Component for ECL
- **`src/app/(dashboard)/nomination/[id]/page.tsx`**:
  - Handles async App Router params `{ params: Promise<{ id: string }> }`.
  - Performs server-side authorization check `authorizeApi('pool.view')`.
  - Injects page metadata via `t('metadata.nominee_pool_detail')`.
  - Renders `<NomineePoolDetailView poolId={id} />`.
- **`src/modules/employment/components/details/NomineePoolDetailView.tsx`**:
  - React Query integration targeting `/api/nominee-pools/${poolId}` (`['nominee-pools', 'detail', poolId]`).
  - `<BackButton onClick={() => router.push('/nomination')}>Back to Nominee Directory</BackButton>`.
  - **Section 1: Nominee Header & Eligibility Card**:
    - Nominee name (H1 bold), project code and project name, masked PAN (`****${last4}`), SHA-256 PAN hash with copy button and visual feedback.
    - Pooled Acreage Gauge displaying `${formatNumber(pooled_acreage, 4)} / 2.0000 ac` with dynamic progress bar and remaining acreage calculation.
    - Status badge (`FORMING`, `THRESHOLD_MET`, `APPLICATION_SUBMITTED`, `CONSUMED`).
    - Statutory Invariant Badges:
      - **BR-1 One Job Per PAN**: Badge with check icon for verified 0 jobs consumed, or destructive badge for appointment conflicts.
      - **BR-2 XOR Entitlement**: Badge for cleared monetary ledger status, or destructive badge if monetary compensation was opted in lieu of employment.
      - **Threshold Gate**: Badge indicating whether the 2.0000-acre threshold has been met or is still accumulating.
  - **Section 2: Contributing Plots Breakdown Table**:
    - Table displaying Plot No, Khata No, Mouza / Village, Share Acres, Possession Status badge (`SIGNED_LOCKED` vs `PENDING` vs `NOT_INITIATED`), XOR Entitlement Ledger status (`CLEAR` vs `MONETARY_EXHAUSTED`), and Contribution status badge.
  - **Section 3: Nominating PAF & Landowner Profiles**:
    - Multi-card grid detailing PAF Family ID, Family Head Name, Village / Mouza, Form-I Claim Reference, Claimant Name, and Relationship with Nominee.
  - **Section 4: Associated M10 Employment Application Card**:
    - Application code, current workflow state, permanent job serial code if appointed.
    - 1-click jump button: `Open M10 Employment Verification Console` navigating to `/employment?id=${application_id}`.
    - Fallback card when no application exists, prompting to apply if the threshold is met.

### Task 2: Deep Link Autofocus & Reverse Pool Link in M10 `EmploymentView`
- **`src/shared/components/coalrr/views/EmploymentView.tsx`**:
  - Added `useRouter` and `useSearchParams` hooks.
  - Extracted URL param `const idFromUrl = searchParams.get('id')`.
  - Implemented auto-selection effect: syncs `selectedId = idFromUrl` and automatically resets filter to `'All'` if the targeted application was filtered out.
  - Added reciprocal navigation button in the Application Dossier Stepper Header:
    - `<Button variant="outline" size="sm" onClick={() => router.push('/nomination/' + pool_id)}>` with `<Users className="text-brand" /> View Nominee Pool ({formatNumber(livePooledAcreage, 4)} ac) <ExternalLink />`.
- **`src/app/(dashboard)/employment/page.tsx`**:
  - Wrapped `<EmploymentView />` in `<React.Suspense>` to comply with Next.js App Router static analysis and SSR streaming requirements when using `useSearchParams`.
- **`src/app/api/employment/route.ts`**:
  - Included `pool_id: a.pool_id ?? a.nominee_pool?.pool_id ?? null` in the returned payload.

---

## Verification Evidence
1. **TypeScript Workspace Check**:
   - Command: `npm run type-check` (`tsc --noEmit`)
   - Output: Exit code 0, 0 errors across workspace.
2. **Atomic Commits**:
   - Task 1: `1d79209` (`feat(phase-m9-nominee-pooling): dedicated nominee pool detail view and route for ECL`)
   - Task 2: `531abc3` (`feat(phase-m9-nominee-pooling): integrate deep link autofocus and reverse nominee pool link in M10 EmploymentView`)

---

## Must-Haves Completed
- [x] Dedicated Next.js App Router route `/nomination/[id]` renders a comprehensive details inspection console for ECL officers.
- [x] Nominee header displays nominee name, masked PAN, project, pooled acreage, live pooling status, and BR-1/BR-2 statutory eligibility badges.
- [x] Contributing plots table lists Plot No, Khata No, Village/Mouza, Share Acres, Possession Status (`poss_status`), and XOR Entitlement Ledger status.
- [x] Nominating PAF card details PAF Family ID, Family Head Name, Village, Form-I Claim Reference, and Relationship with nominee.
- [x] Associated Employment Application card shows live M10 state with a 1-click button jumping to M10 Employment Verification (`/employment?id=...`).
- [x] M10 `EmploymentView` consumes `searchParams` (`?id=...`) to auto-select the targeted application and provides a return link to the nominee pool.
