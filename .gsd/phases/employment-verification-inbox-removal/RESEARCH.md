# Research Report: Employment Verification Page UI/UX Refactor & Direct Navigation from Nominee Pool Directory

> **Objective**: Remove the "Applications Inbox" left sidebar UI/UX section from the Employment Verification workspace and configure the page to receive direct navigation from the Nominee Pool Directory.

---

## 1. Executive Summary & Problem Analysis

Currently, the Employment Verification page ([`src/shared/components/coalrr/views/EmploymentView.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/EmploymentView.tsx)) has a 3-column layout where the left column (cols 1–3) renders an **Applications Inbox** containing search, state filter pills, and a list of all employment applications. This pattern is redundant because:
1. The **Nominee Pool Directory** ([`src/shared/components/coalrr/views/NominationView.tsx:533-832`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/NominationView.tsx#L533-L832)) already provides complete search, filtering, and listing across all candidate pools, acreage statuses, and application states.
2. The Employment Verification page is an **in-depth inspection, clearance vetting, and appointment execution console** for a specific candidate/application dossier (bio particulars, Form-IX/X temporal quota consumption, statutory forms, 8-gate compliance, and workflow routing).
3. Having an internal inbox on the verification page forces unnecessary clutter and creates a disjointed user journey where an officer must first find a record in the Directory, click to open it in M10, but still has a competing, heavy left-hand list panel occupying screen real estate.

---

## 2. Location & Codebase Inspection

### 2.1 The Employment Verification Page (`/employment`)
* **Route Entry**: [`src/app/(dashboard)/employment/page.tsx:1-16`](file:///d:/coalrrnextjs/src/app/%28dashboard%29/employment/page.tsx#L1-L16) renders `<EmploymentView />`.
* **View Component**: [`src/shared/components/coalrr/views/EmploymentView.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/EmploymentView.tsx).
* **Where "Applications Inbox" is defined & rendered**:
  * **Lines 378–475**: Left Column markup (`col-span-12 lg:col-span-3 space-y-4`).
  * **Line 379**: `<SectionCard title={t('inbox_title', 'Applications Inbox')} icon={Users}>`
  * **Lines 382–390**: Nominee/code search input (`searchQuery`, `setSearchQuery`).
  * **Lines 392–422**: Canonical 9-state filter pills (`filter`, `setFilter`, `CANONICAL_STATES`).
  * **Lines 427–472**: Filtered applications list with card click trigger `onClick={() => setSelectedId(app.id)}`.
* **State & Hooks powering the Inbox**:
  * **Line 209**: `const idFromUrl = searchParams.get('id')`
  * **Line 212**: `const [selectedId, setSelectedId] = React.useState<string | null>(null)`
  * **Line 213**: `const [filter, setFilter] = React.useState('All')`
  * **Line 214**: `const [searchQuery, setSearchQuery] = React.useState('')`
  * **Lines 235–253**: `useEffect` syncs URL `id` to `selectedId` and resets `filter`.
  * **Lines 299–311**: `filteredApps` memoized filter calculation.
  * **Lines 314–320**: `stateCounts` computation.

---

### 2.2 The Nominee Pool Directory (`/nomination`)
* **Route Entry**: [`src/app/(dashboard)/nomination/page.tsx:1-12`](file:///d:/coalrrnextjs/src/app/%28dashboard%29/nomination/page.tsx#L1-L12) renders `<NominationView />`.
* **Directory Component**: `EclListView()` in [`src/shared/components/coalrr/views/NominationView.tsx:533-832`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/NominationView.tsx#L533-L832).
* **Current Navigation to Employment Verification**:
  * **Lines 660–681** (`m10_application` column):
    ```tsx
    if (row.application) {
      const navUrl = `/employment?id=${row.application.application_id}`
      return (
        <div className="flex flex-col items-start gap-1.5">
          <StateBadge state={row.application.state} />
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 px-2 text-xs font-medium hover:bg-brand hover:text-white"
            onClick={(e) => {
              e.stopPropagation()
              router.push(navUrl)
            }}
          >
            <Briefcase className="h-3.5 w-3.5 text-brand" />
            <span>Open in M10</span>
            <ExternalLink className="h-3 w-3 opacity-60" />
          </Button>
        </div>
      )
    }
    ```
  * **Lines 684–694**: If no application has been submitted yet, it renders static text (`"Eligible to Apply"` or `"Not Applied"`), without direct navigation.
* **Secondary Navigation (Detail View)**:
  * [`src/modules/employment/components/details/NomineePoolDetailView.tsx:538-546`](file:///d:/coalrrnextjs/src/modules/employment/components/details/NomineePoolDetailView.tsx#L538-L546) provides button "Open M10 Employment Verification Console":
    `onClick={() => router.push('/employment?id=${data.application?.application_id}')}`.

---

## 3. Required Modifications

### 3.1 Changes in `EmploymentView.tsx`
1. **Remove Left Column (Inbox)**:
   - Delete lines 378–475 (`<div className="col-span-12 lg:col-span-3 space-y-4">...</div>` containing `SectionCard title="Applications Inbox"`).
2. **Rebalance Workspace Grid**:
   - Rebalance the grid from `3 + 6 + 3 = 12` to a 2-column or full-width layout:
     - Main Verification Workspace (Tabs: Dossier & Forms, Checklist, 8-Gate Vetting, Timeline): `col-span-12 lg:col-span-8`.
     - Action & Decision Column (Workflow Action Center, Job Serial Card, Appointment Action): `col-span-12 lg:col-span-4`.
3. **Add Navigation Header & Directory Return**:
   - Add `<BackButton onClick={() => router.push('/nomination')}>Back to Nominee Pool Directory</BackButton>` in the header bar.
4. **Clean up Obsolete State**:
   - Remove `filter`, `setFilter` (line 213).
   - Remove `searchQuery`, `setSearchQuery` (line 214).
   - Remove `filteredApps` (lines 299–311).
   - Remove `stateCounts` (lines 314–320).
   - Remove unused icons (`Users`, `Search`).
5. **Support Flexible Query Param Matching**:
   - Check `searchParams.get('id')` and `searchParams.get('poolId')`.
   - Resolve selected record by matching:
     `app.id === targetId || app.application_id === targetId || app.application_code === targetId || app.pool_id === targetId || app.nominee_pool?.pool_id === targetId`.
6. **Graceful Empty State**:
   - When no application matches or no query param is supplied, display an empty state banner informing the user that an application must be selected from the Nominee Pool Directory, with a direct CTA button: `router.push('/nomination')`.

---

### 3.2 Changes in `NominationView.tsx` (Nominee Pool Directory)
1. **Direct Action Button in Directory**:
   - In `EclListView()` (`columns` definition, lines 659–695):
     - When `row.application` exists: Enhance the action button to clearly indicate "Verify Application" / "Open in M10" directing to `/employment?id=${row.application.application_id}`.
     - When `threshold_met` is true and no application exists: Allow one-click initiation via `/employment-wizard?poolId=${row.pool_id}` or viewing candidate details.
2. **Actions Column & Row Clicks**:
   - In the `actions` column (lines 697–714), ensure smooth access to either the nominee pool inspection (`/nomination/${row.pool_id}`) or direct verification if an application is active.

---

## 4. Architectural Invariants & Compliance Checklist

- **DEC-2 (Clean Architecture)**: No changes to DB models or raw SQL; this is purely a UI/UX layout and routing refactor.
- **DEC-40 (Workflow Spine)**: Verification actions (`GenericWorkflowActionCenter`, `appointMutation`) continue to operate through standard APIs.
- **No Hardcoding**: Maintain translation keys (`t(...)`) or fallback strings for all labels.
- **Accessibility & Responsiveness**: 2-column layout (`lg:col-span-8` + `lg:col-span-4`) ensures excellent legibility across desktop and tablet viewports without horizontal scrolling or cramped cards.

---

## 5. File & Line Index

| File | Lines | Action Required |
|---|---|---|
| `src/shared/components/coalrr/views/EmploymentView.tsx` | 212–214, 234–254 | Clean up inbox states (`filter`, `searchQuery`), keep `selectedId` auto-select |
| `src/shared/components/coalrr/views/EmploymentView.tsx` | 299–320 | Remove `filteredApps` and `stateCounts` |
| `src/shared/components/coalrr/views/EmploymentView.tsx` | 358–371 | Add BackButton navigating to `/nomination` in header |
| `src/shared/components/coalrr/views/EmploymentView.tsx` | 374–475 | **Delete** entire Left Column (Applications Inbox UI/UX section) |
| `src/shared/components/coalrr/views/EmploymentView.tsx` | 480, 823 | Change Center Column from `col-span-12 lg:col-span-6` to `col-span-12 lg:col-span-8`, and Right Column from `col-span-12 lg:col-span-3` to `col-span-12 lg:col-span-4` |
| `src/shared/components/coalrr/views/NominationView.tsx` | 659–695 | Refine M10 application column button / links to ensure seamless 1-click navigation directly to `/employment?id=...` |

